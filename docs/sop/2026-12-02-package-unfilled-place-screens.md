# SOP: a care package place nobody fills, the screens (patient app, admin console) (2026-12-02)

| | |
|---|---|
| **What shipped** | Patient: a "Your carer places" card on My package (the moved end date and why, each empty place and what is next, **Cancel this place** / **Cancel the whole package** once the server allows it), a confirm screen with the server's refund, and the "Oakly is reviewing" state afterwards. Admin: an **Overdue** filter and overdue badges on the package staffing queue; on the order page the term's extension, each slot's wait / alert / make-up / place cancel, and a "Places nobody has taken" card with the suggested refunds and an audited cancel of a place (or the whole package) for the patient, hidden without `bookings.cancel`. Branch `feature/package-unfilled-place-screens`. |
| **Why** | Backend #117 (slice 9, migration `0052`) added the rule: an admin alert after 3 days, the end date extended by the unstaffed days with make-up care, and a refund option after 14 days that Finance approves. It had no screens, so a patient could not see why their end date moved or use the option. |
| **Needs** | Backend `develop` 923eaa1 (migration `0052`). The api-client is regenerated from it (`OAKLY_BACKEND_DIR=../backend pnpm api:sync`, never hand-merged). |
| **Contract** | `backend/docs/fe-integration-guide-care-package-unfilled-slot.md`. Tests answer with the backend's own live captures: `apps/patient/test-utils/captures/pu-*` and `apps/admin/src/test/unfilled-fixtures.ts` (file named on each). |

## What the patient sees

The card is read on every running, paid, not-cancelled package (`GET /packages/orders/{id}/unfilled-slots`, fresh each time the screen opens) and shows when the term moved or a place was never taken.

| State (from the server) | My package shows |
|---|---|
| `extension_days > 0` | "Your package now ends on D instead of D0, because a carer place waited N days. The missed days are added at the end as make-up care, at no extra cost." and **Ends: D (N days added, no extra cost)** |
| A place never taken, `option_not_open` | "Carer place 2: still unfilled. Nobody has taken this place yet (N days so far). We are still looking. If it is still unfilled on D, you can cancel it and get its share of the price back." |
| A place `can_cancel` | ... "You can keep waiting, or cancel this place and get up to ₦X back, once Oakly approves it." **Cancel this place** |
| The last empty place (`last_position`) | "It is your last place, so it can only be cancelled with the whole package (below)", or "... once the refund we are reviewing for this package is done" when the whole option is `refund_in_progress` |
| A place cancelled | "Carer place 2: cancelled. This place was cancelled. Oakly is reviewing its refund and will tell you when it is sent." (neutral: an admin may have cancelled it for the patient) |
| `whole_order.can_cancel` | "Nobody has taken any place in your package yet. You can cancel the whole package and get up to ₦X back, once Oakly approves it." **Cancel the whole package** |
| A taken place | Nothing here (the care team section shows it) |

Confirm screen (`PackageUnfilledCancel`, `slotId` or null for the whole package): "What happens" (the place does not come back and later months are made without it, or "cancelled today and no more visits will happen" / the specialist-visit case), the wait, "your end date can move back", **Suggested refund: Up to ₦X**, the refund note (Oakly may approve less, never more; back to the card; banks take days), an optional reason (500), the red cancel button and **Keep waiting** / **Keep my package**. The confirm dialog repeats the refund and that the place does not come back. A refusal shows the server's sentence. On success it goes back: a place shows the cancelled line above; the whole package shows the existing Cancellation section ("Cancelled on D. No more visits will happen." when care ends the day it is cancelled, "We are reviewing your refund."). The patient app never says "refunded" before the server's `succeeded`.

## What the admin sees

| Page | New |
|---|---|
| Staffing queue | **Overdue** filter (All / Overdue only / Not overdue → `overdue=true/false`), a red "Overdue: N days unfilled" badge, "N days unfilled" for the others, and "The patient may now cancel this place for a refund." Empty overdue filter: "No place is overdue". |
| Order page, price card | Term "D1 to D2 (extended by N days for places nobody took; no charge)". |
| Order page, slots | An "Unfilled rule" column: Place cancelled T, First taken T / Never taken, Waited N days, Alerted T, Make-up: N days (+ ₦pay added, or no pay added); no make-up line on a voided slot. |
| Order page, "Places nobody has taken" | Read only when the order was extended or a place was alerted or cancelled. The extension sentence, a table per month-1 place (status, waited, alerted, when the patient may cancel, refund if cancelled), the whole-package line and why it is blocked when it is. With `bookings.cancel`: **Cancel carer N** and **Cancel the whole package**, each through the existing confirm dialog with a required reason (at least 3 characters, audited); the notice says the refund is requested as staff, so a different admin approves it in the refunds queue. Without it: no buttons and "Cancelling a place for the patient needs the bookings.cancel permission." |

