# SOP: patient app Vitals tab is read-only (caregivers record)

| | |
|---|---|
| **What shipped** | `apps/patient`: every way for a patient to add or edit a vital reading is gone. The six tiles keep the latest reading with its Normal / High / Low / Critical badge; History, "Who can see my vitals" and Download Report stay. Backend half (the server refuses a patient's write) is backend PR `Theoakshealthcare/backend#90`. Branch `feature/patient-vitals-readonly-gps`. |
| **Why** | Real patient-app users (Android phone test): patients should not type vital signs; the caregiver records them at a visit and the patient only sees the updates. Hiding the control and refusing on the server go together. |
| **Verified** | `tsc --noEmit`, ESLint on the touched files, Jest (single worker): patient `vitals` (28), `domain`, `names`, `vitalChart`, `v1Routes`. **Not seen on a simulator or device** (plain Views and Text, no native module; visual pass pending: the booking-form session holds the simulator). |

## What the patient sees now

| Where | Before | Now |
|---|---|---|
| Vitals tiles | a "+" beside the badge on each of the six cards | badge only; no control that adds |
| Vitals tab, above the tiles | nothing | one line: "Your caregiver records these readings during a visit. You can see and download them here." |
| A tile with no reading | "No reading yet" | "No reading yet" and, under it, "Appears after a caregiver's visit" |
| A vital's monitoring page, no readings | "Tap + on the Vitals page to add one." | "Readings appear here after a caregiver's visit." |
| History, no readings | "Add one from the Vitals tab." | "They appear here after a caregiver's visit." |

## Removed (dead code, not just hidden)

`screens/vitals/AddVital.tsx`, its `AddVital` route and `Navigations` param, `useAddVital`, `vitalsService.create`, and the domain code that only the entry sheet used (`VitalInput`, `toCreateBody`, the entry field specs, `validateEntry`, `entryToInputs`, the sleep time pickers' helpers, `UNITS`). `convertUnit`, `toReading` and the glucose / sleep readers stay: the monitoring page and History use them. Checked for other entry points: Home only reads (two tiles to the monitoring page), onboarding and FallGuard never wrote vitals.

## Does not touch

The caregiver app (it records through `POST /api/v1/vitals/` as the caregiver user), the patient's access grant screen, the admin console.

## Tests changed

`vitals.test.tsx`: the entry-sheet tests and the create-body domain tests are replaced by "is read-only" tests (no Add / Update / Edit control, the note, the per-tile hint, no non-GET call, the empty monitoring page wording). `domain.test.ts`, `v1Routes.test.tsx` lose the removed pieces.

## Roll back

Revert the PR; the backend refusal (backend #90) would then make a patient's save fail with its sentence, so revert both together.

## Follow-ups

- Visual pass on the Vitals tab (note line and the tile hint on a small phone).
- An old patient build still in the wild gets the backend 403 sentence on save; it shows the app's generic error dialog.
