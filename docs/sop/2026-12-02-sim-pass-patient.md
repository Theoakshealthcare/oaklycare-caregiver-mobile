# SOP: patient app simulator verification pass (2026-12-02)

| | |
|---|---|
| **What shipped** | A full walk of `apps/patient` as it is on `oakly/main` `fe22e10` on the iOS Simulator (iPhone 17 Pro, iPhone 16e), with 100+ screenshots in `docs/captures/sim-pass-patient/`, six small fixes (branch `fix/patient-sim-pass-1`, one PR to `main`) and a ranked list of what is not small. Fixes are re-shown on the simulator (`fix-01` to `fix-04` screenshots). |
| **Why** | The owner will not spend an APK build until the apps have been eyeballed: every screen against the designs, every button working, texts correct, layout good. This is the patient half; the caregiver app has its own pass. |
| **Result in one line** | about 50 screens, sheets and states checked on the Pro and 9 on the 16e; **no screen is broken or shows sample data**; 6 defects fixed (4 Medium, 2 Low), 18 open (3 Medium, 12 Low, 3 Info). Nothing here blocks a test build, but SP-07, SP-08 and SP-09 need an owner decision before the testers see them. |

## How it was run (what was real and what was not)

| Item | State |
|---|---|
| App | Debug build of `apps/patient` from `oakly/main` `fe22e10` (`apps/caregiver/scripts/ios-debug.sh --app patient dev`, local Metro on :8081). Pro: iPhone 17 Pro, iOS 26.2 (large). Small: iPhone 16e, iOS 26.2 (390 x 844 pt: the "small" phone available here; it is only 12 pt narrower than the Pro, so a 375 pt phone was **not** tested). Both shut down at the end. |
| Backend | Own worktree of `oakly/develop` `aff4f37` (alembic head `0048_care_package_visits`), own uvicorn on :8021, the ARQ worker, a scratch database `oakly_simpass_patient` inside the central Postgres container (UTC), a private Redis on :6389 (the central one needs the owner's password, which was not read), generated throwaway Fernet key. `backend-api-1` and `backend/.env` were never touched. |
| Paystack / push | A local fake Paystack (:9932) with a checkout page (:9933) and a fake Expo endpoint (:9934). **Nothing here proves a live Paystack account or a real push.** The app skips push registration on a simulator. |
| Seed | `docs/captures/sim-pass-patient/tools/sp_driver.py` (placeholder data): three approved carers; patient **Ada** with two completed visits (vitals recorded by the carer, one reading high), a cancelled booking with a refund, an upcoming accepted visit, a paid booking still looking, an unpaid booking, a paid and fully staffed Carers Basic package (22 weekday visits in two series), one FallGuard result; patient **Tunde** with nothing (empty states, FallGuard consent S4). Logins are phone digits plus the placeholder password in the script. |
| Designs | The 51 Figma PNG exports under `ss/patient/` and the parity ledgers (`PARITY-patient-A/B.md`, `docs/sop/*parity*`). The Figma MCP was not used: no file key was available. Figma PNGs are Display P3, so no brand colour was read from pixels. |
| Tool quirks | The first tap right after a sheet or screen change is sometimes dropped, and fast injected typing sometimes loses or reorders letters ("Lekki" became "Kelli", "Way" was dropped). Both are the same as P1-04 / P1-15 in `LEDGER-device-patient-pass-1.md`; typing with a pause between fields never lost a character, so they are treated as tool artefacts, not app bugs. |

## Coverage table

Result: **PASS** = works and matches; **PASS (note)** = works, a Low note below; **FIXED** = defect found and fixed here (re-shown); **OPEN** = defect left, listed below. Screenshots are `<number>-<name>-pro.png` or `-se.png` in `docs/captures/sim-pass-patient/`.

| # | Screen / flow | Device | Result | Defect | Shot |
|---|---|---|---|---|---|
| 1 | Onboarding slide 1 (first launch after keychain reset) | 16e | PASS | | 03-onboarding-1 |
| 2 | Login: empty submit (required messages), wrong network ("Can't reach Oakly"), success toast | Pro | PASS | SP-11 | 01, 87, 95 |
| 3 | Forgot password: email, "Verify Email Address" code boxes, wrong code message, Reset Password form | Pro | PASS (note) | SP-11 | 88-91 |
| 4 | Create account: form, empty submit (4 messages incl. terms), terms/privacy/cookies links | Pro | PASS (note) | SP-10 | 92, 93 |
| 5 | Home (existing patient): menu, bell badge, banner, quick services, monitoring tiles, appointment cards | Pro, 16e | PASS | | 02 |
| 6 | Home (new patient): "No reading yet", "You do not have any appointments" | 16e | PASS | | 04-home-empty |
| 7 | Notifications list, tap opens the booking and marks it read | Pro | PASS | | 03, 04 |
| 8 | Bookings: Upcoming / Completed / Canceled, week strip, cards | Pro, 16e | PASS | | 07-11 |
| 9 | Booking detail, ordinary (looking, completed, cancelled with refund line) | Pro | PASS | SP-09 | 10, 97 |
| 10 | Booking detail, care-package visit (recurring card, visit code, track, chat) | Pro | **FIXED** | SP-01, SP-02 | 04, 05, fix-01, fix-02 |
| 11 | Cancel on a recurring booking (list pill and detail button) | Pro | **FIXED** | SP-01 | 06, 07, fix-02 |
| 12 | Visit days list; reschedule one visit day (calendar, time chips, "already has a visit" message, price stays the same, confirm, result, back to list) | Pro | PASS (note) | SP-12 | 12-18 |
| 13 | Whole-booking reschedule sheet | Pro | **FIXED** | SP-06 | 98, fix-04 |
| 14 | Cancel an ordinary booking: terms (free, refund), confirm, "Booking Canceled Successfully", refund line | Pro | PASS | | 99, 100 |
| 15 | Booking step 1: all dropdowns, multi-selects, calendar, time chips, duration (only "Nurse visit" is bookable here) | Pro | PASS (note) | SP-12 | 27-34 |
| 16 | Booking step 2: state list, city, address, "Find this address" (geocoded, "Is this the place?", "Location saved"), "Use my current location" (permission text, denied state with "Open settings") | Pro | PASS | | 35-40 |
| 17 | Booking summary and fee, "Proceed to Payment" | Pro | PASS | | 41, 42 |
| 18 | Pay now, in-app browser, close unpaid ("Confirming your payment" 1 of 6 .. 6 of 6, "Payment Failed! Try Again", "Already paid? Check again"), pay, "Payment Successful. Booking Confirmed", View Booking | Pro | PASS | | 22-26 |
| 19 | Live tracking (assigned, "100 m away", stale-position warning, step list, Chat button) | Pro | PASS | | 19 |
| 20 | Chat: empty state, carer message arrives live, send, keyboard | Pro | PASS | | 20, 21 |
| 21 | Vitals (read-only note, six tiles, High/Normal flags, "No reading yet"), offline error with Try again | Pro, 16e | PASS | | 43, 96 |
| 22 | Vital detail (chart, Day/Week/Month, current value) and History | Pro | PASS (note) | SP-16, SP-21 | 44-46 |
| 23 | Vitals report download (share sheet, success screen) | Pro | **FIXED** | SP-05, SP-15 | 47 |
| 24 | FallGuard home: last result, help now, assessment, draft ("Continue my assessment" / "Start a new assessment"), my assessments, settings | Pro, 16e | PASS | | 48, 49, 61 |
| 25 | FallGuard "I need help now" Urgent screen, "Alert my carer" consent card, "We could not reach your carer..." | Pro | **FIXED** | SP-05 | 49-51, fix-03 |
| 26 | FallGuard intro (3 slides), date of birth, Part A questions with progress, back keeps the answer | Pro | PASS (note) | SP-14 | 52-57 |
| 27 | FallGuard red-flag check ("Since your fall"): Yes opens Urgent at once, state kept | Pro | PASS | | 58-60 |
| 28 | FallGuard draft survives a relaunch | Pro | PASS | | 61 |
| 29 | FallGuard history and a reopened result | Pro | PASS (note) | SP-07, SP-13 | 62, 63 |
| 30 | FallGuard consent S4 for a new patient (who answers, required and two optional toggles, Continue disabled until agreed) and FallGuard settings | 16e, Pro | PASS | | 05-07 (se), 64 |
| 31 | Care packages step 1 (who, everyday and nursing tasks) and step 2 (conditions chips) | Pro | PASS (note) | SP-18 | 65-67 |
| 32 | Packages: matched package, three tiers, term picker with savings, extras, totals | Pro | PASS (note) | SP-17 | 68, 69, 74 |
| 33 | Package checkout: price lines, specialist choice, start day, address, payment channel | Pro | **FIXED** | SP-03, SP-20 | 70-76 |
| 34 | My packages and My package (what you bought, payment, **Your care team: Fully staffed**, Funke and Chidi) | Pro | PASS | | 77, 78 |
| 35 | Profile Settings menu, Edit profile, Contact Us, Terms (oaklycare.com/terms in the in-app browser), Account and Data | Pro | **FIXED** (Contact copy) | SP-04, SP-19 | 79-83 |
| 36 | Delete Account dialog, Logout confirm | Pro | PASS (note) | SP-08 | 84, 85 |
| 37 | Offline: login ("Can't reach Oakly"), vitals ("We couldn't load your vitals" with Try again and the last readings kept) | Pro | PASS | | 95, 96 |

Counts: **37 table rows covering about 50 distinct screens, sheets or states** on the Pro, **9** on the 16e (login, onboarding, Home, empty Home, Bookings, vitals, FallGuard home, consent S4 top and bottom).

## Fixed here (branch `fix/patient-sim-pass-1`, small commits, Jest on the touched files)

| ID | Sev | What was wrong | Fix and proof |
|---|---|---|---|
| SP-01 | Medium | A care-package visit (a recurring booking) showed **Cancel** in the bookings list and "Cancel booking" in the detail; the server refuses (409) and the app showed "A recurring booking cannot be cancelled here. Please contact support." with a useless **Try again** (shot 06). | `canCancel` is false for a recurring booking; the detail's Recurring card now says "To change or cancel the whole booking, please contact support" and has a **Contact support** button. Commit 2735808. Jest: `domain` (series never cancellable), `visitDayReschedule` (no Cancel, Contact support present). Device: fix-01, fix-02, list without Cancel pill. |
| SP-02 | Medium | The same visit's detail said **Amount ₦0** while the reschedule sheet said "You paid ₦68,000" (the backend zeroes a package visit's own price). | A package visit shows **Included in your package** (`Booking.inPackage` from the server's `package` marker). Same commit. Jest: `visitDayReschedule`. Device: fix-01. |
| SP-03 | Medium | Package checkout: tapping **Pay** with an incomplete address changed nothing the person could see (the red messages are a screen or two above the pinned button), so Pay looked dead (shot 76). | A line next to Pay: "Some details are missing. Scroll up to the fields marked in red." Commit d847783. Jest: `packageCheckoutFlow`. |
| SP-04 | Low | Contact Us: "send us an email at ..." began with a small letter. | Capital S. Commit a30fa54. |
| SP-05 | Low | The Urgent screen (red) and the "Vital Report Downloaded" screen left a white band over the status bar and under the home indicator (shots 47, 49, 51). | Both colour the two strips like their page (red; page tint); the clock and battery turn white on the red. Commit b68e266. Device: fix-03. |
| SP-06 | Medium | The whole-booking reschedule sheet had its two buttons **cut off at the bottom and truncated** ("Keep current t...", "Confirm new t...", shot 98). | Buttons moved outside the scroll area (as on the visit-day sheet) and shortened to "Keep time" / "Confirm move" (the sibling sheet's words). Commit 7e40eda. Jest: `rescheduleScreen` (25, label updated). Device: fix-04. |

## Open (not fixed), ranked

| ID | Sev | Finding | Suggestion / who decides |
|---|---|---|---|
| SP-07 | **Medium (decision)** | **FallGuard v2.0 shows no score anywhere** (history card: "Low risk", date, "Questions 2.0.0"; result: tier word and sentence). The rule decided 2026-11-23 says FallGuard scores are shown. The v2 SOP says the client never computes or shows a score. | Owner / clinical lead: show the server's score if the result carries one, or drop the rule for v2. |
| SP-08 | **Medium (owner / legal)** | **Delete Account** says "Once you delete your account all your data will be deleted." The FallGuard consent promises 7 years' retention unless the person asks for deletion, and payment records have their own retention. The sentence may promise more than the backend does. | Legal to approve the wording; the backend deletion SOP should say exactly what stays. |
| SP-09 | **Medium (product)** | A **paid** booking whose caregiver search ended says "No caregiver found yet" (list, detail) with **no explanation and no next step** (no support button, no "we are still trying"). The patient has paid. | Add a sentence and a Contact support / Cancel-for-full-refund line; wording is the owner's. |
| SP-10 | Low | The sign-up terms line says "By tapping **Get Started**" but the button is **Create Account**. Code comment (`CreateAccount.tsx` `TERMS_ACTION`) says the owner decides. | One word; owner to say (legal line, so not changed here). |
| SP-11 | Low | Recover Password: the button says "Send Recovery **Link**" but the app sends a **code**. Login: the field says "Email Address" though a phone number also works (owner keeps phone off). | Copy; owner. |
| SP-12 | Low | Date wording differs: pickers and the booking summary say "December 10th 9:00 am"; lists and details say "10 Dec 2026, 9:00 AM". | Use one format. |
| SP-13 | Low | FallGuard result for a LOW tier: "Top actions" repeats the headline sentence word for word. | Server content (`content 2.0.0`); clinical lead. |
| SP-14 | Low | FallGuard date of birth shows "That is not a real date" as soon as the year is typed, while day and month are still empty. | Validate only when all three are filled. |
| SP-15 | Low | The vitals report file is named `oakly-vitals-<epoch>.csv`. | Use the date: `oakly-vitals-2026-12-02.csv`. |
| SP-16 | Low | Vital detail: the "History & Insights" heading has nothing under it when the server wrote no insight (no AI key here), so the page ends in empty white. | An empty line ("No notes yet") or hide the heading. |
| SP-17 | Low (data) | Package term picker: **9 months and 12 months both "Save ₦15,000"**. | Check the discount table in admin Prices. |
| SP-18 | Low | Condition chips use "URTIs". | Spell out. |
| SP-19 | Low | Support email is `info@theoakshealthcare.com`, the website is `oaklycare.com`. | Owner to confirm. |
| SP-20 | Low | In package checkout a red message vanishes when the person types, so the page jumps under the finger. | Reserve the space or scroll. |
| SP-21 | Low | Vital detail chart draws a flat line from the left edge to the first reading when there is one day of data. | Start the line at the first reading. |
| SP-22 | Info | Local `expo lint` on `main` reports 2 react-hooks errors in `src/hooks/useFallguard.ts` (lines 100 and 133: refs and `Date.now()` during render); CI `checks` on `main` is green, so it is a local plugin-version difference. Not touched here. | Check the pinned `eslint-plugin-react-hooks`. |
| SP-23 | Info | Forgot-password was walked to the wrong-code message ("That code isn't right or has expired. Request a new one.") only: the scratch reset code could not be matched, so the success toast and the sign-in with the new password were **not seen** this pass (they were seen in `LEDGER-device-patient-pass-1.md`). | Re-walk with a delivered code. |
| SP-24 | Info | `booking_for` is shown as stored: bookings made through the API with "myself" show "myself"; the app's own values ("Myself", "My Mother") are capitalised. A seed artefact, not an app bug. | none |

## Not verified (said plainly)

- **Real Paystack** (the fake only), **real push**, **Android**, **VoiceOver**, **a real phone**, **a Release build**, real GPS.
- A phone narrower than 390 pt (no 375 pt device was used).
- Sign-up through the code screen and "Account created" (walked in the first device pass; only the form and its errors were walked here); onboarding slides 2 to 4; the Forgot-password success path (SP-23).
- FallGuard Part B and C questions, the review screen and a **submit through the app** (Part A and the red-flag check were walked; a result with "Why this result" factors was not on screen; the seeded result has none).
- The package **payment return screen** (checkout blocked on the address in the walk; covered by Jest `packageCheckoutFlow` and the earlier package ledgers), a partly staffed package, a package unfilled state.
- Visit start and complete as the patient sees them live (done by API during the seed only), chat after its 24 h window, a notification **push** tap.
- "Contact us" mail hand-off, "Upload Image", editing and saving the profile (walked in the first pass).

## Files and tools

- Seed and fakes: `docs/captures/sim-pass-patient/tools/sp_driver.py` (run from a backend checkout on `develop`; needs a scratch env file, see its docstring); `shot.sh` (simulator screenshot by device).
- Changed: `src/domain/booking.ts`, `src/services/bookingMapper.ts`, `src/screens/booking/BookingDetails.tsx`, `src/screens/booking/RescheduleBooking.tsx`, `src/screens/packages/PackageCheckout.tsx`, `src/screens/profile/Contact.tsx`, `src/components/fall/UrgentView.tsx`, `src/screens/vitals/VitalReport.tsx`; tests `domain`, `visitDayReschedule`, `packageCheckoutFlow`, `rescheduleScreen`.
- Checks run locally: `tsc --noEmit` (patient; no shared types changed) and Jest on the touched files only (`domain`, `visitDayReschedule`, `rescheduleScreen`, `packageCheckoutFlow`, `fallguard`, `fallguardAlerts`, `vitals`, `bookingsList`, `profile`). CI runs the rest.

## Operate / roll back

Nothing to deploy beyond the normal app build. Each fix is its own commit and reverts alone. `Booking.inPackage` is a new required field filled by `toBooking`; no API change.

## Follow-ups

SP-07, SP-08 and SP-09 first (owner decisions), then the Low copy items (SP-10 to SP-12, SP-15, SP-18, SP-19) as one small copy PR once the owner has answered. A second pass should cover the renewal / cancel package screens and the FallGuard override label when those PRs merge, and a phone-sized (375 pt) and Android pass before the APK.
