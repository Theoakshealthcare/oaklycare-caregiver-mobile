# SOP: patient booking form, owner's phone-test feedback (multi-select, fees, note placeholder)

| | |
|---|---|
| **What shipped** | "What Assistance Do You Need?" and "Do You Have Any Common Conditions?" take more than one answer; the summary shows one "Booking fee" (service + platform fee together) and a "Total"; the notes placeholder reads "Any note the care provider should note?". Branch `feature/patient-booking-form`, one PR to `main` (patient app only; no backend change). |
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

## What's involved
`apps/patient/src/components/ui/multi-select.tsx` (new), `src/screens/booking/{BookingStep1,BookingStep2,BookingSummary}.tsx`, `src/domain/{booking,bookingChoices}.ts`, `src/hooks/bookingDraft.ts`. `services/bookingMapper.ts` is unchanged (it already calls `helpNeeded` / `conditionText`).

**Backend and other consumers (checked, nothing changed).**
- `bookings.assistance_type` is `String NOT NULL` and `condition` `String NULL` (unbounded varchar); the schema fields have no `max_length`, so no backend change or migration is needed for a multi-selection.
- Caregiver app: "Care Needed" and "Condition" rows (`BookingDetails.tsx`) wrap; the offer / assigned cards and the chat header use `assistance_type` as a title: a long list may be truncated by their line limits but nothing breaks. Admin console: the Assistance / Condition rows are plain text. The patient e-mails (`patient_email.py`) carry neither field.
- "Platform fee" wording that remains elsewhere (not changed here): the WhatsApp quote copy (`app/channels/whatsapp/copy.py` `quote_platform_fee`, shown beside "Service fee" and "Total") and the admin console booking detail (`booking-detail.tsx` "Platform fee" row). The e-mail templates and receipt text contain no fee wording.

## Verification
Jest, one worker, named files: `multiSelect.test.tsx` (new: order, exclusivity, chips/count, checked state), `bookingUnits.test.ts` (join, "Other" typed answer, "None" dropped, create body, `bookingFee`), `bookingFlows.test.tsx` (step 1 multi-select flow and typed-answer validation, summary headings/lines, create body `assistance_type: "Walking assistance, Wound dressing"` and `condition: "Hypertension, Diabetes"`, notes placeholder), `typing.test.tsx`: 4 suites, 91 tests pass. `tsc --noEmit` and ESLint clean. CI runs the rest.

## Operate / roll back
Patient app release only; revert the PR. No server change, no data migration: a booking already stored with a single value reads the same.

## Follow-ups
- Look at the two sheets and the summary on a simulator / phone (visual pass pending); check the chips wrap well at large font sizes.
- Live-in duration and other services are open owner questions (see the PR report; findings in the session notes).
- If the caregiver offer card truncates a long combined `assistance_type`, show it on two lines there.
