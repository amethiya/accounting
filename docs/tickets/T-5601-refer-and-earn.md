# T-5601 · Refer and earn

**Asked by the PO (2026-12-23):** "Can you add one more feature, refer and earn?" The amounts were chosen on a card: ₹500 for each side.

## The rules

1. A customer shares a code. The new customer gets money off from the first bill; the one who shared gets money off once the new customer has paid a bill with money. A bill covered only by credit does not count.
2. Credit comes off the next bill by itself, **after tax**. The tax stays on the full price. It is never paid out and does not expire. A cancelled bill gives its credit back.
3. Only customers who buy from the platform take part: single businesses and accounting (partner) firms. A partner's clients are billed by the partner, so they are left out, and a partner bringing in its own clients earns nothing.
4. Refused: an unknown code, one's own, one of a connected customer (same partner, a shared user, or the two bringing in each other), a second code, and any code after the first payment.
5. Amounts are fixed when the new customer joins. Turning the offer off stops new referrals and keeps promises made. The offer ships **off**.
6. Staff can decline a waiting referral with a reason. The new customer's credit stays.
7. The one who shared sees only the first letters of the new customer's name.

## Where

- Customer: web `/settings/refer`; accounting firm: admin `/plans/refer`. The menu entry shows while the offer is open to the customer, or it has something from it.
- Staff: admin `/plans/refer` (rules, totals, list, decline), and a code box in "Give a plan". Website requests show the code a visitor came with.
- Website: `/contact?ref=CODE` sends the code with the request.
- API (`/api/v1`): `/admin/referrals`, `/admin/referrals/:id/decline`, `/admin/referrals/settings`, `/billing/referral`, `/partner/billing/referral`, and `use-code` under the last two.
- Database: migration 0102. `referral_credits` only grows; the balance is its sum.
- Setting: `WEBSITE_URL` (optional), the public website's address. Without it customers share the code but no link.

## Left out

An alert to the one who earned, credit that expires, a yearly cap, and paying out cash.

## Checks

- `tests/integration/referrals.test.ts`, `referrals.rules.test.ts`, `SettingsReferPage.test.tsx`, `ReferPage.test.tsx`, and additions to the bill, website request and demo form tests.
- Opened in the running app: customer, accounting firm and staff pages, wide and phone.
