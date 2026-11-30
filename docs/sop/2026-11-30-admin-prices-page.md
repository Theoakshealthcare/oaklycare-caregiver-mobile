# SOP: admin console Prices page (Money > Prices)

| | |
|---|---|
| **What shipped** | A **Prices** page in the admin console under Money. It reads the latest `booking_settings` version and lets an admin with `pricing.write` publish a new one (base fee, platform fee %, discount, surge on/off + multiplier, one multiplier per service), with the resulting price per hour next to each multiplier, each service's enabled / priced / bookable status, an enable switch per service, and a read-only version history. |
| **Branch / PR** | `feature/admin-prices-page`, cut from `oakly/main` `2911a61`. PR to `main` on `Theoakshealthcare/oaklycare-caregiver-mobile` (see the PR list; not merged by this session). |
| **Backend** | **None changed.** Uses `GET /booking-settings/latest`, `GET /booking-settings/` (history), `POST /booking-settings/` (first version), `PUT /booking-settings/{id}`, `GET /admin/service-catalog`, `PUT /admin/service-catalog/{service_type}` (all already in the generated api-client). The backend RBAC matrix test (`app/tests/test_admin_rbac.py`) needs **no change**: no route, permission or role was added or re-guarded. |
| **Owner's use** | The owner enters the standalone prices on this page after it is deployed. **No price is hard-coded and none was set on any environment.** |

## Why
Prices live in one row, `booking_settings`, and there was no screen for it: they were set by `scripts/staging_set_pricing.py` or raw API calls. The owner wants to set standalone prices for caregiver, doctor, physiotherapist and nutritionist themselves, as configurable placeholders.

