# SOP: FallGuard consent (S4), FallGuard settings and server gate-reason sentences in the patient app

| | |
|---|---|
| **What shipped** | The consent screen (S4) with "Who is answering" (me, a family member, a carer, a nurse), the three toggles (SERVICE required, SHARING and RESEARCH_TRAINING optional and off by default), the proxy line, the server's text; **FallGuard settings** (read the text again, change an optional consent, withdraw); the error handling when the server demands consent; the result screen's "Why this result" now uses the server's gate-reason sentences (the app's own copy is a fallback only). Branch `feature/fallguard-consent-app`, built on `main` after #80 merged (rebased 2026-11-30). Backend: `Theoakshealthcare/backend` PR for `feature/fallguard-consent` (migration `0037`), SOP `backend/docs/sop/2026-11-29-fallguard-consent-gate-reasons.md`. |
| **Why** | Backend SR-10: a FallGuard submit is refused with 403 `fallguard_consent_required` without an active SERVICE consent, so the app must ask, record, and recover from that refusal. The gate reasons were codes the app could not show; the owner supplied a DRAFT sentence for each. |
| **DRAFT** | **Legal approves the consent text and the retention period; the clinical lead approves the gate sentences.** Both come from the server (`GET /fallguard/consents`, `GET /fallguard/config`), so replacing them needs no app release. The app contains no consent wording. |
| **Verified** | `tsc --noEmit` (patient, api-client), ESLint on the touched files, Jest on the touched files only, single worker: `fallguardConsent` (16, new), `fallguard` (32, 6 new for S4: no consent opens S4, proxy line, active consent skips it, server 403 on submit, settings and withdrawal, load failure), `fallguardDomain` and `v1Routes`. Every body the tests feed the app is a **captured** backend response (`apps/patient/test-utils/captures/fg2/consent-*`, copied from the backend capture run; `002-p-config.json` is the new capture with `gate_reasons`). **Not seen on a simulator or a phone: visual pass pending.** |

## How it works

| Piece | Where | Behaviour |
|---|---|---|
| Data | `domain/fallguard/consent.ts`, `useFallguardConsent`, `useRecordFallguardConsent` | `GET /fallguard/consents` gives the text (intro, one paragraph per type with the retention years already filled in, the proxy line, the choices for who answers) and the state of each consent. Parsed by hand like the config (the OpenAPI types it as a free object). |
| S4 | `screens/fall/FallConsent.tsx` (`mode: "ask"`) | "Who is answering?" radios (the server's labels), the proxy checkbox once someone other than "Me" is chosen, one card per consent with the server's paragraph and a switch. **Nothing is pre-ticked.** Continue needs SERVICE on (and the proxy line when someone else answers); the optional two can stay off. It sends all three decisions, the text version shown and who answered in one request, then opens the assessment. |
| Settings | same screen (`mode: "manage"`), link "FallGuard settings" on the FallGuard home | Shows where each consent stands ("You agreed", "The text changed: please answer again", "You withdrew this", "You said no", "Not answered yet"), lets the person change the optional two, and read the whole text again. Turning SERVICE off asks "Withdraw your agreement?" first; after saving it says FallGuard can no longer be used until they agree again. Earlier results stay readable. |
| Gate on the home | `Fall.tsx` | "Assessment" and "Continue my assessment" go through S4 first when the consent state says it is not active. A tap while the state is still loading waits for it. If the state cannot be read the assessment opens anyway: the server decides, and the next point catches it. |
| The server refuses | `FallAssessment.tsx`, `classifySubmitError` kind `consent` | 403 `fallguard_consent_required` (never given, withdrawn, or the text changed on another device): the person goes to S4; the answers stay on the review screen and in the draft; after agreeing they are back on Review and press Submit again. No tier is shown or invented. |
| Text changed | `classifyConsentError` kind `outdated` | A grant with an old `text_version` is 409; the cached text is fetched again (the screen restarts the person's picks under the new text) and they are asked again. |
| Gate sentences | `FallResult.tsx` `whyLines`, `gateReasonSentences` | The server's `gate_reasons` first; the bundled `GATE_REASON_SENTENCES` (the same DRAFT wording) only fills a code the server did not send, e.g. a result opened before the config loaded. A code with no sentence shows nothing, never itself. A test keeps the fallback equal to the server's capture. |

## Decisions

- **Gating on the home is advisory, the server is the control** (SR-10). Failing open when the consent state cannot be read keeps FallGuard usable in a patchy network and the red-flag and Urgent screens unaffected; the 403 handler is the safety net.
- **Consent screen headings are the app's own words** ("Use FallGuard", "Share my result with people I choose", "Help improve FallGuard", plus required/optional); the paragraph under each is the server's text, shown as sent. The legal text is never paraphrased.
- **"Who is answering" is sent as `given_by_role` on the patient's own account.** A nurse, carer or family account recording for a patient from their own app does not exist yet (backend SOP, follow-ups).
- **No "Alert my carer" button was added** (there is no alert route). When it is built it must show only while SHARING is active, and the server refuses it otherwise.
- `api-client`: `openapi.json` and `schema.d.ts` were regenerated from the backend (develop plus `feature/fallguard-consent`); against `main` the only change is the new `/api/v1/fallguard/consents` route, its request schemas and the submit 403 note (no path was removed).

## Operate / roll back

No config. **Deploy with the backend consent change**: after it, every existing patient is asked on their next FallGuard use, and an app build without S4 cannot submit. Rolling the app back with the backend change in place leaves FallGuard unusable (403) until it is rolled forward.

## Still open

Legal approves the consent text and retention period; the clinical lead approves the gate sentences (both server data). Visual pass on S4 and the settings screen at large text sizes and with TalkBack/VoiceOver (switch labels, radio and checkbox roles are set, none was heard). 'Alert my carer', the red-flag event queue and the rest of `todo.ts`.
