# SOP: a patient moves one visit day of a recurring booking (patient app, caregiver app)

| | |
|---|---|
| **What shipped** | Patient app: a recurring booking's detail gets a "Recurring booking" card ("Visit 2 of 5") with **View visit days**; a **Visit days** sheet lists every visit with its status and **Reschedule this visit** where the server allows it; the **Reschedule this visit** screen moves ONE visit ("Only this visit moves"). Caregiver app: the new `booking_visit_day_rescheduled` push (quiet refresh, tap opens the bookings list) and the "Visit day moved" notice opens the JOB, not an offer. Branch `feature/series-reschedule-app`, PR to `main`. Backend: `Theoakshealthcare/backend#104` (no migration), guide `docs/fe-integration-guide-patient-series-reschedule.md`. |
| **Why** | The owner decided (2026-12-01) that a patient can move one visit day of a recurring booking, free, like a single booking. Until now the app could not reschedule a series at all. The server owns every rule (12 h window, 2 free moves per visit, 28 days, the booking's dates, one visit a day, whether the caregiver can make it), so the screens ask it and show what it says. |
| **Contract** | The captures the tests use are copied from the backend run (`apps/patient/test-utils/captures/series-reschedule/`, and `007`/`009` into `apps/caregiver/test-utils/captures/series-reschedule/`). `packages/api-client` regenerated from the backend branch (`pnpm api:sync`); re-run it from `develop` after #104 merges. |

## Patient app

| Where | Change |
|---|---|
| `src/screens/booking/VisitDays.tsx` (new) | Bottom sheet over the list. One card per visit (number, date, time range, status chip). `can_reschedule` true: **Reschedule this visit** and "N free reschedules left" (per visit). False on a visit still to come: the server's sentence, plus **Contact support** for the 12 hour wall and the used-up case. Finished, missed and cancelled visits show only their chip. |
| `src/screens/booking/RescheduleVisitDay.tsx` (new) | Same shape as `RescheduleBooking`: terms first (never cached), picker bounded by the server's window (already narrowed to the booking's dates), preview of the chosen time, confirm. Says "Only this visit moves", shows "Your price stays the same" (a series never reprices), says the caregiver stays and is told and that availability is checked at confirm. `caregiver_unavailable`, `another_visit_that_day`, `new_time_outside_series` show beside the picker (confirm again is a NEW attempt after a definite refusal); the limit and the 12 h wall offer Contact support. Success: "Visit rescheduled / Only this visit moved", **Back to visit days**. |
| `src/screens/booking/BookingDetails.tsx` | For a series: the "Recurring booking" card with **View visit days**; the whole-booking Reschedule button and the "Need a different time?" card are not shown (the server refuses both). Cancel is untouched. |
| `src/domain/booking.ts`, `src/services/bookingMapper.ts`, `booking.service.ts`, `hooks/useBookings.ts`, `api/keys.ts`, `api/bookingErrors.ts` | `Booking.series`, `VisitDay(s)`, `VisitDayTerms`, `VisitDayRescheduleResult`, `seriesProgressText`, `visitDayStatusLabel`; `visitDays`, `visitDayTerms`, `rescheduleVisitDay`; hooks; the new error codes in the existing outcome mapping. Days are identified by `id`, never by number (the server renumbers open days when one jumps over another). |
| `src/navigation/*`, `__tests__/v1Routes.test.tsx` | `VisitDays` and `RescheduleVisitDay` routes. |
| `src/components/StatusBar/screenChrome.ts` (`useDimBands`), `src/components/ui/overlay.tsx` | **Two fixes the simulator showed, both in shared code.** (1) When one overlay replaces another (`navigation.replace`, as the sheet does for the next dialog) the new one mounted before the old one's cleanup ran, and the cleanup cleared the dim: the strips over the status bar and under the home indicator went white under the new dialog. Only the hook instance that set the dim may clear it now (`__tests__/dimBands.test.tsx`). This also applies to the existing Reschedule and Cancel dialogs. (2) A centre dialog taller than the phone ran past both screen edges; `dialog` now has `maxHeight: 92%`, so its ScrollView scrolls inside the card. The new reschedule screen keeps its buttons outside the scroll area. |

