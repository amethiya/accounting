# T-6510 · Signature on documents

**Asked for in** the requirements brief of 2026-12-26 (item 9 of 28).

- Settings, Printing, Signature on documents: a picture of a signature, a certificate file (.pfx or .p12) with its password, or both.
- They go on every issued sales document, purchase order, debit note, receipt, payment, contra and voucher. Drafts, cancelled documents, entries with the reviewer and purchase bills are never signed.
- The certificate signs the PDF on our own server (PKCS#7, `lib/pdf-sign.ts`); a PDF reader then shows if the file was changed. The page says "Digitally signed by … on …".
- The file and its password are kept encrypted (AES-256-GCM, key from `JWT_SECRET`), are never sent back and never logged. A changed `JWT_SECRET` means the certificate must be added again.
- A certificate that runs out stops signing by itself and Settings says so. Printing goes on.
- A certificate on a USB token cannot be used: the server cannot reach it. No time stamp from an outside service is added.
- `/settings/signature`, table `company_signatures` (migration 0156). Changing needs `settings.edit`.
- Tests: `printing.test.ts` (server), `EditSignature.test.tsx`.
