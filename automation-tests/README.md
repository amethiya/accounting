# Automation tests for Vitta

These tests open the app in a real browser and use it the way a person does. They sign in, make an invoice, post it, and check that the numbers are right. When a change breaks a feature, a test turns red and tells you which one.

You don't need to know how to write tests to use this folder. Read "First time" once. After that, one command runs everything.

- What is tested, feature by feature: [TEST-PLAN.md](TEST-PLAN.md)

## First time on your computer

You need three things installed:

1. **Node.js 22 or newer** from https://nodejs.org (take the LTS version).
2. **pnpm**, which the project already uses. If you don't have it, open a terminal and run `npm install -g pnpm`.
3. **Docker Desktop** from https://www.docker.com/products/docker-desktop. Open it and leave it running. The tests use it for their own small database.

Then open a terminal in the main folder of the project and run these, one after the other:

```
pnpm install
cd automation-tests
npm run setup
npm run check
```

`npm run check` tells you what is missing, if anything.

**The phone app:** its tests run with the others, in a browser window the size of a small phone. The phone app has its own packages, so install them once: run `pnpm install` inside `Frontend/mobile`. Without them, the phone tests are skipped.

**Optional:** four tests upload a bank statement or a receipt. They need the part of the app that reads documents. If it isn't installed, those four are skipped and the rest still run. To add it, install `uv` from https://docs.astral.sh/uv and run `uv sync --extra ocr` inside `Backend/parser`.

## Run the tests

Always run these inside the `automation-tests` folder.

| I want to | Command |
| --- | --- |
| Run everything | `npm test` |
| Run only the most important tests | `npm run test:quick` |
| Run again only the tests that failed | `npm run test:failed` |
| Watch the browser do the work | `npm run test:watch-it` |
| Pick tests from a list and see each step | `npm run test:ui` |
| Test one feature, for example sales | `npm test -- tests/sales.spec.ts` |
| Test the phone app | `npm test -- phone` |
| Open the report of the last run | `npm run report` |

The first run takes several minutes longer, because it builds the app first. Later runs start faster.

**Your own data is safe.** The tests start a separate copy of the app with its own database, on other addresses than the ones you develop on. That database is deleted at the end. No real e-mail, message or payment is sent.

### Running tests many times in a row

Each run starts the test copy of the app and stops it at the end. To save that time, keep it open in a second terminal:

```
npm run app
```

Leave it running, and run the tests in the first terminal. Press `Ctrl + C` to stop it. If you change the app's code, stop it and start it again, because it shows the version from when it started.

You can also look around in it yourself. Open http://localhost:5475 for the app or http://localhost:5474 for the admin portal or http://localhost:5478 for the phone app, and sign in with `demo-business-owner@demo.booksERP.test` and the password `Demo@12345`.

## Read the result

At the end you see something like this:

```
  1 failed
    tests/sales.spec.ts › Sales › make and post an invoice: CGST and SGST are right
  355 passed
```

- **passed** means the feature works as before.
- **failed** means the app did something else than the test expected.
- **skipped** means the test did not run, usually because the document reader isn't installed.

Run `npm run report` to open the report in your browser. Click the red test. You see the line that went wrong, a picture of the screen at that moment, and a "Trace". Click the trace to replay the test step by step.

### A test failed. What now?

1. Read the name of the test. It says in plain words what should work.
2. Look at the picture in the report. Is the app wrong, or did the screen change on purpose?
3. **The app is wrong:** you found a bug. Send the test's name and the picture to whoever changed the code.
4. **The screen changed on purpose**, for example a button has a new name: the test must be updated to match. Open the file named in the report and change the old words to the new ones.
5. Not sure? Run it once more with `npm run test:failed`. If it is red again, it is real.

If *all* tests fail at once, the app itself did not start. Run `npm run check`, and look in the folder `.app/logs`.

## When to run them

- Before you merge a change: `npm test`.
- While you work on one feature: only its file, such as `npm test -- tests/banking.spec.ts`.
- Before a release: `npm test`, and read the report.

## Add a test

Each feature has one file in `tests/`. Open the one closest to what you want and copy a test from it. A test reads almost like instructions to a person:

```ts
test('add a supplier', async ({ page }) => {
  await page.goto('/masters/suppliers');
  const form = await openWindow(page, 'New supplier');
  await fillIn(form, { Name: 'Bharat Supply' });
  await finish(form);
  await expect(row(main(page), 'Bharat Supply')).toBeVisible();
});
```

The words in quotes are the words on the screen. The short commands (`fillIn`, `pick`, `press`, `row` and others) are explained in `support/screen.ts`.

To see how a click is written, start `npm run app` in one terminal and `npm run record` in another. A browser opens, and everything you click is written down as code that you can copy.

A new screen needs no test to be checked for opening. The tests read the app's own list of screens and open every one of them.

Some habits that keep the tests reliable:

- `useCompany(...)` at the top of a file makes a new, empty company for that file, so files never disturb each other.
- The app allows one sign-in per person at a time. Use each ready-made demo person in one file only.
- Put `@quick` in the name of a test to include it in `npm run test:quick`.

## What is in this folder

| Folder or file | What it is |
| --- | --- |
| `tests/` | The tests, one file for each feature |
| `support/` | Helpers: starting the app, preparing data, short commands for the screen |
| `playwright.config.ts` | Settings of the test tool (Playwright) |
| `docker-compose.yml` | The small database used only by the tests |
| `.app/`, `test-results/`, `playwright-report/` | Made by a run. Safe to delete, and never saved in git |

**Without Docker:** set `AUTOTEST_POSTGRES_URL` and `AUTOTEST_REDIS_URL` to a PostgreSQL and a Redis of your own. The tests delete and make again a database called `vitta_autotest` there.
