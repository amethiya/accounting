# T-5901 · Phone app on its own, signed in beside the computer

**Asked by the PO (2026-12-23: "keep mobile application and website separate"; 2026-12-24: "start development for the mobile application").** Nobody picked options on the "Mobile app plan" page, so its suggested ones are built.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | The app has its own copy of its wording, formats and brand; it reads nothing from `Frontend/web` | separate apps, code and releases |
| 2 | Same server, data, logins and repository | one set of books |
| 3 | One phone and one computer can be signed in together; a new sign-in replaces only its own kind | option 21A; the phone was signing the website out |
| 4 | A client says it is the phone with `X-Session-Client: phone`; the session remembers it | the refresh token still travels in the answer, never in a cookie |

Migration 0130 (`user_sessions.client`). Checks: `phone-app-t5901.test.ts`, `auth-session-cookie.test.ts`.
