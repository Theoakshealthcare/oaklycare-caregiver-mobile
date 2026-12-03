# SOP: console role scope, `pricing.read` (2026-12-03)

| | |
|---|---|
| **What shipped** | Console half of owner decision ADM2-03: the Package catalogue and Provider pay weights pages, and their nav items, need `pricing.read` (Super Admin, Operations, Finance). Support, the Clinical Reviewer and the Read-only Analyst no longer see them. Support keeps the read-only Prices page. Branch `fix/console-role-scope-and-server-text` (base `main` `9a16129`), one PR. **Merge after backend#124**, which adds `pricing.read` (migration `0054`) and moves the two endpoints onto it. |
| **Why** | The sim pass 2 (ADM2-03, [SOP](2026-12-03-sim-pass-2-patient-admin.md)) found that these roles could read what each provider kind is paid, because both reads were gated on `bookings.read`. Owner: hide them. ADM2-04 (Finance's unused `pricing.request`): no change, by decision. |
| **Backend half** | [`backend/docs/sop/2026-12-03-console-role-scope-and-server-text.md`](https://github.com/Theoakshealthcare/backend/blob/develop/docs/sop/2026-12-03-console-role-scope-and-server-text.md) and the live-captured FE guide `docs/fe-integration-guide-role-scope-server-text.md` (backend repo; it also holds the L-2, L-5 and ADM2-08 text fixes, which need no console change). |

## What changed (`apps/admin/src/`)

| Where | Change |
|---|---|
| `lib/packages.ts` | New `PACKAGES_PRICING_READ = ["pricing.read"]`; `PACKAGES_READ` (`bookings.read`) stays for orders and staffing. |
| `app/(console)/packages/catalogue/page.tsx`, `pay-weights/page.tsx` | `<RequirePermission anyOf={PACKAGES_PRICING_READ}>`: other roles get "You don't have access to this page". |
| `lib/nav.ts` | The two items use `anyOf: ["pricing.read"]`; Prices stays on `bookings.read`. Comments corrected. |
| `lib/prices.ts` | Comment corrected (it said there is no `pricing.read`). |
| `lib/admin-auth-contract.ts` | `KNOWN_PERMISSIONS` (the console's hand-kept copy of the backend's `ALL_PERMISSIONS`; the OpenAPI spec carries no permission strings, so regenerating `packages/api-client` does not update it) gains `pricing.read` and the missing `refunds.approve_above_limit`. |

No API-client change: the permission is a string in `/admin/me`'s `permissions`, and the 403 body is the usual `{"detail": "Access denied. Missing permission: pricing.read"}` (captured live in the backend guide).

## Verification

- Tests first, failing before the change: `components/side-nav.test.tsx` (Support sees Prices but not the two items; Operations sees both) and `app/(console)/packages/packages.test.tsx` (both pages: `bookings.read` only gives the no-access page, `pricing.read` opens them).
- Locally: those two files (38 passed), `pnpm typecheck`, `pnpm lint` for `apps/admin`. CI runs the rest.
- CI then caught two older tests that encoded the old rule: `lib/format.test.ts` (every nav permission must be in `KNOWN_PERMISSIONS`) and `lib/packages.test.ts` (the Packages group for `bookings.read`). Both now state ADM2-03; 43 passed locally. Lesson: a permission change also touches `admin-auth-contract.ts` and the nav tests in `lib/`, not only the page and side-nav tests.

## Operate / roll back

Deploy after backend#124. If the console ships first, Operations and Finance lose the two pages until the backend migration runs (their `/admin/me` has no `pricing.read` yet). After deploy an admin re-loads the console to pick up the new permission. Roll back: revert this PR (together with backend#124).

## Follow-ups

- The order detail page still shows each order's pay terms to every `bookings.read` holder (that endpoint was not part of ADM2-03). Ask the owner if it should follow.
