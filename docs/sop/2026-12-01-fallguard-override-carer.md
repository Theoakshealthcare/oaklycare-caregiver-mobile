# SOP: carer app FallGuard review screen and the console training switch (FallGuard tier override)

| | |
|---|---|
| **What shipped** | A trained nurse, physiotherapist or doctor can open a client's newest FallGuard result from the **Client profile** screen of a visit and change the risk level with a reason and a note (carer app); an admin can mark a caregiver's FallGuard training done or remove it on the caregiver detail page (admin console). The api-client is regenerated from the backend spec. Branch `feature/fallguard-override-carer`. |
| **Why** | Owner decisions of 2026-12-01 (tier override, items 2, 3, 7): a clinician with the admin-set training flag, for a client they are visiting who shares, does it in a carer-app screen; the flag is a small control on the console caregiver page. |
| **Needs** | Backend override PR (migration `0050`: `GET /fallguard/clinician/me`, `GET .../patients/{id}/latest`, `POST .../assessments/{id}/override`, `PUT /admin/caregivers/{id}/fallguard-training`) deployed first. Without it the entry button never appears (the lookup fails and the button stays hidden) and the console section is not drawn. |
| **Sim-verified** | iOS Simulator (iPhone 17 Pro, iOS 26.2, `npx expo run:ios`) against a local API from the backend branch: screenshots in [`docs/captures/fallguard-override/`](../captures/fallguard-override/). The console control was checked in the browser (text and a screenshot, no file saved). See "Verification" for what was not seen. |

## What the clinician sees

| Screen / state | What it shows |
|---|---|
| **Client profile**, a trained clinician and a visit booked for oneself | A **FallGuard** button beside "Add Notes". Not shown to anyone else, nor for a visit booked for a relative (the result belongs to the person who booked). |
| **FallGuard result**, can change | Client name and when it was checked, the risk level (word and colour), "FallGuard gave low risk. Reviewed by a clinician." when reviewed, why (the server's sentences), every earlier review (who, when, reason, note), and **Change the risk level** (or **Review again**). |
| The form | Only levels at or above the safety floor and not the one shown; a plain list of the seven reasons; a note with a live "N of 500 characters. Your client cannot see this note."; **Review** and **Cancel**. A missing level, reason or note is said in a plain sentence above the button. |
| The confirmation | "Change this risk level? You are changing <name>'s FallGuard result from low risk to high risk. Your client will be told that a clinician reviewed their result. They will see the new level but not your note. A review cannot be deleted, only replaced by a newer one." **No, go back** / **Yes, review**. Nothing is sent before Yes. |
| After Yes | "Review saved. Your client has been told that a clinician reviewed their result." and the new level. |
| At the safety floor | "The safety check sets this as the highest level for this client, so there is nothing to change." No button. |
| Refused | A lock and a plain sentence: no visit with this client in the next two days, or the client has not agreed to share. The refusal **replaces** a result already on screen. |
| A server refusal when sending | The server's code in plain words (newer result exists, below the floor, same level, rate limit); what was typed stays. |

**Console:** a "FallGuard training" section on the caregiver detail page: "done" or "not done", whether the person can review today and, if not, what is missing, an optional reason, and one button (**Mark FallGuard training done** / **Remove FallGuard training**). Readers without `caregivers.approve` see the state and no button.

## How

| Decision | Why / alternative rejected |
|---|---|
| The entry is on **Client profile**, shown only when `GET /fallguard/clinician/me` says `eligible`. | The server decides; the app never works out eligibility. The Figma had a "FallGuards" button there. |
| **One Idempotency-Key per confirmation**, kept until the review succeeds or the form changes. | A double tap or a retry must not review twice, and a late retry must not undo a colleague's review (backend rule). |
| The result query keeps **nothing** after the screen closes (`gcTime: 0`) and a refusal **replaces** the result on screen. | Found in the simulator: after sharing was withdrawn the old result stayed visible from the cache. Health data, so it must not outlive the server's permission. |
| The tier is never guessed: a result you can review with no valid tier is a contract error. | SR-3/SR-5. |
| The reason wording, the confirmation and the refusals are plain words written here (the handover names only the codes). | The clinical lead may reword them; the reason labels come from the server. |
| Console: the control writes the flag only and shows `blocked_message`. | An admin must not think the switch alone made someone a reviewer. |

## What's involved

- Carer app: `src/fallguard/reviewModel.ts` (types, parsing, wording), `src/services/fallguardReview.service.ts`, `src/hooks/useFallguardReview.ts`, `src/screens/booking/FallGuardReview.tsx`, `ClientProfile.tsx` (the button), `src/navigation/Navigations.tsx` and `StackNavigator.tsx` (the route), `src/api/keys.ts`.
- Console: `src/components/fallguard-training.tsx`, `src/lib/caregivers.ts` (`setFallguardTraining`, the `fallguard` block), the caregiver detail page.
- `packages/api-client/openapi.json`, `src/schema.d.ts` regenerated.
- Tests: carer `__tests__/fallguardReview.test.tsx` (13), `clientProfile.test.tsx` (3 added), console `fallguard-training.test.tsx` (6); bodies copied from the backend's live captures (`test-utils/captures/fallguard-override/`, `src/test/captures/fallguard-training.json`).

## Verification

- `pnpm typecheck` (all four workspaces) clean; ESLint clean on the changed files; Jest: the new file and `clientProfile`; Vitest: the caregiver detail folder and `src/components`.
- **Seen on the iPhone 17 Pro simulator (carer):** the FallGuard button; the result at the safety floor with no change offered; a LOW result with the form; the "Choose the new risk level" problem; the confirmation, **No, go back** closing it without sending, then **Yes, review** saving (the database held one review and its key); the saved state with the review history; the refusal when sharing was withdrawn; and no button after the training flag was cleared.
- **Seen in the browser (console):** the section for an untrained caregiver, marking it done (the notice, the new state, the history row).
- **Not seen:** a small iPhone (SE) and a large one; Android; large text sizes; the under-60 "no risk level" state and the "newer result" refusal on a phone (both are unit-tested); a real push reaching the client; the console on a narrow screen.

## Follow-ups

- The result card and review history use the phone's local time (24-hour); the patient app uses 12-hour. A shared formatter would remove the difference.
- Opening the review from a push or the client list (today only from a visit's Client profile).
- The clinical lead should approve the reason wording and the confirmation text.
