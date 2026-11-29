# SOP: patient reschedule screens (patient app, admin console, caregiver app)

| | |
|---|---|
| **What shipped** | The screens for the backend's patient reschedule (backend `Theoakshealthcare/backend#87`, migration 0034, and the fixes in `#89`). Patient app: Reschedule on the booking detail, the reschedule dialog, the "ask support" note. Admin console: a "Reschedules" card on the booking detail. Caregiver app: the `booking_rescheduled` push and the "Visit rescheduled" notice. Branch `feature/reschedule-ui`, one PR to `main`. |
| **Why** | A family can move a paid visit once or twice without paying, but until now only the API could do it. The server owns every rule (12 h window, 2 free reschedules, 28 days, the price), so the screens ask it and show what it says; nothing is hard-coded on a phone. |
| **Contract** | Backend guide `docs/fe-integration-guide-patient-booking-reschedule.md` (every body captured from the running app). The captures the tests use are copied to `apps/patient/test-utils/captures/booking-reschedule/` (and `apps/caregiver/test-utils/captures/booking-reschedule/` for the two pushes). |
| **Verified** | `tsc --noEmit` (patient, caregiver, admin, api-client), ESLint on the touched files, Jest/Vitest for the touched files only (see below). **Not seen on a simulator or device**: the calendar sheet, dialog layout and push delivery need a phone. |

## Patient app

| Where | Change |
|---|---|
| `src/screens/booking/RescheduleBooking.tsx` (new) | The dialog, drawn over the bookings list like `CancelBooking`. Reads `reschedule-terms` (never cached), shows the picker, then reads the terms again for the chosen time (`new_scheduled_date`, a UTC `Z` instant). The price card appears only once that time is accepted by the server (`new_time_ok`), and Confirm stays off until then. |
| `src/screens/booking/BookingDetails.tsx` | **Reschedule** (outline) plus "N free reschedules left" when the booking says `can_reschedule` and is paid and waiting. When it does not: a "Need a different time?" card with Contact support (words differ for "free reschedules used"). Nothing when the booking is unpaid, started, over, cancelled, or the API sent no reschedule fields. |
| `src/components/ui/date-time-field.tsx` | New optional `window` (`after` exclusive, `until` inclusive): days and the hourly chips outside it are disabled, and the month arrows stop at both ends. Without it the field behaves as before (booking form). |
| `src/domain/booking.ts`, `src/services/bookingMapper.ts`, `booking.service.ts`, `hooks/useBookings.ts`, `api/keys.ts` | `Booking.reschedule` (count, left, canReschedule, null when absent); `RescheduleTerms`, `RescheduleResult`, `ReschedulePrice`; `priceNote`, `canReschedule`, `waitsForVisit`, `reschedulesLeftText`; `useRescheduleTerms`, `useRescheduleBooking`. |
| `src/api/bookingErrors.ts` | `rescheduleErrorMessage`, `rescheduleOutcome` / `rescheduleCodeOutcome`, `isDefiniteRefusal` (below). |
| `src/domain/requestId.ts` (new) | A v4-shaped idempotency id (no `crypto.randomUUID` to rely on in Hermes). |
| `src/navigation/*`, `__tests__/v1Routes.test.tsx` | `RescheduleBooking` route (transparent modal). The "nothing out of v1" guard no longer lists reschedule; the route list pins the new screen. |

### Error handling (backend guide section 5)

| Server code | The screen does |
|---|---|
| `same_time`, `new_time_too_soon`, `new_time_too_far` | The server's sentence beside the picker; picker stays open; cleared by the next pick. |
| `price_changed` | Not an error: "The price has changed", terms read again, the new price shown, the next confirm sends the **new** `accepted_total_kobo`. |
| `reschedule_window_closed`, `reschedule_limit_reached`, `price_increase_needs_support`, `service_unavailable` | Dialog with the server's sentence and **Contact support**. |
| `booking_unpaid`, `booking_already_cancelled`, `booking_not_reschedulable`, `not_your_booking`, `booking_not_found` | Dialog with the server's sentence, no retry route. |
| `request_id_reused`, `request_id_too_long`, a 422 list, network, 5xx | Generic or network wording, confirm can be pressed again. The server's sentence is never shown for the two client-bug codes. |
| `already_rescheduled: true` | A success (a replay never uses a second free reschedule). |

Server sentences are shown as sent because they carry the live numbers (12 h, 2 reschedules, 28 days are admin settings). The app's own wording is only the fallback for a coded error that came without a sentence.

**Request id.** One id per target time. It is **kept** after a network failure or a 5xx (so a request that did land is not repeated) and **replaced** after a 4xx (a new attempt). Sending the same id with another time would be `request_id_reused`.

