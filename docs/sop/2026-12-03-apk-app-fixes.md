# SOP: app fixes before the first test APK (2026-12-03)

| | |
|---|---|
| **What shipped** | Every open app-side item from the second simulator pass ([patient and admin](2026-12-03-sim-pass-2-patient-admin.md), [caregiver](2026-12-03-sim-pass-2-caregiver.md)), fixed before the first Android test APKs are built. Owner, 2026-12-03: "go with your recs on the decisions, and complete the fixes on the app side before building the apk". Branch `fix/apps-pass-2-before-apk`, one PR to `main`. Apps only: no backend, no `packages/api-client`. |
| **Why** | Low and Info defects that a tester of the APK would trip over: error lines that push buttons, pages that open mid-scroll, Back that lands in the wrong place, stale screens, wording that does not match the flow. |
| **Verification** | Typecheck and lint for both apps. Jest for every touched file (not the full suite). Every item seen on an iOS simulator (iPhone 17 Pro and a 375 pt "apkfix-375" device), against a scratch API (`:8087`) and a scratch DB (`oakly_apkfix` in `backend-db-1`). Screenshots: `docs/captures/apk-app-fixes/`. **Android was not run** (the owner said not to launch the emulator), so AND-02 and AND-03 are proven by Jest and the iOS equivalent only. |

## What changed

| ID | App | Change | Evidence |
|---|---|---|---|
| SP2-03 | patient | Moving a visit that belongs to a package: the reschedule sheet says "Included in your package" / "Moving it costs nothing extra." and shows no amount (it said "You paid for this booking ₦0"). A plain booking still shows "Your price stays the same", and shows "You paid" only once the booking has loaded. `RescheduleVisitDay.tsx` | `12` |
| SP2-04 | patient | Package checkout: a failed Pay scrolls to the first field with an error (order: specialist visit, state, city, address, location). The field rows report their position. `AuthPage` passes `scrollRef` / `onFormLayout` through `Screen` / `KeyboardScrollView`. `PackageCheckout.tsx`, `ui/auth-page.tsx`, `ui/screen.tsx`, `ui/keyboard-scroll-view.tsx` | `43`, `44` (375 pt) |
| SP2-05 | patient | Wizard step 1: each of the two messages above Continue has its own line from the start (empty and hidden), and the "Who is the care for?" field keeps its error line (`reserveErrorSpace`). Continue no longer moves when both errors appear. **Found in the walk:** the first version reserved one line, but an empty Continue raises two messages plus the field error, so the button still dropped about 46 pt. Fixed in the same PR. `PackageStart.tsx` | `33`, `34` |
| SP2-06 | patient | Package page: when the order's status, payment, refund or cancellation changes (after a cancel, for example), the page scrolls back to the top, so the new state is in view. `PackageOrder.tsx` | `32` |
| SP2-07 | patient | After a renewal is paid, "View my package" opens the package with **My packages** under it, so Back goes to the list, not to the payment screen. `PackagePayment.tsx` | `30`, `31` |
| SP2-08 | patient | "Contact support" on a booking (series card and SP-09 card) opens Contact Us **over** the booking (`navigate`, was `replace`), so Back returns to the booking. On iOS, Contact now shows as a modal card over the booking sheet. `BookingDetails.tsx` | `10`, `11`, `13`, `14` |
| AND-02 | patient | The FallGuard home reads the saved draft again each time it comes back into view (`useRefetchFallguardDraftOnFocus`, skipping the first showing). Leaving a half-done questionnaire with Back now shows "Continue my assessment" without a relaunch. `useFallguard.ts`, `Fall.tsx` | `20`, `21` (iOS) |
| AND-03 | patient | Home at large text: the "Book a Service" banner has a minimum height (132 pt), not a fixed one, and its bottom-left art stays pinned to the bottom corner. The Quick Service row wraps, so "My Packages" is never cut off. **Found in the walk:** at accessibility-large on 375 pt the grown subtitle ran under the bottom-left art. The banner's vertical padding now equals the art's reach (30 pt), which is where the copy already sits at the default size, so the default look is unchanged (compare `40` with `42`). `Home.tsx`, `home/book-banner-art.tsx` | `40` to `42` (iOS) |
| L-1 | caregiver | Setup step 1 opens with what the server already holds (date of birth, gender, state, address, emergency phone; `step1FromProfile`). Fields the carer has typed win over the saved values. Saving also refreshes the profile query. `CaregiverSetupStep1.tsx` | `52` |
| L-3 | caregiver | Home series card: "Day 2 of 6" is joined with non-breaking spaces (`unbreakable` in `seriesModel.ts`), so on 375 pt it wraps as a whole after "In progress •", never leaving the last number alone. `HomeBlocks.tsx` | `58` (375 pt) |
| L-4 | caregiver | Contact Us uses the shared header ("< Back", title on the left). `Contact.tsx` | `54` |
| L-6 | caregiver | Password recovery wording: button "Send code" (was "Send Recovery Link"), code screen "Enter the code" (was "Verify Email Address"), Reset Password confirm placeholder "Confirm new password" (was "Enter New Password"). `RecoverPassword.tsx`, `RecoverCode.tsx`, `ResetPassword.tsx` | `50`, `51`; the reset screen is Jest only (below) |
| L-8 | caregiver | The FAQs row is hidden until there is a carer FAQ page (`CARER_FAQ_URL = null` in `config/contact.ts`). The family FAQ is no longer shown to carers. `Profile.tsx` | `53` |
| I-1 | caregiver | The wallet and bank screens read their data again when they come back into view (`useRefetchOnFocus`) and when the app returns to the foreground (`refetchOnWindowFocus: "always"` on `useWallet` / `useBankAccount`, with the existing AppState wiring). A Finance decision on the payout account now shows without leaving the screen. **Found in the walk:** with the pull spinner tied to `isRefetching`, every return flashed the spinner and pushed the page down. It now shows only for the carer's own pull (as on Home, DP1-07). `useRefetchOnFocus.ts`, `queries.ts`, `Wallet.tsx`, `BankDetails.tsx`, `ScreenShell.tsx` (testID) | `55` to `57` |

