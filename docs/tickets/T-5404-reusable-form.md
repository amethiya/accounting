# T-5404 · One reusable form

**Asked by the PO (2026-12-23):** a small component for each input, and one form component that takes its inputs as configuration (name, id, type, label, validation), with dropdown choices that can come from an API. Apply it to the existing screens and keep it simple.

## What it does

1. `packages/ui/src/form`: `Form` draws, checks and saves a form from a list of inputs. `FormDialog` is the same in a window.
2. 26 kinds of input, each also a small component on its own.
3. Choices are given, or fetched with `loadOptions`, by typing with `searchOptions`, and again when an input they depend on changes (`dependsOn`).
4. Rules sit on the input, in a shared Zod schema, or both. Errors from the server appear under the right input.
5. Closing a window asks before typed work is lost.
6. The forms of the web app and the admin portal use it. What does not, and why: the end of `docs/reusable-form.md`.

## Checks

- Tests in `packages/ui/src/form`, and all web and admin screen tests.
- Live in a browser: items, customers, TDS, files, tasks, client requests, company profile, plans, GST rules, staff invitation, customer login from first password to sent papers. Wide and phone size, English and Hindi.
