# T-5902 · Alerts on the phone, and a lock

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Messages go through Expo's push service, off until `PUSH_SERVICE=expo` | one service for Android and iPhone; needs the company's Expo and Firebase accounts |
| 2 | A message follows the person's "in the app" choice for that topic | no third set of switches |
| 3 | More than three alerts at once become one message | a phone that buzzes ten times gets muted |
| 4 | The message says the alert's one sentence; it holds no amounts | it shows on a locked screen |
| 5 | A phone belongs to one sign-in, and leaves with it | the next person on the phone must not get alerts |
| 6 | An alert opens its own screen, switching company when needed; one without a screen says to use the website | nothing is a dead end |
| 7 | The lock uses the phone's fingerprint, face or PIN, is off until turned on, and asks again after a minute away | taking a photo must not lock the app |

Migration 0130 (`phone_devices`, `notifications.push_status`). Checks: `phone-app-t5901.test.ts`, mobile `lock.test.ts`, `screens.test.ts`. Not checked: a real message on a real phone, because there is no Expo project or Firebase file yet.
