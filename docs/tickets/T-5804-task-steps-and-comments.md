# T-5804 · Steps and comments on a firm's tasks

**Asked by the PO (2026-12-23, pick K11).**

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | A step has a name and a tick, nothing more | a step that needs its own person or date is a task |
| 2 | Whoever may work on the task may add, tick and remove its steps; a comment can be changed only by its writer, and removed by the writer or whoever gives out the work | same rule as the task itself |
| 3 | Ticking a step does not finish the task and does not change its version | two people can tick at once |
| 4 | No alert when someone comments | would need its own on/off choice; easy to add |
| 5 | Repeating work does not carry its steps to the next one | not asked; the first thing to add if firms use steps |

Migration 0094. Checks: `firm-tasks.test.ts`, the tasks screen's own tests.
