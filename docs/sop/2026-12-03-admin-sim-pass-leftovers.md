# SOP: admin console sim-pass leftovers, console half (2026-12-03)

| | |
|---|---|
| **What shipped** | Every open Low/Info item of the admin verification pass ([SOP](2026-12-02-verification-pass-admin.md), "Open, ranked"), approved by the owner in one batch on 2026-12-03 ("fix them na in one batch"). Branch `fix/admin-console-sim-pass-leftovers` (base `main` `b01de54`), one PR. **Needs backend#119 merged first** (new fields `code`, `action_label`, `admin_name`, `skill_match`, `booking_code`; `packages/api-client` is regenerated from that branch). ADM-11 and ADM-12 were already done (apps#106, backend#118). |
| **Why** | Raw keys and ids on screen, a total that did not add up, a dialog that said "No price (No price)", a screen-reader name that lied, missing favicon and not-found frame, paging lost on refresh, silent greyed buttons, and care plans without their tasks. |
| **Backend half** | [`backend/docs/sop/2026-12-03-admin-sim-pass-leftovers.md`](https://github.com/Theoakshealthcare/backend/blob/develop/docs/sop/2026-12-03-admin-sim-pass-leftovers.md) and the live-captured FE guide `docs/fe-integration-guide-admin-sim-pass-leftovers.md` (backend repo). |

## Item by item

| ID | What the console does now | Files (`apps/admin/src/`) |
|---|---|---|
| **ADM-13** | Timeline shows the API's label; if an older API sends a raw key ("booking.assign", "Event queued: no_caregiver_found") a fallback map turns it into words. | `lib/audit-labels.ts` (new), `app/(console)/bookings/booking-detail.tsx` |
| **ADM-14** | Application History shows the action label and "By <admin name>" (never "Admin a357bb4f-..."); falls back to the map and to "an admin no longer on record". | `lib/audit-labels.ts`, `lib/caregivers.ts` (`AuditEntry`), `app/(console)/caregivers/applications/[id]/detail.tsx` |
| **ADM-15** | Backend message ("₦180,000"); the console shows it unchanged (seen in the catalogue editor). | none (backend) |
| **ADM-16** | "What providers are paid" now adds up: the providers' share is what the positions are actually paid (rounded per position) and Oakly keeps the price minus that. Example in the test: ₦175,999.98 shared, Oakly keeps ₦44,000.02 of ₦220,000. (The backend's `pool_kobo` is the unrounded pool, ₦176,000; the line no longer quotes it.) | `lib/packages.ts` (`payTermsSplit`), `app/(console)/packages/orders/order-detail.tsx` |
| **ADM-17** | Prices confirm dialog: a service with no price reads "No price" in Now, and a blank nurse multiplier that is still priced reads "1x, the default (₦5,000 / hour)" (it read "No price (₦5,000 / hour)"). The test changed with it. | `lib/prices.ts`, `lib/prices.test.ts`, `money/prices/prices.test.tsx` |
| **ADM-18** | The switch's accessible name is the service only ("Doctor"); on/off comes from `role=switch` and `aria-checked`. | `app/(console)/money/prices/prices.tsx` |
| **ADM-19** | Skill selects and chips show labels (Nurse, Nutritionist / Dietitian), option values stay the keys; the specialization column and header capitalise ("Nurse"). Reuses `roleLabel`. | `components/skills-editor.tsx`, `lib/caregivers.ts`, applications `queue.tsx` and `[id]/detail.tsx` |
| **ADM-20** | Favicon: `app/icon.svg` and `app/favicon.ico` (16/32/48 px). `/favicon.ico` answers 200. | `app/icon.svg`, `app/favicon.ico` |
| **ADM-21** | `/people`, `/admin/audit`, `/money/payments` (any unbuilt route) show "This page is not available yet" with a "Back to Overview" link **inside the console frame** (side nav, or the menu at 820). Real routes win over the catch-all. | `app/(console)/[...rest]/page.tsx`, `app/(console)/not-found.tsx` |
| **ADM-22** | Bookings list keeps `page` in the query string (`router.replace`, copied from Applications): reload and Back-from-a-booking return to the same page. Filters are still page-local, as before. | `app/(console)/bookings/bookings-list.tsx`, `page.tsx` (Suspense) |
| **ADM-23** | The picker keeps the API's order and says it in one line: "Best skill match first (specialization closest to the service), then nearest first." | `components/booking-actions.tsx` |
| **ADM-24** | A batch cancelled at approval reads "Cancelled at approval: <reason>". | `app/(console)/money/payouts/batch-detail.tsx` |
| **ADM-25** | **No change**: only the short-visit threshold is editable; the other booking rules are read-only by design. | none |
| **ADM-27** | Approve refund: an amount out of range shows an inline alert with the allowed range ("₦99,999,999 is more than you can approve now. Enter an amount between ₦0.01 and ₦44,000."), or "Enter an amount in naira, up to two decimals" for text; the button stays disabled. | `components/refund-actions.tsx` |
| **ADM-28** | Booking policy threshold: "Enter a whole number between 0 and 100." inline, tied to the field. | `app/(console)/settings/booking-policy/booking-policy.tsx` |
| **ADM-29** | Care plan detail adds a read-only "Plan" section: diagnosis, risk level, start, duration and last day, review due, allergies, special instructions, goals and tasks (all already returned by the API). | `app/(console)/clinical/care-plans/care-plan-detail.tsx`, `lib/care-plans.ts` |
| **ADM-30** | Raise a refund: one "Booking" field takes the 8-character code (any case, spaces, `#`) or the long id and sends `booking_code` or `booking_id`. | `components/refund-actions.tsx`, `lib/refunds.ts` (`bookingRef`) |

