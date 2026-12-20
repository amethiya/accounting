# T-1412: Web: attachments pane on purchase documents and in the review screen

**Module:** M6 Purchase · **Build step:** 14 · **Portal:** `Frontend/web` only
**Depends on:** T-1406 endpoints live; **T-1411 merged** (bill page, entry widget, `shared/api/purchase.ts`, `purchase` namespace).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1413 (chain: same API file and namespace).
**PO defaults this ticket builds on:** Q-PUR-24 A, Q-REV-05 A, HANDOFF §7.3 (theme tokens only).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Beside the bill's figures, the user drops the supplier's PDF or snaps a photo of the paper bill, and the accountant reviewing it sees the same file next to the snapshot without downloading anything.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`widgets/purchase-attachments/`**: a pane listing attachments (file name, size, uploaded by, date) with a preview area. Images render in an `<img>` and PDFs in an `<iframe>` from a **blob URL** created from an authenticated fetch of `…/content` (the API needs `Authorization` and `X-Company-Id`); blob URLs are revoked on unmount and on switching files. A Download action uses `download=1`. | Auth headers cannot ride on a plain link. |
| D2 | **`features/upload-purchase-attachment/`**: a drop zone plus a file button (`accept="application/pdf,image/jpeg,image/png,image/webp"`; on touch devices `capture="environment"` is offered through a second "Take photo" button). One request per file, with progress; client-side pre-checks (≤ 10 MB, ≤ 5 files, accepted types) give instant translated feedback, and server errors (`PURCHASE_ATTACHMENT_TYPE_INVALID`, `_TOO_LARGE`, `_LIMIT`, `_DUPLICATE`, `_LOCKED`) render through `errors:<CODE>`. Gated by `purchase.edit`; hidden for discarded and cancelled documents. | Q-PUR-24 A. |
| D3 | **`features/delete-purchase-attachment/`**: shown only while the document is a draft and the viewer is the uploader or holds `purchase.approve`; confirm dialog; 204 → invalidate. | T-1406 D4. |
| D4 | **Placement.** Bill page: the region reserved by T-1411 D7 (right column on desktop above the review panel; a collapsible section below the totals at ≤ 768 px). The entry widget in `create` mode shows "Save the draft to attach files" (attachments need a document id). **Review screen:** the `purchase_bill` editor registration in `widgets/review-document/editors.ts` gains the pane as an aside (if the registration type has no aside slot, add an optional `aside?: ComponentType<{ documentId; companyId }>` to it and render it in `review-document`, an additive change that leaves existing editors untouched). T-1413/T-1414 mount the same pane on PO and debit-note pages. | Reviewer sees the source next to the figures. |
| D5 | **List:** the paper-clip count from T-1411 D3 links to the bill's attachments section. | |
| D6 | **i18n:** `purchase:attachments.*` (en and hi). Theme tokens only; the preview frame uses surface and border tokens. | |

## Scope: in

`widgets/purchase-attachments`, `features/upload-purchase-attachment`, `features/delete-purchase-attachment`, API additions (T-1406 #1–#4) in `shared/api/purchase.ts`, the bill page and review editor placement, translations.

## Scope: out

OCR or auto-fill from the image (M7). Image editing or rotation. Thumbnails generated server-side.

## Data changes / Endpoints

None (consumes T-1406).

## Permission keys (UI gating only)

`purchase.view` (see and preview), `purchase.edit` (upload; delete own on drafts), `purchase.approve` (delete others' on drafts).

## Acceptance criteria

1. On a saved draft bill, drop a PDF and a JPEG → both appear; clicking each previews it in the pane; Download saves the file with its name.
2. A 12 MB file and a `.txt` are refused before upload with translated messages; a sixth file is refused.
3. After posting, Upload still works and Delete is gone; on a draft, `demo-data-entry-operator` cannot delete a file uploaded by the owner, the owner can.
4. As `demo-ca-manager`, the submitted seed bill's review screen shows the attachments beside the snapshot and previews them.
5. At 360 px the pane collapses below the totals and the "Take photo" button opens the camera picker on a mobile emulation.
6. lint, typecheck, build, `i18n:check` pass; no raw colours; blob URLs revoked (no growth in `URL.createObjectURL` handles after switching files ten times, checked in the console).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack for AC 1–5 with screenshots; close the browser and stop scratch processes by PID.
