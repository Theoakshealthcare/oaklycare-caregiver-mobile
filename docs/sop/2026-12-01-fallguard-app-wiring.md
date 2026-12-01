# SOP: patient app FallGuard wiring (Alert my carer, red-flag record, server drafts, reopen a result, submit key)

| | |
|---|---|
| **What shipped** | The patient app now uses the five backend follow-ups of backend PR [#108](https://github.com/Theoakshealthcare/backend/pull/108): **Alert my carer** on the Urgent screen (with the sharing-consent prompt), a **red-flag event record** with an offline queue, the **draft saved on the server** (resume on another phone), **reopening a result by id**, and an **Idempotency-Key on submit**. The api-client types are regenerated from the backend spec. Branch `feature/fallguard-app-wiring`. |
| **Why** | The consent SOP and the v2.0 app SOP listed these as "the backend gaps the app waits on". The Urgent screen had no way to reach a carer, nothing recorded that it was shown, an unfinished assessment died with the phone, and a double tap on Submit could store two results. |
| **Needs** | Backend #108 (migration `0045`) deployed first. Without it the new calls answer 404 and the app falls back to what it did before (the button says it could not alert, drafts stay on the phone, events stay queued). |
| **Sim-verified** | iOS Simulator (iPhone 17 Pro, iOS 26.2, a dev build from `npx expo run:ios`) against a local API from the backend branch: screenshots in [`docs/captures/fallguard-wiring/`](../captures/fallguard-wiring/). See "Verification" for what was and was not seen. |

## What the patient sees

| Screen / state | What changed |
|---|---|
| **Urgent** (all three entries: "I need help now", a red flag in the questionnaire, an urgent result) | Order is the PDF's: Call emergency number, Call my emergency contact (if set), **Alert my carer**, "I have read this". The Alert button is outline white, under the call buttons; the call buttons never wait for it. |
| Alert, first press without sharing consent | The server answers 403, the app fetches the **current sharing text** and shows it exactly in a white card ("Let Oakly alert your carer?", "Allow and alert my carer", "Not now"). Allow records SHARING and sends the alert; Not now says "We did not alert your carer. Call the emergency number, or someone you trust." |
| Alert, sent (200) | Button becomes "Carer alerted" (disabled) and "We have alerted your carer." Only a 200 says this. |
| Alert, no carer booked (409), rate limited (429), not delivered (502), offline | The server's own sentence (or "There is no internet connection, so we could not alert your carer. Call the emergency number, or someone you trust."), the button stays usable to try again, the call buttons stay. |
| **FallGuard home** | "Continue my assessment" also appears for a draft that lives only on the server (a new phone, a reinstall); "Start a new assessment" now deletes the old draft on the phone and on the server. Queued red-flag events are sent when this opens. |
| **Result** | Opens at once from the row the list has, and is checked against the server by id; a result opened by id alone loads first; offline, the row already loaded still shows. |

## How

| Decision | Why / alternative rejected |
|---|---|
| **One event per action** (`CALL_TAPPED`, `CARER_ALERTED`, `DISMISSED`), each with its own `client_event_id`, queued in the keychain and sent in order. | The server stores an event immutably (same id, different action is a 409), so one event per display with a changing action is impossible. Cost: a display closed by killing the app records nothing. |
| The queue stores **item ids and a time only**, keyed to the signed-in user; another account's events are never sent. A network failure, 401, 403, 429 or 5xx keeps the event and stops the run; a 4xx the server understood drops it. | Offline Urgent must work (SR-1); events must not leak across accounts; a bad event must not block the queue forever. |
| Sent on: every action (immediately), opening FallGuard home, the app coming to the foreground. | Not on sign-in or a timer: this is a record, not a safety path. |
| **The alert is tried first, consent second.** The app never remembers "sharing is on". | The server decides (SR-10). A withdrawn or outdated consent is learned from the 403, not from a stale cache. |
| **One Idempotency-Key per Urgent screen** for the alert; **one per set of answers** for submit (a retry and the safety screen's "Try again" reuse it; changing an answer makes a new one). | A double tap or a dropped response must not alert twice or store two results. |
| The server draft is saved **1.5 s after the last change**, whole each time, errors ignored; the phone keeps its own copy for offline. The newer copy wins; a server draft for another questionnaire version is ignored. | Autosave must never block the questions. |
| `step` and `trail` use the runner's own ids (`item:A5`), so the backend accepts `:` in a step (backend PR #108 follow-up commit). | Found while wiring: the first backend regex refused `item:A5`. |
| Rejected: showing the Alert button only after the SHARING consent exists (the PDF's "only if sharing consent exists"). | The brief wanted a consent prompt in place; with the button hidden there is nowhere to ask. The server still refuses without consent. |

## What's involved

- `apps/patient/src/components/fall/UrgentFlow.tsx` (new: records, alerts, asks for consent), `UrgentView.tsx` (the button, the prompt card, `onCall`), used by `screens/fall/FallUrgent.tsx`, `FallAssessment.tsx` and `FallResult.tsx`.
- `src/domain/fallguard/alerts.ts` (event body, `classifyAlertError`, `isFinalEventRefusal`), `draftSync.ts` (server draft mapping, `newerDraft`), `src/domain/ids.ts` (`newUuid`).
- `src/services/fallguard.service.ts` (new calls), `fallguardEventQueue.ts` (the queue), `src/hooks/useFallguard.ts` (`useAlertCarer`, `useRecordUrgentEvent`, `useFlushFallguardEvents`, `useServerDraftAutosave`, `useDiscardFallguardDraft`, `useFallguardResult`, `useSubmitKey`, the combined draft query).
- `src/navigation/Navigations.tsx` (`FallResult` takes `assessment`, `assessmentId`, `fresh`), `screens/fall/Fall.tsx`, `FallHistory` unchanged (still passes the row).
- `packages/api-client/openapi.json` and `src/schema.d.ts` regenerated (also picks up every other backend change since the last sync; `pnpm typecheck` is clean for all apps).
- Tests: `__tests__/fallguardAlertsDomain.test.ts`, `fallguardAlerts.test.tsx`, additions to `fallguard.test.tsx`; captured backend answers copied to `test-utils/captures/fg-alerts/` (`fakeApi` now records the `Idempotency-Key` header).

## Verification

**Jest** (the FallGuard files only, per the repo's local-check rule): 116 tests across `fallguard.test.tsx`, `fallguardConsent.test.ts`, `fallguardDomain.test.ts`, `fallguardAlerts.test.tsx`, `fallguardAlertsDomain.test.ts`; `pnpm typecheck` and `pnpm lint` clean. CI runs the full suite.

**Simulator, seen** (iPhone 17 Pro, dev build, local backend with a local fake push provider): Urgent with the new button; the sharing prompt with the server's text; Not now; allow then 409 "no carer booked"; sent (the fake push provider received `Please check on Amaka now.` and nothing else); 429 "alerted a moment ago"; 502 "could not reach"; offline (API stopped) notice; events recorded while the API was down reached the server with the phone's times after it came back and the app was foregrounded; the server draft saved while answering, then after a sign-out (which wipes the phone's copy) "Continue my assessment" appeared and resumed at the right question; a result reopened from home with a `GET .../result` in the API log; consent settings showed SHARING on after granting it from the Urgent screen.

**Not verified, plainly:**
- **Small and large iPhone layouts.** The app was installed on an iPhone 16e but the simulator input there would not take the sign-in, so only the iPhone 17 Pro (402 x 874) was seen. The Urgent content scrolls, but I did not see it on a 390-wide phone or an iPhone 17 Pro Max.
- **Submitting from the phone with the Idempotency-Key.** A full run through all 34 questions was not driven on the simulator; the header is proven in Jest (one key across the safety-screen retry) and the server side by backend tests and live captures.
- **The call hand-off.** The simulator cannot open the Phone app (`tel:` shows a warning), so only the recording of the tap was seen.
- **A real push on a real carer's phone**, and the caregiver app's behaviour on tapping it (it has no handler for `check_in_request` yet).
- Android (never opened). No EAS build was made.

## Operate / roll back

Ship after backend #108. Revert the PR to go back to the old Urgent screen; events already queued in the keychain are then never sent (they hold only item ids and a time) and go with the next sign-out or reinstall. The server drafts follow the backend's own expiry (30 days).

## Open questions / follow-ups

- The caregiver app: open the booking when a carer taps the "check in" push.
- A display that is closed by killing the app records no event; a mount-time event (with the action on a second event) would count displays but double the rows. Say if the clinical lead wants displays counted.
- A phone that still holds an older local draft after another phone submitted will offer "Continue my assessment" for it (the server draft is gone, the local one is not): harmless but confusing.
- PDF download / share, reminders, tier override (backend PR 3).
- The sharing consent prompt shows the server's DRAFT sharing text; legal approves the final wording.
