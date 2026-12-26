# BooksERP phone app

Android and iPhone app (Expo, React Native) for customers, accountants and businesses away from a desk. It uses the same API, permissions and logins as the web portal, and shares no code with it. What it does and leaves out: `docs/features/mobile-app/v3.md`.

## Install

This folder is **not** part of the root pnpm workspace: it has its own lockfile, and links `packages/shared`, `packages/theme` and `packages/config`. Install both:

```sh
pnpm install                       # repo root
cd Frontend/mobile && pnpm install
```

Why separate: the app needs React 19 and a flat `node_modules`. Inside the workspace, its React 19 types broke the web portal's typecheck.

## Run on a phone

1. Start the API (port 3200) on your computer.
2. Put the phone on the same Wi-Fi.
3. `pnpm android` or `pnpm ios` builds and installs a development copy (needs Android Studio, or Xcode on a Mac). After that, `pnpm start` is enough.

In development the app talks to port 3200 on the computer it was started from. For any other server set `EXPO_PUBLIC_API_URL`, for example `EXPO_PUBLIC_API_URL=https://api.example.com/api/v1`. Release builds must have it; it is written into the app.

### Test build (no hosted server yet)

`EXPO_PUBLIC_TEST_BUILD=1` makes a separate app, "Vitta - Finance Test", that asks for the server address on the sign-in screen and may use plain http on Android. Never give it to customers. With the Android SDK and `ANDROID_HOME` set:

```sh
export EXPO_PUBLIC_TEST_BUILD=1
pnpm exec expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a
```

The file is `android/app/build/outputs/apk/release/app-release.apk`, signed with the public debug key. The phone and the computer running the API must be on the same Wi-Fi, and the computer's firewall must let port 3200 through.

One person can be signed in on one phone and one computer at the same time; a second phone signs the first one out.

### Messages on the phone

Without these the app works fully and keeps its alerts behind the bell.

1. Create an Expo project in the company's account and build with its id in `EXPO_PUBLIC_EAS_PROJECT_ID`.
2. For Android, create a Firebase project, put the path of its `google-services.json` in `GOOGLE_SERVICES_FILE` when building, and give Expo the Firebase service key. For iPhone, give Expo an Apple push key.
3. On the server set `PUSH_SERVICE=expo` and, if the Expo project asks for one, `PUSH_ACCESS_TOKEN`.

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm i18n:check                    # English and Hindi have the same keys
pnpm test                          # session, wording, lock and screen-logic tests; no server needed
EXPO_PUBLIC_API_URL=https://example.invalid/api/v1 pnpm bundle:check   # Android and iOS bundles
```

`tests/live.test.tsx` runs the real screens against a real API and is skipped unless `BOOKS_API_URL` is set. It approves and returns demo documents, so use a fresh database (migrate, then seed). Sharing an invoice also needs the API's PDF browser: `pnpm --filter @books/backend exec playwright install chromium`.

```sh
BOOKS_API_URL=http://localhost:3200/api/v1 pnpm test live
```

The app is also used from start to end, in a phone-sized browser window, by `automation-tests/tests/phone-*.spec.ts` (`npm test -- phone` in `automation-tests`).

The phone's camera, share sheet, secure storage and file system are stand-ins in tests, so check those on a real phone.

## Good to know

- The app's own wording is in `src/shared/i18n/locales/en.json` and `hi.json`. `terms.*.json` holds words for things the server names (errors, alerts, statuses); a test fails when the server gains an error without words here.
- `src/shared/session/tabs.ts` decides who gets which tabs.
- Tokens are kept in the phone's secure storage only.
- A request that lost its signal is never sent again by itself, so an approval cannot be posted twice. Papers and bill photos are the exception (`src/features/outbox`): the app keeps its own copy, sends it when the internet is back and the app is open, and the server keeps the same file only once.
