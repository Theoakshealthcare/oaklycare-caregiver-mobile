# SOP: caregiver app simulator verification pass (2026-12-02)

| | |
|---|---|
| **What shipped** | A walk of `apps/caregiver` as it is on `oakly/main` `9d1960f` on the iOS Simulator (iPhone 17 Pro, iPhone 16e), 71 screenshots in `docs/captures/sim-pass-caregiver/`, nine small fixes (branch `fix/caregiver-sim-pass-1`, one PR to `main`) and a ranked list of what is not small. Each fix is re-shown on the simulator (`fix-01` to `fix-07`). |
| **Why** | The owner will not spend an APK build until the apps have been eyeballed: every screen against the designs, every button, the words, the layout, the features. This is the caregiver half; the patient half is `2026-12-02-sim-pass-patient.md` (#100). |
| **Result in one line** | About 60 screens, sheets and states checked on the Pro and 9 on the 16e. **No screen is broken or shows sample data; every main flow works end to end against the real API.** 9 defects fixed (2 Medium, 7 Low), 23 open (4 Medium, 15 Low, 4 Info). Nothing here blocks a test build, but CG-J, CG-Q, CG-H and CG-X need an owner decision before testers see them. |

## How it was run (what was real and what was not)

| Item | State |
|---|---|
| App | Debug build of `apps/caregiver` from `oakly/main` `9d1960f` (`npx expo run:ios --no-bundler`, Metro on :8081). Pro: iPhone 17 Pro, iOS 26.2 (402 x 874 pt). Small: iPhone 16e, iOS 26.2 (390 x 844 pt, the smallest phone here; **a 375 pt phone was not tested**). Both shut down at the end. |
| Build flags | Pro walk: the **code defaults** (KYC off, voice notes off), which is also what the eas `production` profile ships. 16e walk: the eas **`preview` (APK) flags**, `EXPO_PUBLIC_KYC_MODE=api` and `EXPO_PUBLIC_VOICE_NOTES=live` (owner asked for live voice notes on 2026-11-23). So both builds the owner can make were seen. |
| Backend | Own worktree of `oakly/develop` `d4aee7a` (alembic head `0050_care_package_renewal`), own uvicorn on :8041, a scratch database `oakly_simpass_cg` in the central Postgres container (UTC), a private Redis on :6399, a generated throwaway Fernet key. `backend-api-1` and `backend/.env` were never touched. |
| Paystack / push / Dojah | A local fake Paystack (:9942; bank list and name lookup), a fake Expo endpoint (:9944). No Dojah keys, so the hosted Dojah page was **not** opened (see CG-AB). **Nothing here proves live Paystack, a real push or Dojah.** |
| Seed | `docs/captures/sim-pass-caregiver/tools/sc_driver.py` (placeholder data, every step through the API where one exists; what is SQL or in-process is labelled in its docstring). **Grace** (approved nurse and carer, verified licence, `fallguard_trained`): an accepted visit today (Ada), an accepted 6-day series (Bola), offers of each kind (single, series, two care-package slots), past visits with vitals and notes, earnings available, pending (24 h) and held (short visit), a care plan for Ada, chat, a payout account held for name review, 12 notifications, Ada's FallGuard result with sharing consent. **Chidi** (carer only, not a clinician) with a visit for Ada and an approved account. **pending@** (under review). Plus two carers made in the walk: Kemi (sign-up through the app) and Tolu (KYC on the 16e). |
| Designs | The 33 Figma PNG exports under `ss/caregiver/` and the parity ledgers (`ledgers/PARITY-caregiver.md`, `SIM-caregiver-visual.md`), with the decided rules: built features on, unbuilt off, Figma typos fixed. The Figma MCP was not used (no file key). Figma PNGs are Display P3, so no brand colour was read from pixels. |
| Tool quirks (not app bugs) | The first tap after a screen change is sometimes dropped; fast injected typing drops or reorders characters (".com", "Way", " update" lost); typing while no field is focused hits the Debug build's `r`/`d` shortcuts and reloads the app; a Save tap while keystrokes are still landing saves a partial note. Pauses between steps avoided them. On the 16e the control tool's screenshot failed, so `xcrun simctl io` was used. |

## Coverage table

Result: **PASS** = works and matches; **PASS (note)** = works, a Low note below; **FIXED** = defect found and fixed here (re-shown); **OPEN** = defect left, listed below. Shots are `<name>-pro.png` / `-se.png` in `docs/captures/sim-pass-caregiver/`.

| # | Screen / flow | Device | Result | Defect | Shot |
|---|---|---|---|---|---|
| 1 | Onboarding slides 1-4, Skip, Get Started, Login link | Pro, 16e | PASS (note) | CG-A | 02, 60 |
| 2 | Create account: empty submit (4 messages), form, terms checkbox, sign-up | Pro, 16e | PASS (note) | CG-B | 03 |
| 3 | Verify email: wrong code alert, right code, Account created | Pro | PASS (note) | CG-C, CG-D | 04, 05 |
| 4 | Setup step 1: date, gender and state sheets, address, phone | Pro | **FIXED** | CG-E | 06, fix-01 |
| 5 | Setup step 2: "I apply as" multi-select, one licence block per role, licence number, Files picker upload (stored `license / nurse / RN-000123`, checked in the database), empty-submit messages | Pro, 16e | **FIXED** / OPEN | CG-E, CG-I, CG-J, CG-G | 07-10 |
| 6 | Consent page, Terms link (in-app browser), Give Consent, Profile Setup Completed | Pro | OPEN | CG-H, CG-K | 11, 12 |
| 7 | Under review status (role licences listed) | Pro | OPEN | CG-J | 13 |
| 8 | KYC step (identity verification, Dojah text, consent tick), Dojah unreachable | 16e | PASS / OPEN | CG-AB | 61, 62 |
| 9 | Login: wrong password, success toast, iOS Save Password | Pro, 16e | PASS | | 14 |
| 10 | Home: header, availability switch, week strip, location notices (allow / out of date / no GPS), CarePlan card (nurse only), appointments with Clock in/out, job requests (single, series "6 visit days", package badge + "1 month" + "22 visit days"), Earning Summary (matches the wallet), notifications, Client Care Access | Pro, 16e | **FIXED** | CG-U | 15-17, 40, fix-04, 63 |
| 11 | Bookings: New Request, Upcoming, Completed tabs and cards | Pro, 16e | **FIXED** | CG-P, CG-AA | 18, 24, fix-03, 64 |
| 12 | Job Details: package slot offer (commitment line), accept, accepted view (client, phone, pay) | Pro | PASS (note) | CG-N | 19, 20 |
| 13 | Accept the other slot of a package already held | Pro | **FIXED** | CG-M | 21, fix-02 |
| 14 | Job Details: series offer; decline dialog and decline | Pro | PASS (note) | CG-O | 22, 23 |
| 15 | Job Details: accepted series (visit day, payment) | Pro | **FIXED** | CG-V | fix-05 |
| 16 | Visit steps: Ready to set off, location explainer, iOS "Always" prompt, On my way, I've arrived, wrong code (tries left), clock-in dialog, right code, Visit in progress | Pro | PASS | | 25-28 |
| 17 | Series visit steps: "Day 1 of 6", On my way locked until 2 h before (time stated), "Too early to mark arrival" with "Enter the visit code anyway" | Pro | PASS | | 41 |
| 18 | Care plan from the visit (goals accordion) | Pro | PASS | | 29 |
| 19 | Record vitals: list, BP entry with keyboard, Saved (row in `patient_vitals`), Client Profile shows the new reading | Pro | PASS (note) | CG-AF | 30, 36 |
| 20 | Care notes: draft badge, save, Add a follow-up (append-only), offline save ("1 entry is saved on this phone"), Sync now | Pro | PASS (note) | CG-S | 33, 34 |
| 21 | AI Notetaker with voice notes **off**: subtitle, mic asks for the microphone, denied path ("Microphone is off") | Pro | OPEN | CG-Q | 31, 32 |
| 22 | AI Notetaker with voice notes **live** (APK flag): post-visit window, Gemini consent card, Ready to listen, English/Pidgin, Voice to text | 16e | PASS (look only) | | 65, 66 |
| 23 | Chat: header, booking card, stamps, quick reply sent, patient message arrives by polling, no call button (calling off) | Pro | PASS | | 35 |
| 24 | Chats tab: search, avatars, last message, "Closed" | Pro | PASS (note) | CG-AA | 54 |
| 25 | Client Profile (nurse): FallGuard + Add Notes, care plan card, latest vitals | Pro | PASS | | 36 |
| 26 | FallGuard override, **allowed** (trained nurse): result, Change the risk level, tier, reason, note required, confirm dialog, Review saved | Pro | PASS | | 37, 38 |
| 27 | FallGuard, **refused** (carer, not a clinician): no FallGuard button; after a visit ends there is no Client profile either | Pro, 16e | PASS | | 56, 64 |
| 28 | Complete visit: clock-out dialog (care plan warning), clocked-out page, short visit "under review by Finance" | Pro | PASS (note) | CG-T | 39 |
| 29 | Wallet: balance, pending with date, on hold "Under review", held-payout banner, masked account | Pro | PASS (note) | CG-AH | 43 |
| 30 | Bank account: pending review and 24 h pause banners; change: bank sheet with search, check, "doesn't look like the name on your profile", Save for review / No, change details, Cancel | Pro | PASS (note) | CG-AE | 44, 45 |
| 31 | Earning Payment list (Under review / Pending / Available), month picker | Pro | **FIXED** | CG-W | fix-06 |
| 32 | Download Payslip: share sheet, success page | Pro | OPEN | CG-X | 46, 47 |
| 33 | Wallet with no money and an approved account (Chidi) | Pro | PASS | | 57 |
| 34 | Profile Settings (nurse vs carer menus), Edit Profile (name locked after verification) | Pro | PASS | | 42, 52 |
| 35 | Care plans hub: Assigned (empty), Templates, template preview | Pro | **FIXED** / OPEN | CG-Z, CG-AC | 50, 51 |
| 36 | Security: change password empty submit | Pro | PASS (note) | CG-AG | 48 |
| 37 | Contact Us | Pro | **FIXED** | CG-Y | fix-07 |
| 38 | Account and Data: Delete dialog (cancelled), Log out confirm | Pro | PASS | | 49 |
| 39 | Notifications list | Pro | PASS (note) | CG-AD | 55 |
| 40 | Vitals tab with no visit in progress | Pro | PASS | | 53 |

Counts: **40 table rows covering about 60 distinct screens, sheets or states** on the Pro, **9** on the 16e (onboarding, create account, login, setup step 2, KYC step and its error, Home, Bookings, Completed, Job Details, AI Notetaker live).

## Fixed here (branch `fix/caregiver-sim-pass-1`, small commits, Jest on the touched files)

| ID | Sev | What was wrong | Fix and proof |
|---|---|---|---|
| CG-M | **Medium** | An approved nurse who tapped Accept on the second slot of a care package she already held was told **"Your profile isn't approved yet"** (every accept 403 except "not offered" was mapped to that sentence; shot 21). | `src/api/errors.ts`: an accept 403 shows the server's own sentence ("You already hold another slot of this care package.", declined, cancelled, rescheduled, skill removed); the approval wording stays for the server's "not approved" detail and an unreadable 403. Commit `8c1beb0`. Jest `errors` +2. Device: fix-02. |
| CG-P | **Medium** | A recurring series card said **"₦48,000.00 (120 min session)"**; ₦48,000 is the whole 6-day series' one earning (backend recurring-visits guide), so it read as one visit's pay. | `src/booking/bookingCardModel.ts` `sessionLine`: "₦48,000.00 for 6 visit days (120 min each)". Commit `142eb3e`. Jest `bookingsParity` +1. Device: fix-03. |
| CG-V | Low | The accepted series' Job Details had no visit-day row (its card says "Day 1 of 6") and an unlabelled "Payment ₦48,000.00". | `BookingDetails.tsx`: "Visit Days: Day 1 of 6 · 0 of 6 days done" and "₦48,000.00 for 6 visit days". Commit `5132feb`. Jest `arrivedEarning` +1. Device: fix-05. |
| CG-U | Low | Home availability switch: **ON looked OFF** on iOS 26 (white knob on the pale grey track), so "location out of date" (shown only while available) sat under a switch that looked off. | `HomeBlocks.tsx`: on iOS "on" is a white knob on a green track; Android keeps the Figma look. Commit `acaf27f`. Jest `home` +1. Device: fix-04. |
| CG-E | Low | Dropdown sheets had no bottom safe-area padding (last option and Done on the home indicator) and the selected row was iOS blue `#007AFF`. | `components/ui/select.tsx`: bottom inset padding, brand teal. Commit `89e7911`. Jest `onboardingCopy`, `setupStep2Roles` (no change needed). Device: fix-01. |
| CG-W | Low | Earnings list printed the visit code twice ("Visit VTGNARSC" over "VTGNARSC"). | `walletModel.ts` `transactionView` drops a reference the title already shows. Commit `0532678`. Jest `walletModel` +1. Device: fix-06. |
| CG-I | Low | "Preferred work hours **is** required". | "are". Commit `02c85e2`. |
| CG-Y | Low | Contact Us "send us an email at ..." began with a small letter (same as patient SP-04). | Capital S. Commit `96067e7`. Jest `staticScreens` updated. Device: fix-07. |
| CG-Z | Low | Template preview "45 days program" (its list card says "45-day Program"). | "45-day program, review every 14 days". Commit `0c82268`. Jest `carePlanHub` updated. |

## Open (not fixed), ranked

| ID | Sev | Finding | Suggestion / who decides |
|---|---|---|---|
| CG-J | **Medium (product)** | Setup step 2 lets a role through with **no licence uploaded** although each block says "Required to apply as ..."; the API accepts it, and the under-review screen then lists "Physiotherapist: Not uploaded yet" with **no upload button**, so the carer cannot fix it (shot 13). | Either block Save until each chosen role has a licence, or add an upload button to the status screen. Owner. |
| CG-Q | **Medium (owner)** | With voice notes **off** (the code default and the eas `production` profile) the AI Notetaker still shows a big mic; a tap asks for the microphone, records, then throws the audio away ("Voice transcription isn't available yet. Please type your note below.") and the page is titled "AI Notetaker". Nothing leaves the phone, but a carer can dictate for minutes and lose it. Deliberate in code (DP1-17). The eas `preview` (APK) profile has `VOICE_NOTES=live`, so the APK shows the live recorder instead. | Hide the mic and title the page "Visit notes" when off, or keep as is. Also confirm the APK should ship with live voice notes. Owner. |
| CG-H | **Medium (owner / legal)** | Consent page "Background Checks & Data Usage Consent" never says what the background check is or who runs it; the line above "Give Consent" says "By tapping Get Started" (`CONSENT_TERMS_ACTION`, Figma's word). | Legal wording; owner. |
| CG-X | **Medium (product)** | **Download Payslip** shares a plain `.txt` ("payslip_2026-12, Text Document, 694 bytes"), not a PDF; closing the share sheet without saving still shows "December Payslip Downloaded Successfully" (iOS does not report a cancel). | A PDF payslip from the backend (reportlab is already a dependency); success wording that does not claim a download. Owner. |
| CG-AB | Low (backend) | KYC: with the Dojah widget settings missing, `GET /caregiver/identity-verification` says `provider_available: true` but `POST .../sessions` answers 503; the app shows "temporarily unavailable" and cannot offer "Continue without for now", so the carer is stuck at step 3 (shot 62). `kyc_caregiver.state()` checks only the availability flag; `start_session` also checks `DOJAH_APP_ID / PUBLIC_KEY / WIDGET_ID / KYC_WIDGET_PUBLIC_BASE_URL`. Staging has them, so only on misconfiguration. | Fold the config check into `provider_available`. Backend. |
| CG-N | Low (backend) | After a carer accepts one slot of a care package, the **other slot of the same package stays in her New Request list**; Accept is refused (now with the right sentence, CG-M). | Drop sibling-slot offers from `open_offers` once one is held. Backend. |
| CG-AA | Low | Chats list has one row per booking, so the same client appears several times ("Bola Adebayo / No messages yet" x3) with nothing to tell them apart. | Show service or date under the name, or group by client. |
| CG-O | Low (copy) | A series offer has no "accepting commits you to all 6 visit days" line (the package offer has one). | Add the line; owner wording. |
| CG-T | Low | The clock-out dialog showed no running timer although this app started the visit 6 minutes earlier (Figma shows the timer). | Check where the start time comes from after a reload. |
| CG-S | Low | A follow-up note still demands a new Title ("Error / Please enter both title and note content"). | Prefill the parent title, or make it optional for a follow-up. |
| CG-AC | Low (copy) | Care plans hub says "No active care plans / Create one for a client you are visiting" right after the nurse's visit ended, though she authored that client's plan: the server lists only clients of live visits (by design). | Say "Plans for clients you are visiting now appear here". |
| CG-A | Low (owner copy) | Onboarding slides 2-4 speak to families ("chat with nurses", "Your Dad's Care giver has arrived", "Book a Nurse Instantly"); same as Figma. | Carer-facing slides; owner. |
| CG-B | Low (owner) | Sign-up: "By tapping Get Started" above a "Create Account" button; "Terms of Service**s**". | Owner (legal line; same as patient SP-10). |
| CG-C | Low (owner copy) | "Congratulations! Your account setup is complete!" then a button "Set up your Account"; "Let the learning journey begin!" though Learn is off. | Owner copy. |
| CG-G | Low | After an app reload during setup, step 2 has no Back, so step 1 cannot be reopened. | Add Back to step 1. |
| CG-AD | Low | A slot the carer declined shows "No longer available" in Notifications. | "You declined". |
| CG-AE | Low | Bank screen labels the account-number field "Enter Account Details". | "Account number". |
| CG-AF | Low | Vitals BP entry: the button says "Update Blood Pressure" for a new reading. | "Save". |
| CG-AG | Low | Change password messages mix "Enter ..." and "Please confirm ...". | One style. |
| CG-AH | Info | Wallet shows "₦16,000.00 on hold" and a banner "₦16,000.00 is waiting to be paid out": two different sums that read alike. | Owner to read once. |
| CG-L | Info (data) | Offer area "Lagos, Lagos" (server joins city and state; the seed's city is Lagos). | none |
| CG-D | Info | Verify email: after the wrong-code alert the number pad did not come back (simulator). | Re-check on a phone. |
| CG-R | Info | A placeholder once rendered letter-spaced ("N o t e  t i t l e"), normal on reopening: simulator text glitch. | none |

## Not verified (said plainly)

- **Real Paystack** (fakes only), **real push**, **Dojah's hosted page** (no keys; only the KYC step and its error), **Android**, **VoiceOver**, **a real phone**, a **Release** build, real GPS (a fixed simulator location was set).
- A phone narrower than 390 pt (no 375 pt device).
- **Voice notes recording and transcription** (the live screens were looked at; nothing was recorded: needs a real microphone, the backend switch and Gemini). **Calling** is off by decision and was not touched.
- Terms, Privacy, Cookies, About and FAQ pages: the in-app browser opened, but this Mac's DNS was down, so the pages themselves were not seen (CG-K).
- Forgot / reset password (walked in earlier passes, not this one); a successful change-password submit (left alone to keep the seeded login); Edit Profile save and photo upload; Create Care Plan from a template; vitals corrections; the Vitals tab during a live visit (only through Record vitals); the payout itself (Finance-side).
- A notification push tap, the location-stale push, chat after its 24 h window.

## Files and tools

- Seed and fakes: `docs/captures/sim-pass-caregiver/tools/sc_driver.py` (run from a backend checkout on `develop` with a scratch env file; see its docstring), `shot.sh` (simulator screenshot by device).
- Changed: `src/components/ui/select.tsx`, `src/screens/setup/CaregiverSetupStep2.tsx`, `src/api/errors.ts`, `src/booking/bookingCardModel.ts`, `src/components/home/HomeBlocks.tsx`, `src/screens/booking/BookingDetails.tsx`, `src/wallet/walletModel.ts`, `src/screens/account/Contact.tsx`, `src/screens/careplan/CarePlanTemplate.tsx`; tests `errors`, `bookingsParity`, `home`, `arrivedEarning`, `walletModel`, `staticScreens`, `carePlanHub`.
- Checks run locally: `tsc --noEmit` (caregiver; no shared types changed), `expo lint` (0 errors; no new warnings in touched files), Jest on `errors`, `bookingsParity`, `packageSlot`, `home`, `arrivedEarning`, `directions`, `walletModel`, `staticScreens`, `carePlanHub`, `onboardingCopy`, `setupStep2Roles`. CI runs the rest.

## Operate / roll back

Nothing to deploy beyond the normal app build. Each fix is its own commit and reverts alone. No API change.

## Follow-ups

The open table above; the four Medium items need the owner before testers see the build. Backend items CG-AB and CG-N belong in a backend PR.