**Price wording.** Same price: "Your price stays the same". Lower: "You paid ₦50,000; the price now is ₦44,000. We will refund the ₦6,000 difference after your visit." (no date promised: Finance refunds after completion). A higher price is refused by the server and arrives as `can_reschedule: false` with Contact support, so there is nothing to confirm.

## Admin console

| Where | Change |
|---|---|
| `src/app/(console)/bookings/booking-detail.tsx` | New **Reschedules** card (hidden when the visit was never moved). One row per reschedule, oldest first: when, by (always the patient: only the booker can reschedule), from, to, quoted price against what was paid, credit, caregiver released, Current or Superseded. The sentence above the table says what is owed. |
| `src/lib/reschedules.ts` (new) | Wording only. The owed amount is the booking's `reschedule_credit_due_kobo` (the newest row's credit); rows are **never summed**. |
| (existing) Price card | `refund_required` with reason `reschedule_price_difference` already shows "Refund requested ... (Reschedule price difference)"; the reschedule card adds the link to `/queues/refunds`. |

No new permission: it is part of the booking detail (`bookings.read`). Before completion the card says the amount will be queued; after completion (`refund_required: true`) it says it is a pending refund in the queue and links there.

## Caregiver app

| Where | Change |
|---|---|
| `src/push/registration.ts` | `parseBookingRescheduled` (`{ type: "booking_rescheduled", booking_id }`). |
| `src/navigation/AppRuntime.tsx` | Tap: refresh home, the schedule, the notices and that booking, then open the bookings tab (never an offer). App open: refresh only, **no** banner (the banner opens an offer). One tap is handled once. |
| `src/account/notificationModel.ts`, `src/screens/account/Notifications.tsx` | A `booking_update` notice with `response: "info"` on a booking that has no caregiver (the "Visit rescheduled" row) opens the bookings tab, not an offer screen. Its title and message are the server's. |

The visit leaves the caregiver's schedule because the server clears the caregiver on the booking; the app holds no copy of its own, so the refresh above is all it takes. The re-offer for the new time is the ordinary `job_offer` push (unchanged), and its `scheduled_at` is the new time.

## Tests (touched files only)

| File | Proves |
|---|---|
| `apps/patient/__tests__/rescheduleUnits.test.ts` | Mapping of captures 001, 003, 004, 005, 006, 009, 011, 016, 018, 019, 023; allowed / not-allowed states; every captured error code (010, 012, 013, 014, 015, 017, 020, 021, 022) for wording and next step; uncaptured codes (`service_unavailable`, `booking_not_reschedulable`, `booking_already_cancelled`, `request_id_*`, 503) are marked SYNTHETIC. |
| `apps/patient/__tests__/rescheduleScreen.test.tsx` | Through the real app: the button and note states, same price and lower price (price shown before the POST, body has a `Z` time, a `request_id` and `accepted_total_kobo`), caregiver release, replay, a refused time, the window bounds, every not-allowed terms answer, every refused confirm, `price_changed` (re-confirm sends the new price), request id kept after a network failure and replaced after a refusal. |
| `apps/admin/src/app/(console)/bookings/booking-detail.test.tsx`, `src/lib/reschedules.test.ts` | The card from captures 024 and 026; two rows with the older one superseded and no sum (SYNTHETIC fixture). |
| `apps/caregiver/__tests__/rescheduleNotice.test.tsx` | The captured push (007), tap and foreground behaviour, the notice opens the bookings tab. |

## Things to know

- **api-client regenerated from `oakly/feature/booking-reschedule-fixes`** (#89 was open): re-run `pnpm api:sync` from `develop` once it merges; the diff should be small. The same regeneration also pulled in the FallGuard v2 schema, which broke two lines of `apps/patient/src/domain/fallguard.ts` (nullable fields); they got a `?? ""` / `?? 0` guard here. PR #80 deletes that file, so whichever merges second takes #80's side. The generated files will also conflict with the other open PRs that regenerate them: regenerate, never hand-merge.
- The captured list (023) carries only the three reschedule fields, and there is no capture of the patient's booking **detail** with them. The app reads the same three fields from the detail (the schema says so), so that part is from the OpenAPI, not a capture.
- Capture dates are fixed, the picker needs a window around the real "now": the tests move only the window bounds of captured terms.

## Follow-ups

- Simulator or device pass: the calendar sheet with a bounded window, the dialog on a small phone, push taps (needs a real device and a build).
- Admin form for the three reschedule settings (none exists).
- The admin row has no "who" field: the card says "Patient" because only the booker can reschedule. If admins ever reschedule on a family's behalf, the backend must send an actor.
- The caregiver notice cannot be told from other informational updates except by shape (`booking_update`, `info`, no caregiver on the booking). A `type` on the notice would be cleaner.
