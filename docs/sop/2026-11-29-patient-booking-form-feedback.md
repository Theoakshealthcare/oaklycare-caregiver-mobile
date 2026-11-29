# SOP: patient booking form, owner's phone-test feedback (multi-select, fees, note placeholder)

| | |
|---|---|
| **What shipped** | A "Live-in" choice at the end of Duration (a configurable 24-hour stay, see below); "What Assistance Do You Need?" and "Do You Have Any Common Conditions?" take more than one answer; the summary shows one "Booking fee" (service + platform fee together) and a "Total"; the notes placeholder reads "Any note the care provider should note?". Branch `feature/patient-booking-form`, one PR to `main` (patient app; the Live-in part needs backend PR `Theoakshealthcare/backend#91`, `feature/live-in-duration`, no migration). |
| **Why** | Real users: "It's usually a combination" (several kinds of help), people manage "Diabetes mellitus and hypertension at the same time", "remove platform fee, let everything be absorbed into the booking fee, then Total instead of Estimated Cost", and the notes hint was reworded. |
| **Seen on a screen?** | **Visual pass pending.** Jest (renders the real screens) only: the iOS Release build plus scratch backend was not run for this change. Not seen on iOS, Android or a phone. |

## How
| # | Decision | Rejected / why |
|---|---|---|
| 1 | New `ui/multi-select.tsx` (`MultiSelect`, `toggleChoice`): the field shows a chip per tick plus a count badge; the bottom sheet has checkable rows (`accessibilityRole="checkbox"`, `checked` state), a hint line and a "Done (N selected)" button. Ticks apply at once; Done, the X or the backdrop just close the sheet. The ticked values are always returned **in the list's order**, not the tap order, so the text sent never depends on how the person tapped. | A modal with a pending copy and an Apply that can be cancelled: more state, and the people asking want speed. |
| 2 | `BookingDraft.assistance` and `.condition` are `string[]` (were `string`). `helpNeeded` / `conditionText` join with `", "` (`CHOICE_SEPARATOR`): `"Walking assistance, Wound dressing"`. "Other" is replaced in place by its typed answer (an untyped "Other" adds nothing; step 1 refuses to continue before then). `conditionText` drops "None" and returns `null` when nothing is left. | Sending a JSON array: the backend column is free text. |
| 3 | Conditions: `NONE` is the `exclusiveValue`: ticking it clears the rest, ticking anything else clears it. The field stays optional. Assistance stays required (at least one tick). | |
| 4 | `BookingSummary`: heading "Booking fee"; one grey "Booking fee" line = `bookingFee(quote)` = service fee + platform fee (rounded to kobo-safe 2 decimals), then bold "Total" = the server's `total`. The "Service fee", "Platform fee" and "Estimated Cost" lines are gone (the loading state says "Total"). The surge / discount / peak-hours notes stay. **Presentation only:** `POST /booking/preview`, `/booking/create` and the amount charged are untouched (`total = service_fee + platform_fee`). | Hiding the platform fee in the backend: out of scope and a money path. |
| 5 | `BookingStep2` notes placeholder: "Any note the care provider should note?" (label unchanged). | |

| 6 | **Live-in** (owner decision: configurable, placeholder, derived price). `GET /booking/services` now sends `live_in_minutes` per service (backend #91; `LIVE_IN_MINUTES`, default 1440, 0 = off, changed in the server env with no code change). `durationChoices` lists the catalogue lengths and then "Live-in (24 hours)" last (the label uses the server's length); an ordinary length equal to it is shown once, as Live-in. The summary says "Live-in (24 hours)"; the preview and create calls send the length as `duration_minutes` and the Total is the server's price (hourly rate x 24, plus platform fee). When the server sends none (null / absent) there is no Live-in. | A fixed 1440 or a price in the app: the number is the owner's to change. |

## What's involved
`apps/patient/src/components/ui/multi-select.tsx` (new), `src/screens/booking/{BookingStep1,BookingStep2,BookingSummary}.tsx`, `src/domain/{booking,bookingChoices}.ts`, `src/hooks/bookingDraft.ts`. `src/services/bookingMapper.ts` (reads `live_in_minutes`), `src/domain/{booking,bookingChoices}.ts` (`liveInMinutes`, `durationChoices`, `durationText`), `BookingSummary.tsx`; `packages/api-client/openapi.json` and `src/schema.d.ts` carry **only** the one new field (patched by hand from the backend's `BookableServiceOut`; a full `pnpm api:sync` would pull in the whole unrelated backlog since the snapshot was taken).

**Backend and other consumers (checked, nothing changed).**
- `bookings.assistance_type` is `String NOT NULL` and `condition` `String NULL` (unbounded varchar); the schema fields have no `max_length`, so no backend change or migration is needed for a multi-selection.
- Caregiver app: "Care Needed" and "Condition" rows (`BookingDetails.tsx`) wrap; the offer / assigned cards and the chat header use `assistance_type` as a title: a long list may be truncated by their line limits but nothing breaks. Admin console: the Assistance / Condition rows are plain text. The patient e-mails (`patient_email.py`) carry neither field.
- "Platform fee" wording that remains elsewhere (not changed here): the WhatsApp quote copy (`app/channels/whatsapp/copy.py` `quote_platform_fee`, shown beside "Service fee" and "Total") and the admin console booking detail (`booking-detail.tsx` "Platform fee" row). The e-mail templates and receipt text contain no fee wording.

## Verification
Jest, one worker, named files (plus `domain.test.ts` for the Live-in list; the Live-in flow test builds its catalogue answer from the capture plus the new field): `multiSelect.test.tsx` (new: order, exclusivity, chips/count, checked state), `bookingUnits.test.ts` (join, "Other" typed answer, "None" dropped, create body, `bookingFee`), `bookingFlows.test.tsx` (step 1 multi-select flow and typed-answer validation, summary headings/lines, create body `assistance_type: "Walking assistance, Wound dressing"` and `condition: "Hypertension, Diabetes"`, notes placeholder), `typing.test.tsx`: 5 suites, 106 tests pass. `tsc --noEmit` and ESLint clean. CI runs the rest.

## Operate / roll back
Patient app release only; revert the PR. No server change, no data migration: a booking already stored with a single value reads the same.

## Follow-ups
- Look at the two sheets and the summary on a simulator / phone (visual pass pending); check the chips wrap well at large font sizes.
- Live-in: the owner's real length / price / payout; other services stay an open owner question (session notes `booking-form-live-in-and-services.md`). Merge backend #91 first (or together): until the server sends `live_in_minutes` the app shows no Live-in.
- If the caregiver offer card truncates a long combined `assistance_type`, show it on two lines there.
