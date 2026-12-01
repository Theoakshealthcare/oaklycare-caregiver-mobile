# SOP: caregiver app, a care-package slot reads as one (offer and accepted job)

| | |
|---|---|
| **What shipped** | A package slot offered to a caregiver now shows a **"Care package" badge**, the **term** ("6 months") and the backend's own sentence ("Carer slot, month 1 of 6 (2 carers needed)") on the Bookings "New Request" card, Home's job request, the offer's detail page and the notification list; the **same badge** is on the accepted job (Bookings "Upcoming", Home's upcoming visit, the job detail), whose pay line now says "₦79,000.00 for this month's visits" instead of calling the month a session. Visit start/complete flows are untouched. Branch `feature/caregiver-package-offer` (PR in the checklist note). |
| **Why** | Backend #105 turns a paid package into recurring child bookings offered like any request; to a caregiver they looked like an ordinary "Caregiver visit". Accepting commits them to the whole term. |
| **Backend dependency (read this)** | The booking payloads carried **no package marker** (only the notification title/message text said so), so the badge could not be built without string-matching English. **Backend PR Theoakshealthcare/backend#110** (branch `feature/caregiver-package-marker`, additive, no migration) adds a nullable `package` object to `BookingResponse`, the notification's `booking`, the accept answer, `HomeOffer` and `HomeVisit`: `kind`, `slot_label`, `month_index`, `term_months`, `term_label`, `slots_needed` (no money, no order, no patient). `packages/api-client` was regenerated from that branch's spec (`pnpm generate` over its dumped `openapi.json`, no hand edit). **Merge #110 first.** Until it is deployed the app is safe: `package` is absent, so nothing is badged and every card looks as before. |
| **Figma** | None exists for packages. Reuses the Bookings card frame (`BookingCardFrame`), its mint chip and `BookingLine`; the badge is a solid-teal pill of the same shape as the other chips. |

## What the caregiver sees (verified on the iPhone 17 Pro simulator, screenshots `docs/captures/package-team/`)
| Surface | Shows | Shot |
|---|---|---|
| Bookings, New Request | Service chip, **Care package** + **6 months**, "Carer slot, month 1 of 6 (2 carers needed)", area, time, "22 visit days, 4 h each", View Details / Decline / Accept | 02 |
| Offer detail | Rows "Care Package" (the sentence), "Package Term", "Visit Days"; a line "Accepting this commits you to the whole package term, on the visit days shown."; Accept Job / Decline Job | 03 |
| Accepted job detail | Same two rows next to the patient's name; "Open visit steps" unchanged | 04 |
| Bookings, Upcoming | Badge, term, sentence, "Day 1 of 22 • 0 of 22 days done", "₦79,000.00 for this month's visits", Start Service / Get Direction | 05 |
| Home upcoming visit | Badge + term | 06 |
| Home job request | Badge + term + the sentence + visit days, Accept / Decline | 07 |
| Notification list | "Care package slot request", the sentence first in the detail line | 08 |

## How, and the decisions that matter
| Decision | Why |
|---|---|
| **The sentence is the backend's `slot_label`, shown as sent.** The app never rebuilds it | One source of wording (the backend also uses it in the push and the notification text) |
| **The marker is read by `packageOf` (`src/booking/packageModel.ts`) and an unknown or malformed value is never badged** | No guessing from text; an old server just shows ordinary cards |
| **A package slot's pay line is "for this month's visits"** (`sessionLine`), an ordinary booking keeps "(90 min session)" | `caregiver_earning` of a slot is the whole package month, never one session |
| **Offer details name the commitment** ("whole package term") | Backend guide: accepting commits to the term; do not show a one-visit card |
| **Notification title "Care package slot request"** | Otherwise a month-long commitment reads as "Caregiver visit request" |

## What's involved
| Area | Where |
|---|---|
| Logic | `apps/caregiver/src/booking/packageModel.ts`; `bookingCardModel.ts` (`sessionLine`); `account/notificationModel.ts`; `home/homeModel.ts` (`VisitView.package`); `services/booking.service.ts` (`Offer.package`) |
| UI | `components/booking/BookingBlocks.tsx` (`PackageBadges`, `badges` slot on the card frame), `OfferCard.tsx`, `AssignedCard.tsx`, `components/home/HomeBlocks.tsx`, `screens/booking/BookingDetails.tsx` |
| API client | `packages/api-client/openapi.json`, `src/schema.d.ts` (regenerated) |
| Tests | `__tests__/packageSlot.test.tsx` (11) on the backend's real captures in `test-utils/captures/package-slot/pk-006/007/027/028` (`patient-care-package-staffing/006, 007, 027, 028`) |

## Verification
`tsc --noEmit` (caregiver) clean; ESLint on the touched folders clean (one `require` warning in the test); Jest: `packageSlot`, `offers`, `bookingsParity`, `home`, `homeParity`, `recurringVisits`, `recurringVisitFlow`, `visit`, `notifications` all green. **Walked on the iPhone 17 Pro simulator** against a local API built from backend #110 (scratch database, local fake Paystack, placeholder people): logged in as a carer, saw package offers on Bookings, Home and the notification list, opened the offer detail, **accepted one** (real endpoint) and saw the accepted job on Bookings, Home and the detail.

**Not verified:** a small and a large iPhone, VoiceOver, Android, the push text on a device, the visit start/complete steps on the simulator (code untouched; Jest only), decline of a package offer, the month-2 rollover (not built in the backend).

## Operate / roll back
Revert the PR; the cards return to the ordinary look. The backend marker is independent and harmless if the app does not read it.

## Follow-ups
- The patient app still lists the package child bookings as ordinary visits (see the patient care-team SOP).
- The first visit time (09:00) is the backend's unconfirmed placeholder; the card shows it as the backend sends it.
- Android pass; notification push preview.
