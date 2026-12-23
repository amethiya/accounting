# T-5305: Custom roles

**Module:** M48 Custom roles · **Portal:** `Backend/api`, `Frontend/web`, `Frontend/admin`, `packages/shared`
**Depends on:** M0.2 RBAC, M26 plans (T-2202). **Migration:** 0057.

## Goal

A company or CA firm copies a ready-made role, adjusts what it allows and gives it to its people. A partner chooses which ready-made roles its client companies may hand out.

## Decisions

| # | Decision |
|---|---|
| D1 | A role belongs to the company or firm that made it (`roles.owner_company_id`, `owner_ca_firm_id`). It is listed, given and changed only there. The service checks, and a database trigger refuses any other assignment. |
| D2 | Nobody puts into a role, changes or deletes a role with, a right they do not hold themselves at that exact company or firm. The ready-made roles of that kind are the ceiling, also for platform staff. |
| D3 | An action always brings `view` of the same module. |
| D4 | A change reaches everyone with the role at once. The last person who can manage users keeps that right (`RBAC_LAST_ADMINISTRATOR`). |
| D5 | A role goes only when nobody has it, no open invitation gives it, and no approval rule or waiting document needs it. A change may not remove an approval right a rule needs. |
| D6 | A firm's own roles are not offered in a client's approval rules: the client may change firm. |
| D7 | Making and changing need `feature.custom_roles` in the plan. Reading and deleting do not. Roles already given keep working (Q-CRL-01). |
| D8 | A partner's choice is a list of roles it does not offer; no row means offered. It stops new uses only. A role that manages users is always offered. |
| D9 | `GET /roles` and `GET /roles/:id` now hide roles made by others; before, every role was listed to everyone. |

## Endpoints

`GET/POST /companies/:id/roles`, `PUT/DELETE /companies/:id/roles/:roleId`, the same under `/ca-firms/:firmId`, and `GET/PUT /partners/:partnerId/client-roles`. Keys `roles.view|create|edit|delete`, plus D2.

## Scope: out

Custom roles for a partner's own staff, moving people to another role when a plan changes, temporary roles.

## Acceptance criteria

1. A copied role gives exactly the ticked rights, and a change works without signing in again.
2. A right the person lacks is refused, also for a role they hold themselves.
3. Another company or firm cannot see, give, change or delete the role.
4. Names are unique among the roles people see; an outdated save is refused.
5. The company always keeps someone who can manage users; rules and invitations keep the roles they need.
6. Without the plan feature, making and changing is refused and deleting works.
7. A role the partner stops offering cannot be newly given, invited or restored; people who have it keep it.
8. Every write is audited.
