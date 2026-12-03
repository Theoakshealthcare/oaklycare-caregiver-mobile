# SOP: admin console verification pass (2026-12-02)

| | |
|---|---|
| **What shipped** | A full walk of `apps/admin` as it is on `oakly/main` `9d1960f`, in a real browser (Playwright Chromium) at 1440 px and 820 px, as Super Admin, Finance, Operations and Read-only Analyst. 180+ screenshots in `docs/captures/sim-pass-admin/`. Ten defects fixed in seven small commits on `fix/admin-verification-pass-1` (one PR to `main`); the rest ranked below. |
| **Why** | The owner wants every page eyeballed before release: parity, every button working, correct text, good layout, features working, and the permission behaviour right. The patient and caregiver apps have their own passes; this is the admin console. |
| **Result in one line** | 21 built pages and their dialogs checked; **no page is broken and every action tried did what it says**; 10 defects fixed (2 Medium, 8 Low), 19 open (2 Medium, 14 Low, 3 Info). The two open Medium items need an owner decision or a backend field: ADM-11 and ADM-12. |

## How it was run (what was real and what was not)

| Item | State |
|---|---|
| Console | `apps/admin` from `oakly/main` `9d1960f`, `next dev` on :3762 in worktree `wt-sim-pass-admin`, `OAKLY_API_ORIGIN` pointing at the API below. The live https://admin.oaklycare.com was **not** touched. |
| Backend | Own worktree of `oakly/develop` `d4aee7a` (alembic head `0050_care_package_renewal`), own uvicorn on :8762. Docker Desktop was off on this Mac, so instead of starting the central stack the database was a **scratch Homebrew Postgres 17 cluster** (:55442, timezone UTC, database `oakly_simpass_admin`) and a private Redis (:56442), both in the session scratchpad. Generated throwaway Fernet, secret and KYC keys. `backend-api-1` and `backend/.env` were never touched. |
| Paystack / Expo | The backend's own local fakes (`app/tests/fake_meta.FakePaystack` on :9962, `FakeExpo` on :9963). **Nothing here proves a live Paystack account, a real transfer or refund, or a real push.** |
| Admin users | One Super Admin made with the repo's `scripts/create_super_admin.py` (MFA not enrolled, so the enrolment screen was walked); one admin per role made with the test factory `make_admin` (MFA enrolled). Passwords and TOTP codes were generated, kept in the scratchpad and typed into the page by a local helper, so none appears in the transcript or the screenshots (the enrolment QR, the manual key and the invite link are masked magenta in the captures). |
| Seed | The backend's own capture scripts run against this API (real HTTP calls): `capture_care_package_catalogue_admin`, `capture_care_package_visits`, `capture_admin_flow --section bookings, caregiver-roles, pricing, earnings, payouts, refunds` (their worker steps run as local subprocesses instead of `docker compose`), `capture_bank_name_review`, `capture_fallguard_override`. Then a small ORM seed for what no script makes: a recurring booking (5 visit days) with one day moved through the real patient endpoint, two care plans, four care alerts, a pending payout batch (made by the real `create_batch` with the clock 2 days ahead to pass the 24-hour bank cooling-off) and one account-name review set back to pending. All placeholder data (`example.com`, "Placeholder ..."). The refunds section stopped at its wallet capture (wallet refunds are off by default), after making 12 refunds. |
| Browser | Playwright (Chromium) driven from the session. Desktop 1440 x 900 and tablet 820 x 900. The shared Playwright browser was closed once from outside the session mid-run; the walk was signed in again and continued. |

## Coverage table

Result: **PASS** = works and matches; **PASS (note)** = works, a Low/Info note listed; **FIXED** = defect found and fixed here, re-checked live (`after/` screenshots); **OPEN** = left, listed below. Roles: **SA** Super Admin, **FIN** Finance, **OPS** Operations, **RO** Read-only Analyst. Screenshot names are in `docs/captures/sim-pass-admin/` (the per-route walk shots are `walk/<role>-<width>_<route>.jpg`).

