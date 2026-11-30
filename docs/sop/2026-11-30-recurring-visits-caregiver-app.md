# SOP: recurring visits in the caregiver app (today's visit and the day-aware actions)

| | |
|---|---|
| **What shipped** | The caregiver app understands a **recurring booking** (one booking, one caregiver, many visit days; backend slice 4a-pre, migration `0041`, branch `feature/recurring-visits`): the offer says how many days and how long each, Home and the booking cards say "Day N of M", the visit steps act on the current day and send it as a staleness guard, and after a day that is not the last the app shows its own "Day N done, next visit ..." page. Everything is additive: an ordinary booking renders and calls the backend exactly as before. Branch `feature/recurring-visits-app`, one PR to `main`, **merge after the backend PR** (it adds the `recurrence` and `visit_day` fields the types come from). |
| **Contract** | Backend guide `docs/fe-integration-guide-recurring-visits.md` (every body captured from the running app, in the backend repo's `docs/fe-captures/recurring-visits/`). |
| **Verified** | `tsc --noEmit`, ESLint on the touched files, Jest (single worker) on the new tests and the existing suites they touch (`visit`, `arrivedEarning`, `home`, `homeParity`, `offers`, `bookingsParity`, `errors`, `shortVisit`). **Not seen on a simulator or device.** Nothing creates a series yet (no backend route), so it cannot be seen with real data. |

## What changed
| Where | Change |
|---|---|
| `src/visit/seriesModel.ts` (new) | Pure: `visitDayOf`, `seriesOfferOf`, `dayLabel`, `progressLabel`, `seriesOfferLine`, `visitDayParam`, `seriesFinished`, `dayDoneCopy`. A malformed or null `visit_day` is `null`, i.e. an ordinary booking. |
| `src/services/booking.service.ts` | `act(..., visitDay?)` adds `visit_day` to the body for the visit actions only when given; the result carries `visitDay` (the booking's current day after the action). `Offer.series` exists **only** for a recurring offer (an ordinary offer object is exactly what it was). |
| `src/hooks/queries.ts` | `useBookingAction` passes `visitDay` as a 4th argument **only when defined**, so an ordinary booking's call (and every existing test assertion) is unchanged. |
| `src/api/errors.ts` | `visit_day_not_current`, `visit_day_not_started_yet`, `visit_day_in_progress`, `visit_day_none_left`, `visit_day_not_in_progress`: read by `detail.code`, never by sentence. |
| `src/screens/visit/VisitFlow.tsx`, `SeriesSteps.tsx` (new) | Banner "Day N of M / x of M days done"; `visit_day` sent with on my way, arrived, start, complete; after `complete` with a status other than `completed`, a page with the **next** visit and the one-line pay note (credited once, at the end). After the last day the ordinary clocked-out page. `VisitSteps.tsx` and the visit-notes screens are **not touched**. |
| `src/home/homeModel.ts`, `components/home/HomeBlocks.tsx`, `components/booking/OfferCard.tsx`, `AssignedCard.tsx` | `dayLabel` on today's visit; the offer card line "30 visit days, 4 h each"; the assigned card line "Day N of M". Each line renders only for a recurring booking. |
| `packages/api-client/openapi.json`, `src/schema.d.ts` | Regenerated from the backend branch: `recurrence`, `visit_day` (booking views, home visits, home offers), `visit_day` on the action request, `visit_days` on the admin booking detail, `VisitDayOut`. The only unrelated line is the `live_in_minutes` description already on backend `develop`. |
| Tests | `__tests__/recurringVisits.test.ts` (model, offers, home card, error codes), `__tests__/recurringVisitFlow.test.tsx` (banner, the day sent, the day-done page, the last day, a stale day). |

## Not touched, on purpose
Another PR (care notes, #85) edits the visit notes screens and documentation, and #81 the medication screens: this PR edits neither. The drop-out button stays WhatsApp-only (a recurring booking's "I can't do the remaining days" is allowed by the backend between days but has no button here yet).

## Follow-ups
Drop-out for a series with the right wording ("the remaining days"); a per-day schedule list; a patient-app change (hide Cancel when `recurrence` is not null: the backend answers 409 `series_not_cancellable_by_patient`; the patient's visit code is already today's); the admin console's day list from `visit_days`; a device pass.
