# T-2601: Alerts (bell, list, choices) and their email copies

**Module:** M16 Notifications and reminders · **Build step:** 26 · **Portal:** `Frontend/web` + backend
**Depends on:** M40 review events, M42 client requests, M49 payment tracking, M12 GST return periods.

## Goal

People learn that something is due, waits for them or was sent back without opening every list.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | An alert belongs to the **user**, not to a company. One bell covers every company and firm the user works in; opening an alert switches there. | Accountants work in many companies. |
| D2 | 18 kinds in 7 topics (`packages/shared/src/notifications`). The user chooses per topic: in the app, by email, both or neither. Email starts on for returned work, new requests and due dates only. | Little noise by default. |
| D3 | Only people who can open the company are told. In a firm: staff put on the client, else the firm-wide people. The maker never reviews their own document. Internal notes stay in the firm. | Same reach rule as company admission. |
| D4 | A daily check at 08:00 Asia/Kolkata covers requests, follow-ups, bills to pay (today, tomorrow), customer invoices due yesterday, GST returns (3 days ahead, once more when late). Firm staff get one GST alert with a client count. | One message in the morning, not one per client. |
| D5 | Each alert has a dedupe key; rows are created only by the background job, after commit. | Retries and second runs repeat nothing; an approval never waits for its alert. |
| D6 | The email is written from the stored rows when it is sent, one per person per run. It never holds an amount, a comment or a rejection reason. | Mail gets forwarded. |
| D7 | An alert about a company the user can no longer open is hidden, not counted and not emailed. Alerts are removed after 180 days. | Alerts are a convenience; the audit log is the record. |

## Scope: out

Real mail delivery (no provider chosen; mail is written to `mail-outbox` by the existing file transport), SMS and WhatsApp (X6), admin portal.

## Endpoints (all self-service)

`GET /notifications` · `GET /notifications/unread-count` · `GET|PUT /notifications/preferences` · `POST /notifications/read-all` · `POST /notifications/:id/read`

## Data

Migration `0045_notifications`: `notifications`, `notification_preferences`, forced RLS by `app.user_id`; inserts need a platform session.

## Adding an alert from another module

1. Add the kind and its topic to `NOTIFICATION_KIND_TOPIC` (and a link target to `notificationLink` if needed, plus its route in `features/open-notification`).
2. Add `text.<kind>` to `notifications.json` (web) and `notification.text.<kind>` to `mail.json` (server), en and hi.
3. Draft it in `notifications.events.ts` (something happened) or `notifications.due.ts` (a date), with a stable `dedupeKey`.
