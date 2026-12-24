import { computeGstr1, type Gstr1Working } from './gst.gstr1.compute.js';
import { loadGstSource, type GstSource } from './gst.source.js';
import type { GstCtx } from './gst.types.js';

/**
 * T-1902 D9 - the one place a GSTR-1 working is built. Summary, section pages, exports (T-1903) and snapshots (T-1908)
 * all call this; nothing is cached, so every reader sees the same books.
 */
export async function buildGstr1Working(ctx: GstCtx, period: string): Promise<{ source: GstSource; working: Gstr1Working }> {
  const source = await loadGstSource(ctx, period);
  return { source, working: computeGstr1(source.input) };
}
