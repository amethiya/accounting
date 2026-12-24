# T-5601 · Finish white labelling

**Asked by the PO (2026-12-23):** "have you added the white labeling feature or not? If not, identify the best way to how to implement white labeling. Apply this white labeling feature."

White labelling existed (M27, M44) but stopped short in four places. The way chosen: one app for everyone. The web address, or the firm the person works with, decides which brand shows. No copy of the app per firm.

## What it does

1. **Own web address.** On a partner's page in the admin portal, "Own web address" takes an address such as books.sharma.in and shows two DNS records to add. "Check now" connects it once both are found. A daily check follows; three failed days in a row send links back to the sub-domain. An address works for one firm only.
2. **Firm's look after sign-in** on the platform's own address, in both portals, until sign-out. A firm's own address always shows that firm.
3. **Phone app** takes the name, logo and colours of the firm behind the open company, and keeps them for the next sign-in.
4. **Sign-in code app** shows the firm's name; replies to emails go to the firm's support address.
5. A customer's login message (T-5501) links to the firm's own address.

## API

- `GET /branding/current`: the brand of the place the caller works in, and its address.
- `GET|PUT|DELETE /branding/partners/:partnerId/domain`, `POST …/domain/check` (`branding.view` / `branding.edit`, own partner or platform).
- `GET /public/brand/domain-check?domain=`: 204 or 404, for the web server before it gets a certificate.
- Migration 0104 `partner_domains`.

## Not included

A firm's own icon and entry in the app stores (one build per firm), emails sent from a firm's own domain (needs a mail provider), invoices in a partner's brand (they carry the company's own, on purpose).

## Checks

`partner-domains.test.ts`, `packages/shared/src/branding/domains.test.ts`, `runtimeBrand.test.ts` and `brandStrings.test.ts` in both portals, `partners.test.tsx`, `Frontend/mobile/tests/brand.test.tsx`. Tried in a browser on both portals and the phone app's web preview. A real domain has not been tried: there is no hosting yet. DNS answers are simulated in the tests.
