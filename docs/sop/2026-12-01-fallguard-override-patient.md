# SOP: patient app, "Reviewed by your clinician" (FallGuard tier override)

| | |
|---|---|
| **What shipped** | The patient app shows a clinician's review of a FallGuard result: the reviewed tier with the label **Reviewed by your clinician**, a plain line saying what changed, the reviewed tier in the history and on the FallGuard home card, and a push or feed notice that opens that result. The api-client is regenerated from the backend spec. Branch `feature/fallguard-override-patient`. |
| **Why** | Handover PDF rule 14: "The result screen shows the overridden tier with a label 'Reviewed by your clinician' and the original remains in the history." The owner's decision 6 (2026-12-01): the patient sees the label, the new tier and a push; never the reason, the note or who. |
| **Needs** | The backend override PR (migration `0050`, `result.overridden`, the `fallguard_result` notice) deployed first. Without it nothing changes: `result.overridden` is absent, so the app shows the stored tier exactly as before. |
| **Sim-verified** | iOS Simulator (iPhone 17 Pro, iOS 26.2, dev build from `npx expo run:ios`) against a local API from the backend branch: screenshots in [`docs/captures/fallguard-override/`](../captures/fallguard-override/). What was and was not seen is under "Verification". |

## What the patient sees

| Screen | Change |
|---|---|
| **Result** (reviewed) | The tier box shows the **reviewed** tier (word, icon, colour, meaning), the teal label "Reviewed by your clinician" under it, and a small line: "Your answers gave low risk. A clinician changed it to intermediate risk." (or "A clinician looked at your result and kept this level." when the review confirmed the original). The recommendations are the server's, already worked out for the reviewed tier. |
| **Result** (not reviewed) | Unchanged. |
| **My assessments** | A reviewed row shows the reviewed tier and the label. |
| **FallGuard home** | The "Last result" card shows the reviewed tier and the label. |
| **Notifications** | The feed row "A clinician has reviewed your result. Tap to see it." opens that result (it has no booking). |
| **Push tap** | A push with `target: fallguard_result` opens the same result. |

## How

| Decision | Why / alternative rejected |
|---|---|
| `FgAssessment.tier` is now **the tier to show** (the reviewed one when there is a review); `originalTier` keeps `result.final_tier`; `review` carries the label and time. | Every list and screen that already reads `tier` shows the reviewed tier with no change; the original is still there for the one line that needs it. Rejected: a second field every screen has to choose between (one forgotten screen would show the old tier). |
| A review whose `tier` is not LOW, INTERMEDIATE or HIGH is ignored (the stored tier shows). | The app never guesses a tier (SR-3/SR-5). |
| The label is the server's (`overridden.label`), with the handover wording as the fallback. | The wording is the server's content. |
| The notice opens the result by id through the existing `FallResult` route (`assessmentId`), checked against `GET /fallguard/assessments/{id}/result`. | Reuses the "reopen a result" path from the wiring PR. |
| Nothing about the reason, note or clinician is read or shown. | The owner's rule; the server does not send them either. |

## What's involved

- `apps/patient/src/domain/fallguard/types.ts`, `result.ts` (parse `result.overridden`), `src/domain/notifications.ts` (`fallguardAssessmentIdOf`, the `fallguard_result` push tap), `src/push/native.ts`, `src/screens/home/Notifications.tsx`, `src/screens/fall/FallResult.tsx`, `FallHistory.tsx`, `Fall.tsx`.
- `packages/api-client/openapi.json`, `src/schema.d.ts` regenerated (`OAKLY_BACKEND_DIR=... pnpm api:sync`; the spec also carries whatever else the backend branch had).
- Tests: `apps/patient/__tests__/fallguardOverride.test.tsx` (5), using bodies copied from the backend's live captures in `test-utils/captures/fg-override/`.

## Verification

- `pnpm typecheck` (all four workspaces) clean; ESLint clean on the changed files (two older errors in `hooks/useFallguard.ts` are not from this change); Jest: the new file, `notifications`, `push`, `fallguardDomain` pass.
- **Seen on the iPhone 17 Pro simulator:** the notifications feed with two review notices; a tap on a notice opens the reviewed result (label, Intermediate risk, "Your answers gave low risk. A clinician changed it to intermediate risk.", recommendations for the reviewed tier); My assessments with a reviewed and an unreviewed row; the unreviewed result unchanged (screenshots 01 to 04).
- **Not seen:** a small iPhone (SE) and a large one (Pro Max); Android; a real push from the push provider (a `simctl push` was sent and no banner showed in the foreground, so the push-tap path is covered by the unit test only); the "kept this level" wording; large text sizes.

## Follow-ups

- The result PDF's Download and Share buttons are still not built in the app (the PDF already prints both tiers on the server).
- If a later review returns the tier to the original, the app says "kept this level"; the wording is ours and the clinical lead may reword it.
