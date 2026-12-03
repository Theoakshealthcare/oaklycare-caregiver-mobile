# SOP: caregiver app simulator verification, pass 2 (2026-12-03)

| | |
|---|---|
| **What shipped** | A second walk of `apps/caregiver` on the iOS Simulator against the merged code (backend `oakly/develop` `c5e4a35`, alembic `0053`; monorepo `oakly/main` `e2a9282`): the features added since pass 1, the pass-1 "not verified" items that can be done on a simulator, a 375 pt phone, and 96 screenshots in `docs/captures/sim-pass-2-caregiver/`. One small fix (CG-R, with a Jest test) on branch `fix/sim-pass-2-caregiver`, one PR to `main`. |
| **Why** | The owner will not spend an APK build until a change has been **seen working** in a simulator. Pass 1 ([SOP](2026-12-02-sim-pass-caregiver.md)) found what was wrong; the leftovers batch ([SOP](2026-12-03-sim-pass-leftovers-apps.md)) fixed it. This pass re-checks the fixes on a real API and the things pass 1 could not reach. |
| **Result in one line** | **No High.** 2 Medium (both backend, neither blocks a build), 9 Low (1 fixed here), 6 Info. Every flow in scope works end to end on the iPhone 17 Pro and the 375 pt phone, **except what a simulator cannot do** (push, push tap, photo and licence upload, the microphone) and **Android, which was not run** (the owner said not to launch the emulator). |

## How it was run (what was real and what was not)