## How, and the decisions

| Decision | Why / alternative rejected |
|---|---|
| Read the places on every running paid package | A place the patient cancelled leaves the order "fully staffed" with `extension_days` 0 (found on the simulator): gating on the order hid the "Oakly is reviewing" state. A failed read only shows an error when the order says something is waiting. |
| Never reference the cancel body schema by name | `owner-decisions-fixes` renames the care-package `CancelIn` to `PackageCancelIn`; the bodies here are literals typed by the path, so the rename needs no change here. |
| One confirm screen for a place and the whole package | Same layout, the server's numbers; reuses `ConfirmDialog`, `Input`, `CancellationSection` and the cancel screen's patterns from #104. |
| Admin cancel reuses `ConfirmActionDialog` | The console's single pattern for audited actions (reason, error kept in the dialog). |
| "Oakly" not "Finance" in the patient app | The cancel screens of #104 already say "Oakly reviews this refund"; the role is the console's business. |

## What's involved

| Area | Files |
|---|---|
| api-client | `packages/api-client/openapi.json`, `src/schema.d.ts` (regenerated from develop 923eaa1) |
| Patient | `src/domain/packageUnfilled.ts`, `src/components/packages/UnfilledPlacesCard.tsx`, `src/screens/packages/PackageUnfilledCancel.tsx`, `PackageOrder.tsx` (card, Ends row), `CancellationSection.tsx` (cancelled the same day), `hooks/usePackageOrders.ts`, `services/packageOrders.service.ts`, `api/keys.ts`, navigation (`PackageUnfilledCancel`), tests `__tests__/packageUnfilled.test.tsx`, captures `test-utils/captures/pu-*` |
| Admin | `lib/packages.ts` (overdue filter, unfilled reads and cancels, blocked wording), `packages/staffing/staffing-queue.tsx`, `packages/orders/order-detail.tsx`, `packages/orders/unfilled-card.tsx`, tests `packages/unfilled.test.tsx`, fixtures `test/unfilled-fixtures.ts` |

## Verification

- Local fast checks: admin typecheck + lint, patient typecheck, eslint on the touched patient files, api-client tests and "generated from the committed spec"; Jest `packageUnfilled`, `packageRenewCancel`, `myPackages`, `careTeamScreen`, `v1Routes`; Vitest `packages/` (32). CI runs the rest. (The patient's `expo lint` on this machine reports two errors in `useFallguard.ts` that are on main too; CI's run does not lint them.)
- Live, against my own uvicorn and a scratch database (`oakly_unfilled` in `backend-db-1`), fake Paystack, time SIMULATED like the backend capture script (rows moved back whole weeks, then the real sweep): iPhone 17 Pro and iPhone 13 mini (375 pt) simulators, the console in a browser at 1440 and 820. Screenshots in `docs/captures/package-unfilled-place/` (`0x` Pro, `1x` mini, `2x` console).
- Walked: a week in (option date), the staffing notices opening the package, a place waiting with the option open, cancel a place (Keep waiting, the dialog's No, then Yes with a reason: one POST, one `pending_approval` refund of ₦255,000, place void, end date back), every place empty and the whole-package cancel (Cancelled, "No more visits", reviewing, ₦170,000, end date back), the console queue and filter (`overdue=true/false` sent), an admin place cancel (reason under 3 characters refused, audit row with the reason, staff refund), the last place blocked by the refund in review, an admin whole cancel (dialog Cancel sends nothing), a support admin sees no cancel button.
- Fixed from the walk: the card vanished after a place cancel; a repeated sentence per place; the last place pointed at a missing button (both apps); "₦0 a month" wording; make-up shown on voided slots; tables cut off at 820; "You cancelled" when an admin did.

## Follow-ups

- The patient cannot see the status of a PLACE refund after "Oakly is reviewing" (no patient read of it; the whole-package refund shows in the Cancellation section). Needs a backend field on the unfilled view.
- Not exercised live: the Carers Gold whole cancel that keeps a specialist visit's share (unit-tested wording only), the `try_again` and `refund_in_progress` refusals of the POST (server sentence shown, tested with a captured refusal), push delivery.
- The backend master checklist (`backend/docs/checklist/MASTER_CHECKLIST.md`) should tick slice 9's screens when this merges.