| # | Page / dialog / state | Role | Width | Result | Defect | Shot |
|---|---|---|---|---|---|---|
| 1 | Sign in: empty, wrong password message | SA | 1440 | PASS | | 01, 02 |
| 2 | MFA enrolment (QR, manual key, wrong code message, success) | SA | 1440 | PASS | | 03, 04, 05 |
| 3 | MFA sign-in with an enrolled account | SA, FIN, OPS, RO | 1440 | PASS | | (each role's walk) |
| 4 | Overview | SA, FIN, OPS | 1440 | **FIXED** | ADM-01 | walk/*_overview, after/A5 |
| 5 | Overview for a role that can open nothing else | RO | 1440 | **FIXED** (copy); role itself OPEN | ADM-01, ADM-11 | after/A5 |
| 6 | Applications queue: tabs, "Applied as / Approved as" filter, identity filter, pagination (27 approved, 25 a page) | SA | 1440 | PASS (note) | ADM-19 | walk/super-1440_caregivers_applications, 15 |
| 7 | Application detail: profile, consents, documents, checks, skills, history | SA | 1440 | PASS (note) | ADM-14, ADM-19 | 10 |
| 8 | Approve with preconditions missing (server list shown verbatim) | SA | 1440 | PASS | | 12 |
| 9 | Request changes / Reject / Identity mark failed dialogs (reason required) | SA | 1440 | PASS | | 13, 14 |
| 10 | FallGuard training: blocked reason, mark done with reason, history row | SA | 1440 | **FIXED** | ADM-04 | 16, after/A3 |
| 11 | Providers: per specialty counts, licence rules, save, empty name refused | SA | 1440 | **FIXED** | ADM-06 | 17 |
| 12 | Unmatched queue, reason filter | SA, OPS | 1440, 820 | **FIXED** | ADM-02, ADM-10 | walk/*_queues_unmatched, after/A4-820_queues_unmatched |
| 13 | Booking (package slot): Assign caregiver (offer), reason required, result notice, timeline | SA | 1440 | PASS (note) | ADM-12, ADM-13, ADM-23 | 22, 23 |
| 14 | Booking (recurring series): visit days, reschedule history, assistance | SA | 1440 | **FIXED** | ADM-07, ADM-08, ADM-09 | 20, after/A1 |
| 15 | Booking dialogs: Reassign, Cancel booking (reason code, refund choice, policy estimate), Correct status | SA | 1440 | PASS | | 21-* |
| 16 | Booking as Finance: only Refresh, clinical text withheld with the right message, names/phones shortened | FIN | 1440 | PASS | | walk/finance-1440_bookings |
| 17 | Bookings list: filters, pagination "26-33 of 33" | SA | 1440 | PASS (note) | ADM-22 | walk/super-1440_bookings |
| 18 | Care alerts: counts, filters, details (audited), acknowledge and resolve with note, counts update | SA | 1440 | PASS | | 30, 31, 32 |
| 19 | Care alerts at tablet width | SA | 820 | **FIXED** | ADM-10 | after/A4-820_queues_care-alerts |
| 20 | Refunds list (default open filter, rules box) | SA, FIN | 1440 | PASS | | walk/*_queues_refunds |
| 21 | Refund detail and approve dialog: amount capped at what this admin may approve (SA ₦55,000; FIN ₦50,000 with "A Super Admin must approve this") | SA, FIN | 1440 | PASS (note) | ADM-27 | 50, 51, 52, 70, 71 |
| 22 | Raise a refund dialog | SA | 1440 | PASS (note) | ADM-30 | 91 |
| 23 | Package orders list, order detail (price sold at, payment, pay terms, staffing by month) | SA | 1440 | PASS (note) | ADM-16 | 60 |
| 24 | Package staffing: assign (whole month offer), notice | SA | 1440, 820 | PASS (note) / **FIXED** at 820 | ADM-12, ADM-10 | 61, 62, after/A4-820_packages_staffing |
| 25 | Package catalogue: edit plan, old vs new table, tier-order refusal shown verbatim, save | SA | 1440 | PASS (note) | ADM-15 | 63, 64 |
| 26 | Catalogue and pay weights read-only for a role without pricing.write | FIN, OPS | 1440 | PASS | | walk/finance-1440_packages_* |
| 27 | Pay weights: invalid weight message, old vs new pay per plan (numbers re-computed by hand), save, "Last changed by" | SA | 1440 | PASS | | 65 |
| 28 | Care plans list and plan detail | SA | 1440 | PASS (note) | ADM-29 | walk/super-1440_clinical_care-plans, 90 |
| 29 | Caregiver documentation (empty state) | SA | 1440 | PASS | | walk/super-1440_clinical_documentation |
| 30 | Earnings: tabs, review dialog (80% of ₦50,000 = ₦40,000) | SA | 1440, 820 | PASS / **FIXED** at 820 | ADM-10 | 46, 47 |
| 31 | Payout batches, batch detail, approve dialog (5 payouts ₦88,000 = 9,000 + 25,000 + 25,000 + 9,000 + 20,000), reason required, cancel-at-approval explained | SA | 1440 | **FIXED** (dates, who approves) | ADM-05, ADM-24 | 40, 41, 42, after/A2 |
| 32 | Needs attention (empty states for both lists) | SA | 1440 | PASS | | walk/super-1440_money_payouts_attention |
| 33 | Account name reviews: pending row, approve and reject dialogs (both names, balance, reason required), approve result | SA | 1440 | PASS | | 43, 44, 45 |
| 34 | All payouts: status filter, Retry offered only where it fits | SA, FIN | 1440, 820 | PASS / **FIXED** at 820 | ADM-10 | walk/*_money_payouts_all |
| 35 | Prices: validation (base fee, multiplier > 10), old vs new dialog (₦7,000 x 1.2 = ₦8,400), publish, version history, enable switch with reason | SA | 1440 | PASS (note) | ADM-17, ADM-18 | 55-59 |
| 36 | Prices read-only (no switches, inputs disabled, the reason said) | FIN, OPS | 1440 | PASS | | walk/finance-1440_money_prices |
| 37 | Admin users: list, invite (link shown once, masked here), statuses | SA | 1440, 820 | **FIXED** | ADM-03, ADM-10 | 67, 68, after/A4-820_admin_users |
| 38 | Booking policy: read view, short-visit threshold edit (out of range keeps Save disabled) | SA | 1440 | PASS (note) | ADM-25, ADM-28 | 66 |
| 39 | Every page a role lacks: "You don't have access to this page" (no API call made) | FIN, OPS, RO | 1440 | PASS | | walk/analyst-1440_* |
| 40 | Nav per role matches the permission matrix (`app/core/admin_permissions.py`) | SA, FIN, OPS, RO | 1440 | PASS | | each walk |
| 41 | Unbuilt routes `/people`, `/admin/audit`, `/money/payments` | all | 1440 | PASS (note) | ADM-21 | walk/*_people |
| 42 | Tablet: menu button opens the nav, a link closes it | SA | 820 | PASS | | 80 |
| 43 | Every page at 820 px (no sideways page scroll after the fix) | SA | 820 | **FIXED** | ADM-10 | walk/super-820_*, after/A4-* |
| 44 | API down: "We couldn't reach Oakly to restore your session", Try again recovers | SA | 1440 | PASS | | 81 |
| 45 | Every page load: no failed API call, no console error (other than ADM-20) | SA, FIN, OPS, RO | 1440, 820 | PASS | ADM-20 | walk JSON (not committed) |

## Fixed here (branch `fix/admin-verification-pass-1`)

| ID | Sev | What was wrong | Fix | Commit |
|---|---|---|---|---|
| ADM-07 | Medium | A recurring booking's page showed only the current day; the API's `visit_days` and `recurrence` were never shown, so an admin could not see the series | New **Visit days** card: every day, when, status, who worked it, when it started; "The visit details above are the current day" | `892163c` |
| ADM-10 | Medium | At 820 px six pages (unmatched, care alerts, staffing, earnings, all payouts, admin users) scrolled sideways as a whole page: an `sr-only` label (absolutely positioned) escaped the table's scroll box | Every table scroll box is `relative` | `dca8ad9` |
| ADM-08 | Low | Series: "Rescheduled 0 times" above a reschedule row (series day moves never raise `reschedule_count`); a kept caregiver read "None assigned" | "Visit days moved N times by the patient, one day at a time"; "Kept" | `892163c` |
| ADM-09 | Low | Assistance shown raw (`home_visit`) | Humanized ("Home visit") | `892163c` |
| ADM-04 | Low | FallGuard training box showed the caregiver-facing message to the admin ("Your Oakly account is not approved yet.") and the role raw ("as nurse") | `blocked_by` mapped to admin wording; "as Nurse" | `2922575` |
| ADM-05 | Low | Payouts said nothing is sent "until a Super Admin approves", but Finance holds `payouts.execute`; batch days were raw keys (2027-01-13) | "until Finance (or a Super Admin) approves it"; "13 Jan 2027" everywhere a batch day shows | `8b7e596` |
| ADM-02 | Low | "Sla breached" in the unmatched badge and filter | "SLA breached" | `644b116` |
| ADM-03 | Low | Admin accounts read "Approved" / "Suspended" / "Pending" | "Active" / "Disabled" / "Invited" | `644b116` |
| ADM-06 | Low | Saving a licence rule gave no feedback | "Saved." beside the row until it is edited again | `e810d5d` |
| ADM-01 | Low | Overview said figures "arrive with the bookings and money modules" (shipped long ago) and told every role to start from a queue | Current copy; a role with no other page is told so and pointed at a Super Admin | `dd7185c` |

Tests: the touched Vitest files only (booking detail with a real backend capture of a recurring booking, FallGuard training, unmatched queue, providers, payout batches, batch detail, all payouts, needs attention, admin users): 9 files, 88 tests green. `pnpm typecheck` and `pnpm lint` clean.

## Open, ranked

| ID | Sev | Page | What | Needs |
|---|---|---|---|---|
| ADM-11 | **Medium** | Overview (Read-only Analyst) | The role holds only `dashboard.read`, and there is no dashboard, so an analyst signs in to an empty console. | **Owner decision:** build dashboard figures, or give the role read permissions (bookings.read, payments.read, ...). |
| ADM-12 | **Medium** | Package staffing, order detail, unmatched queue | After "Offer to caregiver" the row still says "Unfilled. Dispatch found nobody. Assign a caregiver by hand." Nothing shows an offer is waiting, so a second admin may offer again. | **Backend field** on `GET /admin/packages/staffing`, the order detail slots and `GET /admin/bookings/unmatched` (the pending manual offer: to whom, when), then the console. |
| ADM-13 | Low | Booking timeline | Raw keys: "Event queued: no_caregiver_found", "booking.assign". | Backend `_timeline` in `app/services/admin_bookings.py` (`GET /admin/bookings/{id}`) to send labels, or a console label map. |
| ADM-14 | Low | Application detail, History | Raw action keys ("caregiver.view") and admin ids ("Admin a357bb4f-...") instead of names. | Backend `GET /admin/caregivers/{id}` history to carry the admin's name; console labels. |
| ADM-15 | Low | Package catalogue edit | The tier-order refusal says "N180,000", not "₦180,000". | Backend message in the catalogue admin service (`PATCH` plan). |
| ADM-16 | Low | Package order, "What providers are paid" | "₦176,000 shared between providers, Oakly keeps ₦44,000.02 of ₦220,000": the two do not add up (positions sum to ₦175,999.98 after rounding). | Say the rounded share, or show the rounding. |
| ADM-17 | Low | Prices confirm dialog | "No price (No price)" in the Now column. | Console `lib/prices.ts` (the current test asserts it; change both). |
| ADM-18 | Low | Prices switches | Accessible name is "Doctor switched on" even when off (a screen reader says "Doctor switched on, off"). | Name the switch by the service only. |
| ADM-19 | Low | Applications, skills | Skill selects show raw keys ("nurse", "caregiver"); seeded specialization "nurse" in lowercase in the list. | Labels in the select; specialization display. |
| ADM-22 | Low | Bookings list | The page number is not in the address (refresh or Back returns to page 1), unlike Applications. | Keep `page` in the query string. |
| ADM-23 | Low | Assign / Reassign candidates | Not in distance order (0.22, 0.44, 0.22, 0.44, 0.67 km). | Confirm the intended order (skill first?) and say it. |
| ADM-27 | Low | Approve refund | An amount above the limit only greys the button; no message says why (the hint shows the range). | Inline message. |
| ADM-28 | Low | Booking policy threshold | Same pattern: an out-of-range value greys Save silently. | Inline message. |
| ADM-29 | Low | Care plan detail | Shows medicines and their history only; the plan's tasks, diagnosis, risk level and dates are not shown to admins. | Owner: is that intended? |
| ADM-30 | Low | Raise a refund | Asks for the long booking id ("not the 8-character code") although every admin page shows codes. | Accept the code. |
| ADM-20 | Low | All | `favicon.ico` 404 (no icon). | An icon file. |
| ADM-21 | Info | `/people`, `/admin/audit`, `/money/payments` | Not built (off in the nav, as agreed); the routes show a bare 404 without the console frame. | A console not-found page, when convenient. |
| ADM-24 | Info | Batch detail | A batch whose every payout was cancelled at approval shows "Cancelled" with "Approved: <reason>" under it. Correct, but reads oddly. | Optional wording. |
| ADM-25 | Info | Booking policy | Only the short-visit threshold can be changed in the console; the other rules are read-only. | Confirm that is intended. |

No backend bug was found that breaks an endpoint; ADM-12 to ADM-15 are presentation gaps on the endpoints named.

**Update 2026-12-03:** ADM-11 and ADM-12 were fixed in apps#106 and backend#118. **ADM-13 to ADM-30 were fixed in one batch** (owner: "fix them na in one batch"): see [`2026-12-03-admin-sim-pass-leftovers.md`](2026-12-03-admin-sim-pass-leftovers.md). ADM-25 is recorded as no change (the read-only rules are intended).

## Not verified

- **Real Paystack**: transfers, refunds and the account-name lookup used the local fake; the send jobs (`dispatch_due`) were not run during the walk, so no approved payout or refund moved to Processing on screen.
- **E-mail delivery**: invite links, request-changes and rejection e-mails, care-alert e-mails (no e-mail provider configured). The invite link itself was created and shown.
- **Safari, Firefox, a screen reader, phone width (375 px)**: only Chromium at 1440 and 820 was used. Keyboard-only use was not walked.
- **Verification, Support and Clinical Reviewer roles** were created but not walked page by page (their nav follows the same matrix the four walked roles matched).
- **Caregiver approval happy path in the UI**: approval was walked only up to the server's precondition refusal (approvals themselves were made by the seed scripts through the same endpoints).
- **Idle timeout and session expiry**, the 409 "someone else changed this" on prices and pay weights (two browsers at once), MFA reset of another admin, disabling the last Super Admin (there were several).
- **Live admin.oaklycare.com**: not touched by design.

## Operate / roll back

The fixes are console-only (no API or schema change). Roll back by reverting the seven commits; nothing else depends on them. To repeat this pass: see the ledger `ledgers/LEDGER-sim-pass-admin.md` for the exact stack, seed order and helper scripts.

## Follow-ups

The two Medium items (ADM-11 decision, ADM-12 backend field), then the Low list in order. Walk the three unwalked roles and a 375 px phone width when a phone layout is wanted for the console.
