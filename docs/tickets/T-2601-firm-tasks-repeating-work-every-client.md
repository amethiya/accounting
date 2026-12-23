# T-2601 to T-2613: Firm tasks, repeating work and the every-client list

**Module:** M19 Tasks · **Build step:** 26 · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M39 practice access (engagements, staff), M41 review queue and M42 client requests (counts on the every-client list), M12 GST rules (due days for suggestions).

| Ticket | What |
|---|---|
| T-2601 | Tasks API and table |
| T-2602 | Repeating work API and daily scan |
| T-2603 | Every-client list API |
| T-2611 | Web: Tasks tab (board, list, task form) |
| T-2612 | Web: Every client tab |
| T-2613 | Web: Repeating work tab |

## Goal

An accounting firm gives work to its people with due dates, sees in one place which client is late, and never retypes the jobs that come back every month.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Firm scope only (`X-Scope: ca_firm:<id>`). Clients never see a task. No task list inside a company's books yet. | The PRD describes this for CA offices; client-facing asks already have Client requests. |
| D2 | A task without a client is the firm's own work, visible to its maker, its assignee and firm-wide people. | It may be private, such as staff matters. |
| D3 | `tasks.approve` gives work to others and changes any task. Others work on their own tasks, may take an unassigned one, and edit only tasks they created. | PRD 2.2: managers assign and review. |
| D4 | An assignee must be in the firm, hold `tasks.edit`, and reach the client. | Nobody gets work they cannot open. |
| D5 | Only firm-wide holders of `tasks.approve` (the firm owner) manage repeating work. | One rule makes work for every client. |
| D6 | A rule has a period (month, quarter, April-to-March year) and a due day counted from the period's end. The shared `schedule.ts` is used by both API and web. | Preview and result cannot disagree. |
| D7 | GST due days come from `gst_rules`. Only GST returns are suggested. | HANDOFF rule: no statutory values in code. |
| D8 | Tasks are unique per rule, client and period; a deleted one is not made again; past-due work is never invented; editing a rule leaves existing tasks alone. | Repeats and restarts are safe, and nobody's list changes under them. |
| D9 | "The client's staff member" assigns only when exactly one person is on the client. | Guessing between several people would be wrong. |

## Scope: out

Reminders by email or alert (M16), GST filing status (T-1915), task comments and files, time tracking.

## Data

Migration `0047_firm_tasks`: `firm_tasks`, `firm_task_rules`, `firm_task_rule_clients`, all with forced row-level security for the firm.

## Endpoints (`/api/v1/practice/tasks`)

`GET|POST /` · `GET|PUT|DELETE /:id` · `GET /summary` · `GET /people` · `GET /clients` · `GET|POST /rules` · `PUT|DELETE /rules/:id`. Writes carry `expectedVersion`; an old copy gets 409.

## Acceptance criteria

1. A manager assigns a task; the assignee can start, finish and reopen it, but not rename or delete it.
2. Staff see only clients they are assigned to; another firm and the client itself see nothing.
3. Saving repeating work creates one task per client and period; two scans at once create no duplicates.
4. The every-client list shows each reachable client once, the late ones first, and flags clients with nothing planned.
5. Buttons the server would refuse are not shown.
6. English and Hindi; theme tokens only; three feature-search entries with guides.

## Verification

`Backend/api/tests/integration/firm-tasks.test.ts` (needs the local Postgres and Redis), `packages/shared/src/tasks/schedule.test.ts`, `Frontend/web/src/pages/practice-tasks/practiceTasks.test.tsx`, and the live script `Backend/api/scripts/dev/firm-tasks.sh`. The screens have not been looked at in a browser (PO rule 2026-10-29).