## Caregiver app

| Where | Change |
|---|---|
| `src/push/registration.ts`, `src/navigation/AppRuntime.tsx` | `parseVisitDayRescheduled`; with the app open it refreshes home, schedule and notices quietly (no banner); a tap does the same and opens the bookings list. |
| `src/account/notificationModel.ts` | A `booking_update` + `info` notice whose booking still has a caregiver opens the **job** (before, only an empty caregiver was handled and anything else fell through to "offer"). |

## Verification
- Jest (touched files only): `visitDayReschedule.test.tsx` (patient, 11 tests, answers with the backend captures), `dimBands.test.tsx` (2), `visitDayNotice.test.tsx` (caregiver, 6), the existing `rescheduleScreen`, `rescheduleUnits`, `bookingUnits`, `bookingsList`, `chatWindows`, `v1Routes`, `rescheduleNotice`, `vitals`, `vitalsModel` all green. `tsc --noEmit` (patient, caregiver) and `expo lint` clean (caregiver has 34 pre-existing warnings, 0 errors). Two caregiver vitals test fixtures gained `correction_not_applied: false` because the regenerated schema made that field required (it moved on `develop`, unrelated to this change).
- Simulator: see "Simulator pass" below.

## Simulator pass (2026-12-01)
iPhone 16e (iOS 26.2), Debug build made with `npx expo run:ios --device <16e> --port 8082` from `apps/patient` of this branch (the `ios/` project was copied from the main checkout's untracked one; no EAS), `EXPO_PUBLIC_API_URL=http://localhost:8000`. **Backend: the one central stack** (`docker compose -p backend`, db and redis from the central volumes, the api container with this PR's backend branch `feature/series-reschedule` mounted over the image, started from that worktree because `develop` has no `visit-days` routes yet). One patient, one caregiver and one staffed series (6 visits) were seeded in the central DB with the backend factories; nothing is mocked: every answer below came from the running backend. Screenshots in `docs/captures/series-reschedule/`.

| # | Screen | Seen |
|---|---|---|
| 01 | Booking detail of the series: "Recurring booking", "Visit 1 of 6", View visit days; no Reschedule, no "Need a different time?" | yes |
| 02 | Visit days: visit 1 inside the 12 h wall (server's sentence + Contact support), visit 2 with Reschedule this visit and "2 free reschedules left" | yes |
| 03, 04 | Reschedule screen: bounded picker (days outside the booking's dates and the free window disabled), the time accepted, "Your price stays the same", buttons pinned | yes |
| 05, 06 | Confirm: success ("Only this visit moved", "1 free reschedule left"), Back to visit days: the moved visit is now Visit 4 (9 Dec) after the server renumbered, its counter 1 left, the others unchanged | yes |
| 07 | A day the caregiver cannot make (their other accepted visit): the preview accepts it, Confirm is refused, the message sits beside the picker, nothing moved | yes |
| 08 | A day that already has a visit: refused by the preview, Confirm stays off | yes |
| 09 | Chips Completed / Missed / Cancelled (set temporarily in the DB, restored) | yes |
| - | Contact support (from visit 1) opens Contact Us; Keep time returns to the list | yes |

**Not seen / not verified:** the limit-reached refusal (Jest only), the other "closed" refusals, the empty and load-error states of Visit days (Jest-less, simple), Android, a real phone, a real push, the caregiver app on a simulator (its two changes are Jest only). The simulator showed that **the existing "Reschedule" dialog has the same two layout faults** (truncated "Keep current time" / "Confirm new time" labels; its buttons below the fold on a small phone): the overlay fixes above help the second, the labels are a separate follow-up. The booking list card of a series still shows a Cancel button.

## Follow-ups
- Cancel for a series is still offered by the app; the server refuses it (support does it). Hide or reword it in a separate change (this PR was kept to the reschedule).
- Admin console: label a series' reschedule rows as visit-day moves (the row has no day id; backend follow-up).
- A real phone and Android; a real push delivery.