## Decisions taken (lead's recommendations, approved by the owner as a batch)

| Item | Choice | Rejected |
|---|---|---|
| SP2-03 | Say "Included in your package" and show no amount. | Showing "₦0" or the package price per visit (both mislead). |
| L-3 | Non-breaking spaces inside "Day N of M". | Putting the status on its own line (changes the card for every visit). |
| L-6 | "Send code" / "Enter the code" / "Confirm new password" (the flow sends a code, not a link). | Keeping Figma's wording. |
| L-8 | Hide FAQs until a carer FAQ page exists. | Linking the family FAQ. |
| I-1 | Refetch on focus and on foreground. | Push-only refresh (a simulator cannot show push, and a phone may have push off). |

## What's involved

- Patient: `src/screens/booking/{RescheduleVisitDay,BookingDetails}.tsx`, `src/screens/packages/{PackageCheckout,PackageStart,PackageOrder,PackagePayment}.tsx`, `src/screens/fall/Fall.tsx`, `src/hooks/useFallguard.ts`, `src/screens/home/Home.tsx`, `src/components/home/book-banner-art.tsx`, `src/components/ui/{auth-page,screen,keyboard-scroll-view}.tsx`.
- Caregiver: `src/screens/setup/CaregiverSetupStep1.tsx`, `src/visit/seriesModel.ts`, `src/components/home/HomeBlocks.tsx`, `src/screens/account/{Contact,Profile,Wallet,BankDetails}.tsx`, `src/components/account/ScreenShell.tsx`, `src/screens/auth/{RecoverPassword,RecoverCode,ResetPassword}.tsx`, `src/config/contact.ts` (`FAQ_URL` became `CARER_FAQ_URL`), `src/hooks/{queries,useRefetchOnFocus}.ts`.
- No API, schema, migration or config change. No new dependency.