## Defaults taken (owner can change)

Labels come from the API with a console fallback; candidates are skill match then distance; "Cancelled at approval:" wording
(inferred: the approval reason is only set when a batch is approved, so a cancelled batch that has one was cancelled at
approval); the ADM-16 line quotes what the positions are actually paid (the alternative was to show the unrounded pool and a
rounding note); the favicon is a placeholder mark (a rounded square in the console's primary colour with an "O"), for a
designer to replace.

## Verification

| Check | Result |
|---|---|
| Typecheck (`pnpm --filter admin typecheck`), lint (`pnpm --filter admin lint`) | clean |
| Vitest on the touched and covering files (prices, packages, batch detail, booking policy, care plans, applications, refunds, booking actions, booking detail, audit labels, not-found) | all pass; the full suite and build are left to CI (house rule) |
| `pnpm api:generate` against the committed spec | no drift (spec synced from backend branch `fix/admin-sim-pass-leftovers`) |
| **Headless Chromium, 1440 and 820**, own `next dev` on :3100 against own API + scratch database | every item above seen working; 19 checks per width, results in `docs/captures/admin-leftovers/walk-results-{1440,820}.json`, screenshots `*-1440.jpg` / `*-820.jpg` |

What the walk showed (1440; the 820 results match): timeline in words; History "By Placeholder Walker"; candidates exact, exact,
partial, none with the one-line hint; refund raised with `#2ca0 249b` and the notice "Refund raised for booking 2CA0249B";
approve alert with the range; policy alert; care plan with tasks; three unbuilt routes inside the frame; `/favicon.ico` 200 and no
icon 404; bookings page 2 survives reload and Back.

## Not verified / known

- **Real data volumes and a real worker:** the walk used a scratch database with placeholder rows; payout batch, care plan and order were seeded (ORM or the catalogue capture), not made through real money flows.
- **Not-found status:** the not-found page answers HTTP 200 (not 404) under `next dev` because the console layout streams first; the page itself is correct. Check once under `next start`; if it is also 200, a `generateMetadata`/proxy status fix is a small follow-up.
- **Safari, Firefox, screen reader, 375 px:** not walked. The ADM-18 name is checked by role/name in tests and by `aria-label` in the browser, not with a screen reader.
- **Session B's apps changes** are in `apps/patient` and `apps/caregiver`, not here.

## Operate / roll back

Console only. Merge backend#119 first, then this PR; to roll back, revert the squash commit (the regenerated `packages/api-client`
goes with it; the older API still works with the older client). The console reads the new fields defensively, so a console
deployed before the API still shows labels (via the fallback map) except that raising a refund by code needs the API.

## Follow-ups

- Replace the placeholder favicon with the brand mark.
- Keep the Bookings list filters in the address too (only `page` is, like Applications' first cut).
- ADM-11 rest (`payments.read` / `caregivers.read` for the analyst after PII masking) is still an owner item.