| Item | State |
|---|---|
| App | Debug build `com.oakly.oaklycaregiver` from `oakly/main` `e2a9282` (+ the CG-R fix). Pro: iPhone 17 Pro, iOS 26.2 (402 x 874 pt). Mini: a 375 x 812 pt simulator made for this pass (`xcrun simctl create`), deleted at the end. Metro on :8093 with `--clear`. |
| Build flags | Voice notes **OFF** (the code default) and **LIVE** (what the eas `preview` and `production` profiles set): the Pro was walked OFF, then Metro was restarted with `EXPO_PUBLIC_VOICE_NOTES=live` to look at the recorder, then restarted OFF for the mini. |
| Backend | Own worktree of `oakly/develop` `c5e4a35`, own uvicorn :8061, scratch database `oakly_sim2_cg` in the central Postgres container, private Redis :6409. `backend-api-1` and `backend/.env` were never touched. The shared backend venv lacked `reportlab`; I installed 4.5.1 so the PDF payslip could render (env note, not an app defect). |
| Fakes | A local fake Paystack (bank list and name lookup), a fake Expo push endpoint, and a control server (:9953) that moves the clock, ends visits, decides bank accounts and so on (`docs/captures/sim-pass-caregiver/tools/sc_driver.py`; what is SQL or in-process is labelled there). **No Cloudinary, no Dojah, no Gemini, no real push.** |
| Seed | Placeholder data: **Grace** (approved nurse and carer: today's visit, a 6-day series, a care package with 21 days, offers of every kind, past visits, vitals, notes, a care plan, earnings pending, available and held, a payout account), **Chidi** (carer only), **pending** (under review), and new carers made through the app (Kemi). |
| Tool quirks (not app bugs) | The first tap after a scroll or a screen change is sometimes dropped (retry); typing with no field focused hits the Debug build's inspector shortcuts; the password was pasted through the pasteboard (never typed or printed). |

## Coverage table

**PASS** = works and matches. **PASS (note)** = works, a finding below. **FIXED** = defect fixed here. **OPEN** = defect left. **NOT SEEN** = a simulator cannot do it (said plainly). Shots are `<name>-pro.png` / `-mini.png`.

| # | Screen / flow | Device | Result | Finding | Shot |
|---|---|---|---|---|---|
| 1 | Care-package slot card: "Care package" badge, "1 month", "22 visit days", offer text with the commitment line | Pro | PASS | | 03, 04 |
| 2 | Accept one slot: the **sibling slot stays in New Request and Notifications**; accepting it is refused with the server's own sentence | Pro | PASS (note) | M-1 | 05, 05b, 05c, 06 |
| 3 | Series offer: "6 visit days, 1.5 h each", "Accepting commits you to all 6 visit days" | Pro, mini | PASS | | 07, 77 |
| 4 | Series reschedule notice ("Visit day moved") and its tap | Pro | PASS (note) | L-5 | 08, 09 |
| 5 | Wallet: held payout, banner after Finance rejects an other-name account, pending date, "on hold for review" | Pro, mini | PASS (note) | I-1 | 11, 16, 16b, 56, 79, 80 |
| 6 | Bank decision seen by the app (approved, rejected through the admin API) | Pro | PASS (note) | I-1, I-2 | 16, 56 |
| 7 | Earning list and **PDF payslip**: server render, share sheet, "Payslip Ready" page | Pro, mini | PASS (note) | L-4 | 12-15, 81-83 |
| 8 | Visit notes, voice **OFF**: no mic, "Write your notes for this visit", save, follow-up prefilled, keyboard clears Save Note | Pro, mini | PASS | | 22-25, 89, 90 |
| 9 | Visit notes, voice **LIVE**: "Before you record" consent card, recorder only after the tick (and Undo), English / Pidgin, Voice to text | Pro | PASS (look only) | I-3 | 68, 69 |
| 10 | Setup step 2 with the CG-J licence block, reload, Back, Sign out dialog | Pro | PASS (note) | L-1 | 61-65 |
| 11 | Under review: waiting, and a rejected document with the **Upload** button | Pro | PASS (note) | I-4 | 66, 67 |
| 12 | Clinician FallGuard review: score, "Change the risk level", tier, reason, confirm, saved | Pro | PASS | | 29-32 |
| 13 | Create Care Plan from a template (preview, prefilled, created) | Pro | PASS | | 33-37 |
| 14 | Vitals tab during a live visit | Pro | PASS | | 26 |
| 15 | Vitals corrections | Pro | NOT AVAILABLE (no screen) | I-5 | |
| 16 | Chat: open window, closed after 24 h (clock moved), quick reply, patient message by polling | Pro | PASS (note) | I-6 | 38-40b |
| 17 | Location-stale notice on Home (clock moved) | Pro | PASS | | 28, 43 |
| 18 | Location-stale **push** and a push tap | Pro | NOT SEEN (a simulator cannot register for push) | | 17 |
| 19 | Decline a slot: dialog, "declined" wording in Notifications (CG-AD) | Pro | PASS | | 41, 42 |
| 20 | Single visit: On my way, code, clock-in, in progress, **clock-out with timer** and the held-pay warning, short-visit result | Pro | PASS | | 18-21, 44-46 |
| 21 | **Series day** clock-out and completion (pay credited once, at the last day) | Pro | PASS (note) | M-2 | 47-49 |
| 22 | Edit Profile save (name locked after verification) | Pro | PASS | | 50, 52 |
| 23 | Profile photo upload | Pro | NOT SEEN (no Cloudinary here: only the failure dialog) | I-4 | 51 |
| 24 | Security: change password (throwaway account), forgot and reset password end to end, sign in again | Pro | PASS (note) | L-6 | 53-55 |
| 25 | Bank screen: "Account number" label (CG-AE), other-name flow | Pro | PASS | | 56 |
| 26 | Sign-up terms line (CG-B), Terms in the in-app browser (CG-K), account-ready screen (CG-C) | Pro | PASS | | 58-60 |
| 27 | Onboarding slides 1-4 (CG-A): copy for carers, coral third slide | mini | PASS (note) | L-7 | 70-73 |
| 28 | FAQs (in-app browser) and Contact Us | Pro, mini | PASS (note) | L-8, L-9 | 57, 84, 85 |
| 29 | 375 pt phone: Home, Bookings, Job Details (offer and series day), Profile Settings, Payment and Earning, Earning list, share sheet, payslip page, Visit notes with the keyboard | mini | PASS (note) | L-3 | 74-90 |
| 30 | Android | | **NOT RUN** | | |

Counts: 30 rows; 96 screenshots (75 on the Pro, 21 on the mini).

## Fixed here (branch `fix/sim-pass-2-caregiver`)

| ID | Sev | What was wrong | Fix and proof |
|---|---|---|---|
| CG-R | Low | After the visit-code step (`letterSpacing: 12`), a later field's placeholder could come out spaced out ("N o t e  t i t l e"). Pass 1 called it a simulator glitch; the cause is the code field's spacing leaking into the reused native text view. | `src/components/ui/input.tsx`: `letterSpacing: 0` on every Input. Jest `__tests__/inputLetterSpacing.test.tsx` (2 tests). The mini's login and notes placeholders rendered normally with the fix (the glitch was intermittent, so this is consistent with the fix, not proof of it; the Jest test is the proof). |

## Open (not fixed), ranked

| ID | Sev | Finding | Suggestion / who decides |
|---|---|---|---|
| M-1 | **Medium (backend)** | After a carer accepts one slot of a care package, the **other slot is still in Bookings → New Request and in Notifications** (shots 05-05c). The CG-N fix (backend#118) put the filter only on `GET /caregiver/home`; `GET /booking/caregiver/bookings?status=new_requests` and the notification list were not given it. Accept is refused with the right sentence (CG-M), so nothing breaks, but it looks like an offer she can take. | Apply the same sibling-slot filter to the bookings list and notification query. Backend. |
| M-2 | **Medium (backend)** | **The booking response never carries `actual_start_time`**: not in `visit_day`, not at the top level, on a series day or an ordinary booking. After an app reload (or a visit started outside the app) the clock-out dialog has **no timer**, and the **short-visit warning ("your pay is held for Finance review") does not appear**, because it is judged from the start time. The hold itself still happens on the server, so a carer can clock out early without being told her pay will be held. **The leftovers SOP's claim that a series day reads the start from the server is wrong**; corrected below. | Add `actual_start_time` to `BookingResponse` (and to `visit_day`). The app already reads both (`src/visit/visitFlow.ts` `serverVisitStart`). Backend; sent to the lead as a pay-adjacent finding. |
| L-1 | Low | Setup step 1 shows an **empty form** after Back or an app reload, although the server saved the data (no prefill from the profile). The carer must retype everything to get past step 1 again. | Prefill step 1 from the profile. |
| L-2 | Low (backend) | The payslip PDF prints each visit code **twice** per row (the list on screen was fixed in CG-W; the PDF was not). | Drop the repeated reference in the PDF row. |
| L-3 | Low | On 375 pt a series card on Home wraps "In progress • Day 2 of" / "6" (the "6" alone on a line, shot 86). | Keep "Day 2 of 6" together (non-breaking spaces) or let the status sit on its own line. |
| L-4 | Low | The Contact Us screen has a different header (round back button, centred title) from every other page ("< Back", left title). | Use the shared header. |
| L-5 | Low | The "Visit day moved" notice names **no client and no series**, so with two series she cannot tell which one moved (shot 08). | Add the client name and the new date to the notice text. Backend text. |
| L-6 | Low (owner copy) | Password recovery: the button says "Send Recovery Link" but the flow sends a **code**; the code screen is titled "Verify Email Address"; the Reset Password confirm field's placeholder is "Enter New Password". | "Send code", "Enter the code", "Confirm new password". Owner wording. |
| L-7 | Low (owner / design) | Onboarding art does not match the carer copy: slide 2 ("Find Visits Near You") shows the family's "Your Dad's Care giver has arrived" card, slide 3 ("Get Paid") shows an elderly man who has fallen with a warning sign (shots 71, 72). The copy was fixed in CG-A, the art is the family art from Figma. | Carer art for slides 2 and 3. Design. |
| L-8 | Low (owner) | **FAQs** open oaklycare.com's family FAQ ("How do I book a caregiver or nurse?") for a carer (shot 84). | A carer FAQ page, or hide the row until there is one. |
| L-9 | Info/Low | Notifications: the Back chevron seemed to need a second tap (the edge swipe always worked). Unconfirmed: it may be the simulator dropping the first tap. | Re-check on a phone. |
| I-1 | Info | A wallet or bank screen that is already open stays stale after Finance decides the account until it is re-entered (push would refresh it on a real phone, which a simulator cannot show). | Refetch on focus or on app foreground. |
| I-2 | Info | Bank-decision **push** notifications and the push tap: not seen (see Not verified). The in-app result after the decision is correct (shots 16, 56). | none |
| I-3 | Info | Voice LIVE: the recorder and consent were looked at; nothing was recorded or transcribed (no microphone, no Gemini). | A real-phone check at the build. |
| I-4 | Info | Profile photo and licence upload cannot finish here (no Cloudinary): only the failure dialog ("Couldn't upload your photo") and the Upload buttons were seen. | A real-phone check at the build. |
| I-5 | Info | The caregiver app has **no screen to correct a saved vital**, although the API supports it. | Owner: build it or leave it to Operations. |
| I-6 | Info | Chats list: a transient gap in the avatar row while the list loads (shot 40b); seen once, not chased. | none |

## Not verified (said plainly)

- **Android was not run.** The owner told me not to launch the emulator. What I had started before that message: the Android toolchain was found ready (Android Studio's JDK, SDK in `~/Library/Android/sdk`, AVD `Medium_Phone_API_36.1`), the emulator booted, and `npx expo run:android` had only generated the native folder and begun downloading Gradle; **no app was built or installed**. I stopped all of it, deleted the generated `android/` folder (it was never committed) and released the lock. So: GPS and location permission, notifications permission, the hardware back button, text size and safe-area insets on Android, and the payslip share sheet there are all **not seen**. The Android prerequisites are in place for the owner's later go-ahead.
- **Push and push taps** (bank-decision notification, location-stale nudge, voice-note push): a simulator cannot register for push. The text each carries was checked in the Notifications list instead.
- **Photo upload, licence upload** (Cloudinary), **Dojah** (no keys), **Gemini transcription and the microphone**, **real Paystack**, **VoiceOver**, **a real phone**, a Release build, real GPS (a fixed simulator location was used).
- **A phone narrower than 375 pt**, and large text sizes (not tried).
- The decided placeholders (series reschedule one day at a time, pending-payout date) were read as shown, not re-decided.

## Correction to an earlier SOP

`2026-12-03-sim-pass-leftovers-apps.md`, row CG-T, said the clock-out timer reads a series day's start from the server. **The live API does not return it** (M-2): the timer is missing after a reload on series days as well as on ordinary bookings. That row and its follow-up line were corrected in this PR.

## Files and tools

- Seed and fakes: `docs/captures/sim-pass-caregiver/tools/sc_driver.py` (ports now overridable with `SC_PORT_BASE`; new control actions `bankdecide`, `dayresched`, `chatage`, `staleloc`, `nudge`, `sql1`), `docs/captures/sim-pass-2-caregiver/tools/shot.sh` (`shot.sh <pro|mini|android> <name>`).
- Changed: `apps/caregiver/src/components/ui/input.tsx`; test `apps/caregiver/__tests__/inputLetterSpacing.test.tsx`.
- Checks run locally: that Jest file, `eslint` on the two files (0 errors; the one warning, an unused `Box` import in `input.tsx`, was there before). CI runs the rest.

## Operate / roll back

Nothing to deploy beyond the normal app build. The fix is one commit and reverts alone. No API change.

## Follow-ups

M-1 and M-2 are backend work (a PR on the backend repo); M-2 should land before testers do early clock-outs. L-1 is a small app fix for the next pass. L-5 to L-8 need the owner's wording or art. Android still needs its first walk when the owner allows the emulator.