## Verification

**Checks run locally:** `tsc --noEmit` and `eslint src` for both apps (clean; the caregiver keeps the 34 warnings that `main` already has). Jest for the touched files only:
- Patient: `visitDayReschedule`, `packageCheckoutFlow`, `packagesFlow`, `packageRenewCancel`, `fallguard`, `homeLargeText`.
- Caregiver: `setupStep1Prefill`, `recurringVisits`, `homeDayLabel`, `staticScreens`, `profileLinks`, `account`, `resetPassword`, `wallet`, `bankDetails`.

**Negative checks:** with the fix reverted, the AND-02, SP2-07, SP2-08 and SP2-03 tests fail, and the new wallet spinner test fails on the old wiring. React Query hands state over on a `setTimeout(0)`, so the test waits a tick before reading the spinner. Without that wait it passed on both versions.

**Simulator (iOS), against the scratch API:**

| Item | Device | Seen | Shots |
|---|---|---|---|
| SP2-03, SP2-08 | iPhone 17 Pro | yes | 10 to 14 |
| AND-02 | iPhone 17 Pro | yes, iOS only | 20, 21 |
| SP2-07 | iPhone 17 Pro | yes: renewal paid on the local fake checkout, "View my package", Back to My packages | 30, 31 |
| SP2-06 | iPhone 17 Pro | yes: package page scrolled to the bottom, cancelled, page back at the top | 32 |
| SP2-05 | iPhone 17 Pro | yes: Continue at the same place before and after (both errors) | 33, 34 |
| AND-03 | 375 pt | yes on iOS at accessibility-large; Android 1.5x **not run** | 40 to 42 |
| SP2-04 | 375 pt | yes: Nurses Gold, page at the bottom, Pay with nothing chosen, page at "Choose your specialist visit" | 43, 44 |
| L-6 | 375 pt | "Send code", "Enter the code" yes; "Confirm new password" **Jest only** (the reset code is stored hashed, so the reset screen could not be reached) | 50, 51 |
| L-1 | 375 pt | yes: step 1 saved through the real API, app relaunched, step 2 → Back, all five fields filled | 52 |
| L-8, L-4 | 375 pt | yes | 53, 54 |
| I-1 | 375 pt | yes: wallet and bank screens refreshed on foreground, wallet on focus with no spinner | 55 to 57 |
| L-3 | 375 pt | yes: "In progress •" then "Day 1 of 21" kept whole on the next line | 58 |

**Simulated in the scratch DB (labelled; no API exists for these, or they stand in for Finance):** the payout account for I-1 (inserted, then `name_review_status` set to pending, rejected and approved), and the L-3 visit set to `IN_PROGRESS`. The renewal for SP2-07 and the package states for SP2-06 come from `docs/captures/sim-pass-2-patient-admin/tools/sp2_extra.py`. Paystack is the local fake.

## Operate / roll back

App-only. Revert the PR to roll back. It ships in the next app build (the test APK). No server or config step.

## Follow-ups

- **Android:** AND-02 and AND-03 still need a look on Android (emulator or the test APK) at 1.5x text.
- **Patient app wording parity with L-6:** the patient recovery flow still says "Verify Email Address" on the code screen and "Enter New Password" in both reset fields (`apps/patient/src/screens/auth/{RecoverCode,ResetPassword}.tsx`). L-6 was raised for the caregiver app only.
- **Carer FAQ page:** set `CARER_FAQ_URL` when the site has one, and the row comes back.
- Other caregiver screens still tie their pull spinner to `isRefetching` (vitals, care plans, client profile). That is harmless while they do no background refetch, but it should change if they gain one.
- Not mine and still open from the passes: L-2, L-5, L-7, I-5, SP2-09 to SP2-13, all ADM2 items.
