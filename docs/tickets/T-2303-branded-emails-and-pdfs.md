# T-2303: Branded emails (invitation, payment reminder) and branded PDF footers from the resolved brand

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** API (`Backend/api`)
**Depends on:** T-2302 (`resolveBrandForScope`, extended `DocumentBrand`, `poweredBy`, `API_PUBLIC_URL`, `PLATFORM_BASE_DOMAIN`).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/branding/{branding.email-layout,branding.app-url}.ts` (new). **Shared, additive edits only (re-read before writing; sibling GST/year-end tickets may be editing nearby):** `modules/users/users.invitations.mail.ts`, `modules/users/users.invitations.service.ts` (pass the scope brand into the renderer), `modules/reports/reports.reminders.render.ts`, `modules/reports/reports.reminders.service.ts`, `modules/sales/pdf/sales.pdf.template.ts`, `modules/purchase/pdf/purchase.pdf.*.ts` (footer only), `modules/reports/reports.export.service.ts` (PDF footer only), server i18n files (`Backend/api/src/i18n/locales/{en,hi}/*.json`, additive keys), `DECISIONS.md`, `docs/big-decisions.md`. **Do not touch** `modules/gst/*` (step 19 in flight).
**Followed by:** —
**PO defaults this builds on:** Q-WL-03 A (email sender name and signature, PDF footer), Q-WL-05 A, Q-WL-06 A, #46 (resolved: DB brand). New: **Q-WL-10** (BIG, §12s: what carries the partner brand in emails and documents).

> **Tests are paused.** Verification is lint, typecheck, build and a live check: send an invitation and a reminder, read the `.eml` files in the outbox, render a sales and a purchase PDF.

## Goal

A partner's clients receive invitations in the partner's name and colours, with a link to the partner's own sub-domain, and every PDF the app prints carries the partner's footer line. Payment reminders, which a business sends to its own customers, keep the business as the sender but use the brand's layout and footer.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Email layout** (`branding.email-layout.ts`, pure): `wrapEmail({ brand, bodyHtml, bodyText, locale, showLogo })` → `{ html, text }`. HTML: a 600 px table layout with inline styles only (email clients ignore stylesheets), header band in `brand.colors.primary` with the logo (`<img>` with an **absolute** URL: uploaded logo → `API_PUBLIC_URL` + path; a portal-relative path → `WEB_APP_URL` + path; `alt` = product name, height 32) when `showLogo`, else the product name in `primaryForeground`; body on `surface`, text in `text`; footer in `textMuted`: the brand `emailFooter` (escaped, line breaks kept), the support line ("Need help? <email> · <phone>", only parts that exist), then "Powered by <platformName>" only when `poweredBy.visible`. Text version: body, a `--` separator, the same footer lines. Every value escaped via `lib/html.ts`. | One renderer for every branded mail; no brand colour or name hard-coded. |
| D2 | **Invitation**: brand = `resolveBrandForScope(invitation scope)`. From display name = `emailSenderName` (fallback product name), address stays `MAIL_FROM`. `showLogo = true`. The subject and body interpolate `{{productName}}` where they name the product (add keys to the server `invitation.*` i18n in en + hi only where needed). Accept link via D4. | Q-WL-03 A sender name; partner clients see the partner. |
| D3 | **Payment reminder**: From name stays the company (T-1712), Reply-To unchanged; wrapped with `showLogo = false` (the partner's logo would confuse the business's customer), using the company's scope brand colours, its `emailFooter` and Powered by rule. | The sender is the business, not the partner (Q-WL-10 A). |
| D4 | **Branded app links** (`branding.app-url.ts`, `brandedAppUrl(baseUrl, partnerSlug)`): when the brand is a partner brand (`source` partner) and the base URL host equals `PLATFORM_BASE_DOMAIN`, the host becomes `<slug>.<base>` (port and path kept); otherwise the base URL unchanged. Used for the invitation accept link. | Q-WL-01 A; isolated for custom domains later. |
| D5 | **PDF footers** (sales, purchase, report PDFs): the existing "Page x of y" footer gains, on the left, the brand `pdfFooter` (escaped, one line, ellipsised at 120 chars) and, when `poweredBy.visible`, " · Powered by <platformName>". Colours keep using `brand.colors.textMuted`. **No partner logo on business documents**: an invoice belongs to the business and keeps the company logo (Q-WL-10 A). Excel exports unchanged. | Q-WL-03 A "PDF footer"; documents stay the business's own. |
| D6 | Mail rendering stays at enqueue time (the job carries the rendered message, T-0703); the worker is unchanged. | No queue contract change. |

## Scope: in

D1–D6; `DECISIONS.md` lines under `## T-2303`; add **Q-WL-10** to `docs/big-decisions.md` (built-on-recommendation, Affects: T-2303 D2, D3, D5).

## Scope: out

New email kinds (M16 notifications), WhatsApp/email sharing of documents (M23), GST exports (`modules/gst`, step 19), a real SMTP transport (infrastructure), per-partner `MAIL_FROM` address (needs domain verification: infrastructure phase), partner logo on PDFs (Q-WL-10 B).

## Data changes

None.

## Endpoints

None new. Behaviour change in `POST` invitation (create/resend) and payment reminder send, and in every PDF download.

## Permission keys

None new; existing keys of each flow (`users.create`, `reports.share`/reminder keys, `sales.print`, `purchase.print`, `reports.print`) unchanged.

## Acceptance criteria

1. Invite a user to Company A (demo partner) on a stack with `WEB_APP_URL=http://localhost:<vite>`: the `.eml` has From `"<partner sender name>" <MAIL_FROM>`, a header band in the partner primary colour with an absolute logo URL that loads, the partner email footer, and the accept link `http://demo-partner.localhost:<vite>/accept-invite#token=…`.
2. Invite to a company without a partner: platform default brand, link on `localhost`, no Powered by line.
3. Set `showPoweredBy: true` on the demo partner brand (T-2301 API as super admin) and resend: footer shows "Powered by <platform name>" in html and text; switch it off and it disappears.
4. A Hindi-locale invitee gets the Hindi body inside the same layout.
5. A payment reminder from Company A: From name is Company A, no partner logo, partner colours and footer present.
6. A sales invoice PDF and a purchase bill PDF for Company A show the partner `pdfFooter` beside "Page x of y"; a report PDF too; Company logo unchanged; for a no-partner company the default footer.
7. Brand text containing `<script>` is escaped in every output.
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–7 on your own scratch stack (unique ports, own Redis, own `FILE_STORAGE_PATH` so the mail outbox is yours). Stop your processes by PID. Log build-start / build-done.
