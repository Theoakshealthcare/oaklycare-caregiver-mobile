# SOP: FallGuard v2.0 in the patient app (replaces the 24-question screener), and why the old app stopped at question 8

| | |
|---|---|
| **What shipped** | The patient app runs FallGuard v2.0 from the server's questionnaire: welcome (3 screens), date of birth, Part A, the red-flag check R1 to R7 and the Urgent screen, Part B, Part C, review, submit, the result (tier, why, actions, flags, provisional), the safety error, the under-60 referral, history, and an autosaved draft you can resume. The old 24-question screens are gone. Branch `feature/fallguard-v2-patient-app`, one PR to `main`. Backend: `Theoakshealthcare/backend#85` (SOP `backend/docs/sop/2026-11-25-fallguard-v2-backend.md`, FE guide `backend/docs/fe-integration-guide-patient-fallguard.md`, captures `backend/docs/fe-captures/patient-fallguard/`). |
| **Why** | The clinical lead's answers replaced the 24-question score with FallGuard v2.0 (handover PDF of 10 Nov 2026). The backend serves v2.0 since #85, and the build on the owner's phone could not get past question 8. |
| **Verified** | `tsc --noEmit` (patient, caregiver, admin), ESLint (patient), Jest for the touched files only, single worker: patient `fallguardDomain` (36 tests), `fallguard` (26), `v1Routes`; admin `booking-policy`, `booking-detail`, `bookings` (fixtures). Every body the tests feed the app is a **captured** backend response (`apps/patient/test-utils/captures/fg2/`, copied from the backend's capture run). **Not seen on a simulator or a phone: visual pass pending** (the simulator was held by another session). |

## Why the old app stopped at question 8 (diagnosis)

**Cause: the backend now serves v2.0 to a build that was written for the 24-question list. It is not a bug in the old app against the old backend, and not bad seed data.** The owner's belief ("only because their phone has the old app") is **half right**: updating the app fixes it, but the old app is not broken in itself; the contract changed under it.

| Evidence | What it shows |
|---|---|
| `GET /fallguard/questions` of v2.0 (capture `001-p-questions.json`): item order 1 to 7 is A1 to A7, **item 8 is `B1`, `type: "derived"`, `options: []`**, text "Age band, calculated from date of birth". | B1 is the age, worked out from the date of birth. It is never asked. The endpoint still lists it, in position 8. |
| The old runner (`FallAssessment.tsx` before this change) drew every question from the list and had **no Next button: choosing an option moved on** (`choose(i)` on tap). | A question with zero options has nothing to tap, so the person cannot go on. Only Back is left. |
| **Jest reproduction on the old screen** (kept in the session notes as `q8-repro-old-screen.test.tsx.txt`; run before the old screens were deleted): feeding the old app the v2.0 questions, answering 1 to 7 reaches "8 of 34 questions", prompt "Age band, calculated from date of birth", and the only buttons on screen are `["Go back","Back"]`. | Exactly the report: stuck on question 8, no way forward. |
| The old app's own test walked all 24 old questions to the result (`answers the 24th`), including question 8 ("pain or stiffness in knees, hips or back": No / Mild / Severe). | Against the old 24-question list the old app does not stall at 8. |
| Old seed (`app/scripts/seed_fallguard_questions.py`, git `3ff011d^`): question 8 is a normal 3-option question. HANDOFF: the seed was **never run on staging** ("No question available"), so the old backend could not have served the tester any question 8. | The tester must have been served v2.0. Backend #85 merged on 2026-11-25 and every merge to `develop` re-deploys staging. |
| Even past item 8 the old app would fail: it sends UUID ids and the option **text**; v2.0 refuses them (`fallguard_unknown_question`, backend SOP "Operate"). | The old build can never complete a v2.0 assessment, so the fix is the new app, not a patch of the old one. |

**Not verified:** I could not call staging, so "staging served v2.0 at that moment" is deduced from the merge and deploy history, not observed. Ask the tester which build they had, or `curl` staging `/api/v1/fallguard/questions` with a patient token and check item 8 is `B1`.

**What this change does so it cannot happen again:** the runner never shows `derived` items (B1), never assumes an item has options, and **refuses a questionnaire whose major version is newer than the app** (`SUPPORTED_QUESTIONNAIRE_MAJOR = 2`, a required item of an unknown type also refuses) with "Please update the Oakly app" instead of half running it. An old build still cannot be fixed from the server; this only protects the next one.

## How the new flow works

| Piece | Where | Behaviour |
|---|---|---|
| Data | `GET /fallguard/config` (`useFallguardConfig`, `parseConfig`) | One request gives items, `show_if`, R1 to R7, messages, welcome text, emergency number. **No question text is in the app.** The OpenAPI types the body as a free object, so it is parsed by hand and never cast; missing messages fall back to the bundled English, an unusable config is an error screen with Retry. |
| Runner | `FallAssessment.tsx`, `domain/fallguard/runner.ts`, `flow.ts` | A reducer over steps `dob`, `item:<id>`, `redflags`, `review`, `referral`. The sequence is rebuilt from the answers, so `show_if` items (A2, A3, A7 only when A1 is 1 or more; C3 only when B2 is 1) appear and disappear correctly; a changed answer drops the answers it hid. **Back walks the trail the person took and keeps every answer.** Progress reads "Part B, question 3 of 18" (Part A shrinks to 4 without a fall). |
| Item types | `QuestionView.tsx` | `single` (radio, send the code), `multi` (checkboxes; `NONE` / `NOT_SURE` are exclusive), `text_list` (C7, typed, split on commas to a list), `demographics` (C8, optional radios), `derived` (never drawn). |
| Required / unknown | `flow.ts` | Part A required (no skip). Part B: answer, or **"I don't know"** / **"Skip, ask my nurse"** (both send `"UNKNOWN"`, never 0). Part C: "Optional", Skip. Review lists unanswered items with Go back and blocks Submit while a required item is missing. |
| Red flags | `redFlags.ts`, `RedFlagsView.tsx`, `UrgentView.tsx` | After A7 = yes (PDF section 6) the seven items are asked as Yes/No and kept as **real booleans**. The check runs on the phone on every tap with no network: R2 to R7 yes, or R1 yes with C5 not 0 (including not yet asked), opens the Urgent screen at once. The server's `result.urgent` is the authority for the result. |
| Urgent screen | `UrgentView.tsx`, route `FallUrgent` | Full screen, #7B0000 with white text, large type (scales to 200%), the fixed `urgent.message` (bundled, so it works offline), **Call emergency number** (`tel:`, 112 from the config, bundled default 112), **Call my emergency contact** only when the profile has one, a secondary "I have read this". No booking, no marketing. "I need help now" sits in the same place (top right) on every assessment and result screen and on the FallGuard home. |
| Submit | `buildSubmitBody`, `useSubmitFallguard` | Only shown items, codes as the server wrote them, lists for multi and C7, `UNKNOWN` for unknown Part B, booleans R1 to R7, the date of birth typed by the person (the profile only holds an age, so it is not reused). Never a score. The button is disabled while the request is in flight (no `Idempotency-Key` yet). |
| Result | `FallResult.tsx` | The server's tier word with icon and colour (LOW #1E7B34 check, INTERMEDIATE #B45F06 triangle, HIGH #C0392B octagon, URGENT #7B0000 siren), the server's one sentence, "Why this result" (the item's `explain` for each top factor; an **unknown** factor shows "Not answered: <question>" instead of "You have ..."), top 3 actions then "See all actions", prompt-attention banner with a booking button, provisional label, disclaimer, versions. If `urgent`, the Urgent screen comes first. A scored result with no valid tier is never guessed: it becomes the safety screen. |
| Errors | `domain/fallguard/errors.ts` | 503 `SCORING_UNAVAILABLE`, any 5xx, no connection and an unreadable answer: **safety screen** (SR-5: no tier, the fixed text, the emergency number, Try again, the draft kept). 429: the server's sentence (wait). 422 naming an item: go to that item with the server's sentence. DOB codes: back to the date of birth. `fallguard_unknown_question`: the questionnaire changed, load it again and start over. FastAPI's list-shaped 422: a plain sentence. |
| Draft | `fallguardDraftStorage` (keychain) | Saved after every change, per user and questionnaire version, dropped after 30 days, wiped on sign-out and after a scored submit. "Continue my assessment" on the FallGuard home restores it. |
| History | `FallHistory.tsx` | Newest first with tier, date and version; an old 24-question row has no tier and reads "Earlier check". |

## Removed

`domain/fallguard.ts` (old shapes, `RISK_BANDS`, the 24-question section headings), the old `FallAssessment`/`FallResult`/`Fall` screens (rewritten), the old live fixtures `__tests__/fixtures/live/53..62-fallguard-*`, `test-utils/captures/fg-008..011`, the FallGuard section of `scripts/capture-live.mjs`, the old `fallguard.test.tsx`. The result screen's Share button and "Score : N" are gone (a health result sent as text conflicts with SR-11; the PDF share is the PDF).

## Decisions

- **The client computes no tier and no score**; the only logic is red-flag detection and `show_if`. The offline red-flag copy is bundled and a test keeps it equal to the server's.
- **Single `/config` request**, not `/questions`: it carries the red-flag items and messages the runner needs.
- **Explicit Next button** instead of the old tap-to-advance: a mis-tap on a health question should be fixable.
- **No consent screen (S4)** and no draft on the server: the backend had neither when this was built. *Update 2026-11-30: the consent screen and settings are built, stacked on this PR ([SOP](2026-11-30-fallguard-consent-app.md)); the server draft is still open.*
- **No gate-reason sentences** when this was built: the package supplies none (open item 3 of the backend SOP), so `GATE_REASON_SENTENCES` was an empty TODO constant and a raw code was never shown. *Update 2026-11-30: the server now serves a DRAFT sentence per code and the constant is a fallback copy of it ([SOP](2026-11-30-fallguard-consent-app.md)).*
- `apps/admin/src/test/booking-fixtures.ts` gained the reschedule fields the regenerated api-client now requires (so the admin typecheck stays green); the regeneration also brought in the vitals-flags and reschedule schemas that were already on `develop`.

## Still open (visible in `domain/fallguard/todo.ts`)

**Sign-off:** the owner signed off FallGuard v2.0 (Appendix E) on 2026-11-29 and said it can launch, so the app has no "not signed off" switch or banner. Real TODOs remain: a sentence for each gate-reason code; state emergency numbers (only 112); red-flag event queue (no endpoint); "Alert my carer" (no sharing consent); consent and mode screen S4; server drafts; PDF download, Share, reminders; audio read-aloud; Yoruba/Hausa/Igbo/Pidgin; pharmacist-review offer; tier override; the C8 labels ("Female", "Primary", ...) are the app's own plain wording because the package gives codes only. **R1 and C5:** C5 is asked in Part C, after the red-flag step, so at the red-flag step R1 yes is always Urgent (the PDF's "unanswered" rule); the "R1 yes with C5 = 0" outcome (banner only) can only come from the server after Part C. The onboarding slide still says "Fall Predictor – Predict. Prevent. Protect.": that wording is banned by SR-6 (`predicts`) and is the owner's Figma copy, not changed here.

## Operate / roll back

No config or migration. The app needs the backend at v2.0 (`develop` after #85). Rolling the app back brings back the stall on any backend serving v2.0. To change wording, change the backend content, not the app.

## Owner: check on a phone (the visual pass is pending)

Fall tab (Assessment button, "I need help now"), the three welcome screens, a date of birth, one question of each kind (single, multi with "None of these", the typed C7 box, C8), Back keeping answers, "I don't know" and "Skip, ask my nurse" on a Part B question, a fall in the last 4 weeks then a Yes on a red-flag item (Urgent screen, the call button dials 112), the review screen, the result (tier word and colour, why, actions), an under-60 date of birth, large text sizes, airplane mode on the FallGuard home and "I need help now".
