# SOP: medication changes in the caregiver app and the admin console (2026-11-29)

| | |
|---|---|
| **What shipped** | Caregivers add and edit medicines (with a supervisor-liaison tick for non-nurses); the notice has the clinician's closing sentence; the admin console shows a client's medicines, the notice, the change history and the AI check result. Branch `feature/medication-changes-app` (PR to `main`). Backend half: `feature/medication-changes` (PR to `develop`, migration `0036_medication_history`); see backend `docs/sop/2026-11-29-medication-changes.md`. |
| **Why** | Clinical lead's answers to the Clinician Review Pack, section 2 (medication notice): "let's allow the caregivers to be able to edit and add medications as well based on prescriber's instructions. The caregiver must liaise with the Clinical/Nursing Supervisor", "Let the admin console reflect this as well", the closing line approved "including as annotated" (who to call: the family doctor or the designated doctor), and an AI background check for drug-drug reactions and dose inconsistencies. |

## How

| Area | Change | Files |
|---|---|---|
| Notice | One string, `MEDICATION_NOTICE`, now ends "For a question about a medicine, call the family doctor or the designated doctor." The existing test pins it to `openapi.json`. | `apps/caregiver/src/careplan/carePlanModel.ts` |
| Who may add or edit | The Add and Edit controls follow `capabilities.can_edit_medications` (any caregiver with a live visit), no longer `can_edit_plan`. A medicine's sheet is kept open by its own capability, not the plan's. Stop is not in the app (nurse only on the server). | `CarePlanDetails.tsx`, `MedicationsSection.tsx` |
| Supervisor liaison | When `capabilities.medication_supervisor_required` is true the form shows a checkbox "I have spoken to the Clinical/Nursing Supervisor about this medicine." The app refuses to save without it and sends `supervisor_confirmed: true`. It is the caregiver's own statement; nothing verifies it. | `MedicationModal.tsx`, `carePlanModel.ts` |
| Edit | `MedicationModal` takes an optional `medication`: prefilled (`draftFromMedication`), only changed fields sent (`buildMedicationPatch`: cleared text as `null`, the start date never cleared), the plan's current `version` as `expected_version`, nothing sent when nothing changed. New hook `useEditMedication`, service `patchMedication`, success page kind `medication_updated`. | `useCarePlanMedications.ts`, `carePlans.service.ts`, `CarePlanSuccess.tsx` |
| Admin console | New Clinical > Care plans: a list (`GET /admin/care-plans`) and a plan page (`GET /admin/care-plans/{id}` plus `.../medication-record`). Read only. Both reads are audited by the server, so neither is polled or refetched on focus and the cache is dropped on leaving. Permission: the existing `careplans.read` (the Clinical Reviewer and Super Admin hold it); no permission was added. | `apps/admin/src/app/(console)/clinical/care-plans/`, `apps/admin/src/lib/care-plans.ts`, `lib/nav.ts` |
| API client | `packages/api-client` regenerated, but only the medication parts were merged into `openapi.json` (the backend `develop` also carries the reschedule work, which this repo does not have yet; pulling it in broke unrelated admin test fixtures). Re-sync after the reschedule app PR lands. | `packages/api-client/openapi.json`, `src/schema.d.ts` |

## Verification

- `tsc --noEmit` clean in `apps/caregiver` and `apps/admin`; eslint 0 errors (13 warnings, all pre-existing, none in new files).
- Jest (single worker): `carePlanMedicationEdit` (7 tests: Add and Edit shown from `can_edit_medications`, supervisor box required and sent, prefilled edit sends only the change with the plan version, no request when unchanged, `supervisor_liaison_required` and `medication_stopped` messages), `carePlanMedicationsModel` (patch builder), `carePlanMedications`, `carePlanDetails`, `carePlanDetailsTasks`, `carePlanNotesProgress`: 113 passed.
- Vitest: `care-plans.test.tsx` (8 tests: list, search, notice always shown, active and stopped lists, history with before/after and the supervisor statement, AI check off and on, error with retry) and `side-nav.test.tsx`: 20 passed.
- **Not verified:** no device or simulator pass (visual pass pending); the admin pages were not opened in a browser against the running backend; the AI findings in the admin test come from a fixture, not a live AI service.

## Operate / roll back

Revert the PR. The backend keeps working with the old app (the new capability fields are additive). The admin nav item is hidden without `careplans.read`.

## Follow-ups

- Stop-a-medicine screen in the caregiver app (nurse only; the clinician pack did not ask for it).
- A real supervisor approval step (an account for the Clinical/Nursing Supervisor) if the clinical lead wants "liaise" enforced rather than stated; today it is a recorded tick.
- Admin screens to add or edit a medicine (the backend admin routes exist and are audited; the console only reads).
- Re-run `pnpm api:sync` once the reschedule app PR is merged.
- Visual pass on a device.
