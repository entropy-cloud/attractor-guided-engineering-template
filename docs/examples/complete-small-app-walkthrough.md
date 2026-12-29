# Complete Small-App Walkthrough

This example shows the intended shape of a small feature slice.

It is intentionally compact. The point is to show concrete content, not a large process.

## 1. Raw Input

Target file:

- `docs/input/source-pm-user-management.md`

```md
# PM Notes - User Management

Need a user management page for admins.

Admins should see users, search by name or email, and disable a user.
Disabled users cannot log in.
We do not need create/edit user profile in the first version.
```

## 2. Requirement

Target file:

- `docs/requirements/2026-05-21-0900-user-management.md`

```md
# User Management Requirement

## Goal

Admins can view users, search users, and disable active users.

## In Scope

- user list page
- search by name or email
- disable action for active users
- disabled users cannot log in

## Out Of Scope

- creating users
- editing user profiles
- bulk actions

## Business Rules

- only admins can access the page
- disabled users are blocked at login
- disabling an already disabled user is not shown as an available action

## Roles / Permissions

- Admin: can access the page and disable active users.
- Non-admin: cannot access the page.

## Data / Model Impact

- Existing user model must expose `id`, `name`, `email`, and `status`.
- Disabling a user changes status from `active` to `disabled`.
- No new database table is required for this slice.

## API / Integration Impact

- Requires a user list query endpoint.
- Requires a disable-user command endpoint.
- No external system integration is required for this slice.

## States

- Empty: show an empty state when no users match search.
- Loading: show loading state while fetching users.
- Error: show retryable error if user list query fails.
- Permission denied: non-admin users see access denied instead of the user list.

## Open Questions

- None blocking for the first slice.

## Acceptance Criteria

- [ ] admin can open the user list page
- [ ] search filters by name or email
- [ ] admin can disable an active user
- [ ] disabled user cannot log in
- [ ] non-admin cannot access the page
```

## 3. Owner Doc Update

Target file:

- `docs/design/app-overview.md`

Example update:

```md
## Main Surfaces

- User Management: admin-only surface for listing, searching, and disabling users.

## Roles

- Admin: can access User Management and disable active users.
- Non-admin: cannot access User Management.
```

## 4. Backlog Entry

Target file:

- `docs/roadmaps/README.md`

Example row:

```md
| P0 | User Management first slice | `docs/requirements/2026-05-21-0900-user-management.md` | `docs/design/app-overview.md` | `docs/plans/frontend-ui/2026-05-21-1030-user-management-plan.md` | `ready` | `plan-first` | `none` |
```

Because this slice changes auth-visible admin behavior and spans page, API, permissions, and tests, it is `plan-first` and requires independent draft review plus independent closure audit.

## 5. Plan

Target file:

- `docs/plans/frontend-ui/2026-05-21-1030-user-management-plan.md`

```md
---
status: draft
mission: frontend-ui
work-item: M1-WI1
verify: [test]
---

# 2026-05-21-1030-user-management-plan User management list, search, and disable

> Source: `docs/requirements/2026-05-21-0900-user-management.md`

## Current Baseline

- Admins can sign in, and admin role checks exist.
- There is no user management page, user list query, search, or disable command.

## Goals

- Admin-only user list with name/email search.
- Disabling an active user revokes login for that user.

## Non-Goals

- User creation, profile editing, and bulk actions.
- External directory synchronization.

## Task Route

- Type: `app-layer design change`
- Owner Docs: `docs/design/app-overview.md`
- Skill Selection Basis: `plan-audit-prompt.md` and `closure-audit-prompt.md` are review methods; implementation needs no additional skill.

## Infrastructure And Config Prereqs

- No infra prereqs beyond existing baseline

## Phase 1 — User list and search read path

Targets: `apps/admin/users/`, `packages/users/query.ts`, `packages/users/query.test.ts`, `docs/design/app-overview.md`
Skill: `none`

- [ ] Add the admin-only user list query with name/email filtering and explicit empty, loading, and error states.
- [ ] Add the user management page backed by that query; non-admin access renders the existing access-denied state.
- [ ] Proof: `<test command> user-query user-list-access` covers filter matches, empty results, error state, and non-admin denial.

Exit Criteria:

- [ ] An admin can open the list and search by name or email; a non-admin cannot.
- [ ] Empty, loading, error, and permission-denied states are visibly distinct.
- [ ] `docs/design/app-overview.md` names the new admin-only surface.
- [ ] `docs/logs/` updated, or `No log entry required`.

## Phase 2 — Disable action and login revocation

Targets: `apps/admin/users/`, `packages/users/disable.ts`, `packages/users/disable.test.ts`, `packages/auth/login.ts`, `docs/design/app-overview.md`
Skill: `none`

- [ ] Add the admin-only disable command for an active user; an already-disabled user offers no action.
- [ ] Reject login for disabled users.
- [ ] Proof: `<test command> user-disable login-revocation` covers successful disable, already-disabled state, stale list refresh, non-admin denial, and login refusal.

Exit Criteria:

- [ ] An admin can disable an active user, and the list reflects the disabled state after refresh.
- [ ] A disabled user can no longer sign in; a non-admin cannot call the disable command.
- [ ] `docs/design/app-overview.md` states the disable and login-revocation behavior.
- [ ] `docs/logs/` updated, or `No log entry required`.

## Execution

- Executor: <actual-session-id>

## Draft Review Record

## Verification

## Closure

## Deferred But Adjudicated

- None.
```

## 6. Log Entry

Target file:

- `docs/logs/2026/05-21.md`

```md
# Development Log - 2026-05-21

### 2026-05-21

- Implemented first User Management slice from `docs/requirements/2026-05-21-0900-user-management.md`.
- Added admin-only user list, name/email search, and disable action.
- Updated `docs/design/app-overview.md` with the supported User Management surface.
- Verification: `<real test command>` passed for user list/search/disable and non-admin access.
```

## 7. Closure Audit Note

This slice has a plan and therefore needs closure audit before the plan is marked complete.

Draft review should revise the plan directly and leave a short durable `Draft Review Record` in the plan. New plans normally start as `draft` and move to `active` only after independent draft review converges. Use a separate audit file only when the review is non-trivial, disputed, or useful for future sessions. Closure should always leave explicit `Closure Audit Evidence` in the plan and may also cite the daily log.

The implementing agent's own closure note is not sufficient. The closure pass must come from an independent subagent or reviewer.
