# SOP: specialist providers in the caregiver app and the admin console

| | |
|---|---|
| **What shipped** | Caregiver app: setup step 2 asks for the licence of each role the caregiver applies as (the server's wording, issuing body and number as typed, upload per role); a "Your documents" checklist on the status screen; the role label on Profile comes from the granted roles; the visit names for every role (no "Nurse" assumed). Admin console: a role filter and a role column on the applications queue, a licence checklist and licence facts on each document, a **Providers** page (approved / available / applications per specialty, linked into the queue; the licence rule per role, editable). `packages/api-client` regenerated from the backend branch. |
| **Branch** | `feature/specialist-providers-app` (monorepo). Backend: `feature/specialist-providers`, PR #98 (migration `0040`), [backend SOP](../../../backend/docs/sop/2026-11-30-specialist-providers.md) with the per-role audit. **Merge the backend first**: the app calls `GET /caregiver/documents`, `roles` on home and the new admin routes. |

## Why
The data model knew five roles, but the apps were nurse-shaped: one "Upload License" with no role, no way to see or filter by role in the console, and the caregiver app could not name the caregiver's job.

## How (decisions)
| Decision | Why / rejected |
|---|---|
| The caregiver app shows **one document block per chosen role**, titled with the server's `licence_label`, and never names a regulator | The owner configures the wording (`/admin/provider-roles`). Rejected: a fixed list in the app |
| An older backend (no licence fields) still works: the parse falls back to "no licence required, generic labels" | The app can ship before the backend |
| The queue's role filter means **applied as** on the application tabs and **approved as** on approved and suspended | One control, the meaning follows the tab; the backend has two filters (`requested_role`, `skill`) |
| `serviceName` has a table of the catalogue's names, falling back to the old rule | "Physiotherapy visit", "Nutritionist / Dietitian visit"; an unknown type still reads |
| **Not changed: the onboarding carousel** ("Book a Nurse Instantly", "On-Demand Nursing Care") | It is the Figma copy, locked by `onboardingParity.test.tsx`; the words read like patient-app copy. A designer / owner decision (gap A1) |

## What's involved
Caregiver: `src/services/caregiver.service.ts` (role licence fields, upload fields, `getMyDocuments`), `src/components/setup/RoleLicenceBlock.tsx`, `DocumentsChecklist.tsx`, `src/screens/setup/CaregiverSetupStep2.tsx`, `VerificationStatus.tsx`, `src/screens/account/Profile.tsx`, `src/home/homeModel.ts`, `src/utils/labels.ts`, hooks and keys. Console: `src/lib/caregivers.ts`, `applications/queue.tsx`, `[id]/detail.tsx`, `components/licence-checklist.tsx`, `document-card.tsx`, `caregivers/providers/`, `lib/nav.ts`. Tests: `__tests__/specialistRoles.test.tsx`, `setupStep2Roles.test.tsx` (updated), `specialist-roles.test.tsx`.

## Verification
Typecheck and eslint clean in both apps; jest (single worker) on the caregiver tests that touch setup, home, onboarding gate, account, uploads: green; vitest on `src/app/(console)/caregivers`, the side nav, application actions and `src/lib`: green. **Not run on a device or in a browser against a live backend**: the screens were exercised by component tests with the backend's captured bodies.

## Operate / roll back
Revert the PR; nothing is migrated. The console Providers page needs `caregivers.read`; editing a rule needs `caregivers.approve`.

## Gaps and follow-ups
| # | Gap |
|---|---|
| A1 | Onboarding carousel copy is nurse / patient flavoured (locked by Figma parity) |
| A2 | The admin skills editor still lists role values as raw words ("nutritionist"); the labels elsewhere use "Nutritionist / Dietitian" |
| A3 | Step 2's specialization and service-area lists are still carer/nurse-centred (backend gap G1) |
| A4 | A caregiver cannot re-upload from the status screen (re-upload is on step 2, reached through "Edit my details") |
| A5 | No device pass: sign up as a physiotherapist, get approved, receive a package child booking, do a visit |