## Suggested PLACEHOLDER multipliers (for the owner; not in the code)
The nurse is 1.0 (the base fee is the nurse's hourly price). Suggested starting points to type into the page, to be replaced with the real prices:

| Service | Multiplier | Price per hour at a base fee of ₦5,000 (example only) |
|---|---|---|
| Nurse | 1.0 | ₦5,000 |
| Caregiver | 0.6 | ₦3,000 |
| Nutritionist | 1.5 | ₦7,500 |
| Physiotherapist | 2.0 | ₦10,000 |
| Doctor | 3.0 | ₦15,000 |

Leave caregiver, nutritionist, physiotherapist and doctor **switched off** until the owner switches them on. Steps: Money > Prices, type the multipliers, **Review and save new version**, check the old/new table, give a reason, **Publish prices**; then flip each service's switch on (each asks for a reason). Enabling a service that has no price is refused by the backend (`422 service_has_no_price`) and the page shows its message.

## How
| Decision | Why / alternative rejected |
|---|---|
| **Read access is `bookings.read`; there is no `pricing.read`.** The page and its nav item (Money > Prices) open for `bookings.read` (the backend's read guard for all three GETs) and are read-only; every input, the save button and the switches need `pricing.write`. | The task named `pricing.read`, which does not exist in `app/core/admin_permissions.py`. Adding it would be a backend change plus a migration and RBAC test change (out of scope). Today only Super Admin holds `pricing.write` (Finance has `pricing.request`, which no route uses). Operations, Finance, Support and Clinical Reviewer see the page read-only. |
| **The old "Pricing" placeholder in Content was removed from the nav** (`/content/pricing`, unbuilt). | It was an unbuilt stub for this same screen; one entry only. |
| **Each save is a new version.** POST when no version exists (the backend answers 404 on `/latest`), otherwise PUT on the latest id. | Backend design: old rows are what bookings and quotes point at. A 409 (someone else published first) is shown as "Someone else published a newer price list…" and the page refetches so it shows their version. |
| **Confirm dialog reuses `ConfirmActionDialog`** with an old-vs-new table as its body, and the reason inside it (required, non-blank, max 2000, goes to the audit log). | The app's one pattern for consequential actions. The table lists every field and marks the lines that move; the hourly price of each service is shown before and after (so a base fee change shows on every service). The snapshot is taken when the dialog opens, so a refetch cannot change it under the admin. |
| **A blank multiplier means "no price"** (key left out of the request); the nurse is the exception and sells at 1.0 when blank. | Mirrors `pricing.is_priced` and `UNCONFIGURED_PRICED_SERVICES`. A multiplier of 0 is refused (must be above 0, at most 10). |
| **Validation mirrors `BookingSettingsWrite`**: base fee 0.01 to 1,000,000 with at most 2 decimals; platform fee and discount 0 to 100; each multiplier above 0 and at most 10; surge multiplier 1 to 5 (checked only while surge is on). Numbers are plain decimals (no signs, exponents or "Infinity"). | Catches mistakes before the round trip; the server stays the authority and its errors are shown. |
| **Error mapping** (`mapPriceError` in `lib/prices.ts`) handles the three shapes the backend really returns: a string (`403`, `404`, `409`), `{code, message}` (`422 service_has_no_price`, shown verbatim) and the pydantic array (`422`, every item shown as "Field: message", the "Value error, " prefix dropped). | The shared `errorMessage` shows only the first array item without its field name. |
| **Enable switch per service** acts on the catalogue row (`PUT /admin/service-catalog/{type}`, which replaces the whole row, so the row as read is sent back with only `enabled` changed, plus the reason) through the same confirm dialog. It acts on the *saved* version, not the unsaved form. | The endpoint exists, so this was in scope. The backend refuses enabling an unpriced service; the page lets the click through so the admin reads the server's own sentence. |
| **Version history** is the existing list endpoint, newest first, first 10 with "Show all". | It has no author or reason; those are in the audit log (`audit.read`). |

## What's involved
| Path | Change |
|---|---|
| `apps/admin/src/lib/prices.ts` (new) | types, permission constants, API calls, the form draft, validation, request body, price-per-hour, old/new rows, error mapping |
| `apps/admin/src/app/(console)/money/prices/page.tsx`, `prices.tsx` (new) | the route (guarded by `RequirePermission`) and the page |
| `apps/admin/src/app/api/v1/[...path]/route.ts`, `app/api/auth/bff.test.ts` | the console proxy now forwards `booking-settings` (see "Proxy allowlist" below) + 2 tests |
| `apps/admin/src/lib/nav.ts` | Money > Prices (`bookings.read`); the unbuilt Content > Pricing stub removed |
| `apps/admin/src/test/price-fixtures.ts` (new) | fixtures copied from the backend captures 146/149 (versions), 913 (catalogue), 903 (no price), 147 (superseded) |
| `apps/admin/src/lib/prices.test.ts`, `money/prices/prices.test.tsx` (new) | tests |

## Proxy allowlist (found only by the real run)
The console never calls the backend directly: `/api/v1/*` goes through a same-origin proxy that forwards only `admin/` and `caregiver/documents/`. The pricing routes are `/booking-settings/...` (no `admin/` prefix), so the proxy answered every Prices request with its own 404 `{"detail":"Not found"}`, and the page would have been empty on every environment. Unit tests that stub `fetch` cannot see this. Fix: `booking-settings/` is added to the allowlist, and the bare collection `booking-settings` is allowed and forwarded **with the trailing slash** (Next strips the slash from the browser's request, the proxy never follows redirects, and the backend route is the slash form, so FastAPI's 307 would otherwise reach the browser). Look-alike names (`booking-settingsx`) stay refused; tests pin both. The backend still enforces `bookings.read` / `pricing.write` on every route.

## Verification
- `pnpm exec tsc --noEmit` and `pnpm exec eslint .` in `apps/admin`: clean. Vitest on the touched files only (`lib/prices.test.ts`, `money/prices/prices.test.tsx`, `components/side-nav.test.tsx`): 56 pass. CI runs the full suite and `next build`.
- Tests cover: every validation rule and its boundary; the request bodies (including the placeholder multipliers and blank = omitted); the confirm dialog (old and new numbers, reason required, Cancel sends nothing, POST for the first version, PUT on the latest id); permission gating (read-only with `bookings.read`, no request and a "no access" notice without it, nav item shown or hidden); the error mapping from the real captured shapes (403, 409 both kinds, 422 array and `service_has_no_price`, 404, 401); the enable switch (refused with the server's message, success sends the whole row, switching off needs a reason).
- Real-app run (below). `bff.test.ts` (46 tests) also passes.

## Operate / roll back
Pure front end: revert the PR. No migration, no config, no backend deploy. The page needs a deployed backend that already has the catalogue and booking-settings routes (it does).

## Follow-ups
- A `pricing.read` permission (backend change) if a role should read prices without `bookings.read`.
- An admin-visible author and reason on each history row (needs the audit log joined, or a backend field).
- Catalogue fields other than `enabled` (display name, durations, mode) are not editable here.

## Real-app run (2026-11-30, local scratch stack)
Backend from the sibling checkout (`oakly/develop` `c1bc24b`, migrations to head) on a **throwaway Postgres container**, `scripts/create_super_admin` with a generated test password, the console on `next dev`, signed in through the real login and MFA enrolment in a browser. Nothing touched staging or any shared database; the container and both servers were stopped and removed afterwards. No credential or TOTP secret is in the repo.

| Step | Result (screenshots in `docs/captures/admin-prices/`) |
|---|---|
| Open `/money/prices` on an empty database | Page loads; no version yet; nurse switch on but "Not priced / Not bookable" (same as backend capture 900) |
| Publish the first version with the placeholder multipliers (base fee 5,000 and 10 % are **scratch-only values**) | Confirm dialog shows `—` to the new numbers (`02` was taken before the proxy fix, so the version-history error behind the dialog is the bug, not the page) and price per hour for each service (`02`); `POST /booking-settings/` succeeds; page shows the new version and the "prices are live" notice (`01`) |
| Clear the caregiver multiplier and publish again | `PUT /booking-settings/{id}` on the latest id succeeds; history lists both versions, newest "Current" (`04`) |
| Switch the unpriced caregiver on | The backend's real `422 service_has_no_price` sentence appears in the dialog; the switch stays off (`03`) |
| Switch the priced doctor on | `PUT /admin/service-catalog/doctor` succeeds; the row turns "Bookable" (`04`) |

**Not exercised live:** the 409 "newer version" path, a 403 for an admin without `pricing.write`, and read-only rendering for a non-Super-Admin role (covered by Vitest from the captured error shapes only); the surge toggle; production or staging builds (`next build`, CI runs it).
