import { chromium, type Browser } from 'playwright';

import { AppError } from '../common/errors.js';

/**
 * T-1307 D5: HTML to PDF through headless Chromium (Playwright), local only (HANDOFF section 9.11).
 *
 *   - one lazily launched browser per process, relaunched once if it crashed
 *   - a new context per render: JavaScript off, offline, and every request that is not a `data:` URL aborted
 *     (the abort count is returned so the caller can log it)
 *   - at most `MAX_CONCURRENT` renders at once, each limited to `RENDER_TIMEOUT_MS`
 *   - a missing browser, a timeout or a crash is `503 SALES_PDF_UNAVAILABLE`; nothing about the document is logged
 *
 * Install once: `pnpm --filter @books/backend exec playwright install chromium`.
 */
const MAX_CONCURRENT = 2;
const RENDER_TIMEOUT_MS = 15_000;

export interface PdfOptions {
  /** A paper name, or an exact size in millimetres, such as a cheque's. */
  format: 'A4' | 'A5' | { width: number; height: number };
  /** Print margins (CSS lengths). */
  margin: { top: string; right: string; bottom: string; left: string };
  /** The footer markup; Chromium fills `.pageNumber` and `.totalPages`. None on a cheque. */
  footerTemplate?: string;
  /** The module-owned reason raised when the renderer is unavailable (T-1407); defaults to the sales one. */
  unavailableReason?: 'SALES_PDF_UNAVAILABLE' | 'PURCHASE_PDF_UNAVAILABLE' | 'REPORTS_PDF_UNAVAILABLE' | 'PRINTING_PDF_UNAVAILABLE';
  /** Landscape orientation (T-1702: wide report tables). Defaults to portrait. */
  landscape?: boolean;
}

export interface PdfResult {
  pdf: Buffer;
  /** Requests the route handler aborted (anything that was not a `data:` URL). Expected to be 0. */
  blockedRequests: number;
}

let browserPromise: Promise<Browser> | null = null;
let active = 0;
const waiting: Array<() => void> = [];

async function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
}

function release(): void {
  const next = waiting.shift();
  if (next) next(); // hand the slot over
  else active -= 1;
}

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    const launched = chromium.launch({ headless: true });
    browserPromise = launched;
    launched.then(
      (browser) => {
        browser.on('disconnected', () => {
          if (browserPromise === launched) browserPromise = null;
        });
      },
      () => {
        if (browserPromise === launched) browserPromise = null;
      },
    );
  }
  return browserPromise;
}

async function renderOnce(html: string, options: PdfOptions): Promise<PdfResult> {
  const browser = await getBrowser();
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  let blockedRequests = 0;
  try {
    await context.route('**/*', async (route) => {
      if (route.request().url().startsWith('data:')) await route.continue();
      else {
        blockedRequests += 1;
        await route.abort();
      }
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: RENDER_TIMEOUT_MS });
    const pdf = await page.pdf({
      ...(typeof options.format === 'string' ? { format: options.format } : { width: `${options.format.width}mm`, height: `${options.format.height}mm` }),
      landscape: options.landscape ?? false,
      printBackground: true,
      margin: options.margin,
      displayHeaderFooter: options.footerTemplate !== undefined,
      headerTemplate: '<span></span>',
      ...(options.footerTemplate === undefined ? {} : { footerTemplate: options.footerTemplate }),
    });
    return { pdf: Buffer.from(pdf), blockedRequests };
  } finally {
    await context.close().catch(() => undefined);
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('PDF render timed out')), RENDER_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Renders `html` to a PDF. Throws `SALES_PDF_UNAVAILABLE` when Chromium is missing, crashes or times out. */
export async function renderPdf(html: string, options: PdfOptions): Promise<PdfResult> {
  await acquire();
  try {
    try {
      return await withTimeout(renderOnce(html, options));
    } catch (first) {
      // A crashed browser is relaunched once; a timeout or a missing binary is not retried.
      const crashed = browserPromise === null || /closed|crash|disconnected|Target page/i.test(String((first as Error).message));
      if (!crashed) throw first;
      browserPromise = null;
      return await withTimeout(renderOnce(html, options));
    }
  } catch (err) {
    // Log the failure class only: never the document or its values.
    console.error('PDF render failed:', (err as Error).message.split('\n')[0]);
    throw new AppError(options.unavailableReason ?? 'SALES_PDF_UNAVAILABLE', undefined, { cause: err });
  } finally {
    release();
  }
}

/** Closes the shared browser (server shutdown). */
export async function closePdfBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (!pending) return;
  try {
    await (await pending).close();
  } catch {
    // already gone
  }
}
