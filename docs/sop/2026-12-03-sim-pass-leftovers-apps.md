# SOP: simulator-pass leftovers, apps half (2026-12-03)

| | |
|---|---|
| **What shipped** | Every open Low/Info item from the 2026-12-02 simulator passes ([patient](2026-12-02-sim-pass-patient.md), [caregiver](2026-12-02-sim-pass-caregiver.md)) that the apps can fix alone, approved by the owner as one batch on 2026-12-03. Branch `fix/apps-sim-pass-leftovers`, one PR to `main` (PR #109). Apps only: no backend, no `packages/api-client`. |
| **Why** | Small wording, layout and consistency defects the passes found, plus one hidden CI gap (lint never ran). The lead's defaults for each wording choice are listed below as **owner can change**. |
| **Verification** | Typecheck and lint for both apps, Jest for every touched file (not the full suite), and each app change seen on an iPhone 13 mini (375 pt) simulator against a scratch API and DB. Screenshots: `docs/captures/apps-leftovers/` (`c*` caregiver, `p*` patient). |

## What changed

| ID | App | Change | Evidence |
|---|---|---|---|
| SP-20 | patient | Package checkout: a field whose error clears keeps the error's line (`reserveErrorSpace` on `Input` and `Select`), and the "Some details are missing" footer line stays (hidden) once shown, so the page no longer jumps. `PackageCheckout.tsx`, `ui/input.tsx`, `ui/select.tsx`. | `p04`, `p05` |
| SP-21 | patient | Vital chart: nothing is drawn before the first reading (`lineSamples` in `AreaChart.tsx`), so one day of data is not a flat history from the left edge. | `p01`, `p02` |
| SP-22 | both | **Root cause:** `pnpm --if-present` leaks into the environment of nested `pnpm eslint`, which turned `expo lint` into a silent no-op, so CI "lint" passed without linting. Both apps now run `eslint src` directly. That exposed two `react-hooks` errors in `useFallguard.ts` (a ref written during render and never read; `Date.now()` in render), both fixed properly. Patient: 0 problems. Caregiver: 0 errors, 34 warnings (same as `main`). | CI log, lint output |
| SP-23 | patient | Forgot password walked end to end with a delivered code: code accepted, new password set (`reset-password` 200), login with the new password 200. The success toast faded before the screenshot, so it is **not captured**. | `p06`, `p07`, API log |
| Vital report | patient | After the share sheet the page says "Vital Report Ready" / "Your report opened in the share menu. If you closed it without saving, tap Download Report again." (iOS does not report a cancelled share sheet), like CG-X. The caregiver page, shown before sharing, says "Vital Report Ready" / "Tap Share Report to save it or send it." | `p03` |
| CG-A | caregiver | Onboarding slides 2 to 4 speak to carers ("Find Visits Near You", "Get Paid for Your Care", "Build Your Profile"). Art is still Figma's family-facing art (**needs a designer**). | `c01` to `c04` |
| CG-B | caregiver | Sign-up terms line: "By tapping Create Account", "Terms of Service". (The consent screen is CG-H, not mine.) | `c05`, `c06` |
| CG-C | caregiver | Account created screen: "Your account is ready", "Next, set up your profile so you can start getting visit requests.", button "Continue". | `c08` |
| CG-G | caregiver | Setup step 2 has Back to step 1 after an app reload (`navigation.reset`, since v7 `navigate` no longer pops). | `c09`, `c10` |
| CG-AA | caregiver | Chats list shows the service and visit date under the client's name ("Nurse visit • 3 Dec 2026"). | `c11` |
| CG-AC | caregiver | Care plans, empty Active list: "Plans for clients you are visiting now appear here." | unit test only (see below) |
| CG-AD | caregiver | A declined offer reads "You declined" in Notifications and on the offer page ("You declined this job, so it can't be accepted any more."). **Found in the walk:** `useBookingAction` did not refetch Notifications, so the row stayed "Open" after a decline; it now does. | `c17`, `c19` to `c21` |
| CG-AE | caregiver | Bank form label "Account number". | `c12` |
| CG-AF | caregiver | Every vital entry's button is "Save Reading" (was "Update Sleep Duration" etc.). | `c22` |
| CG-AG | both | Password messages: "Enter your new password again" (was "Please confirm your new password") in change and reset, caregiver and patient. | `c13` |
| CG-AH | caregiver | Wallet: "{amount} of earnings on hold for review" (not in the balance) and the account-hold banner ("Your available balance of {amount} stays in your wallet until then.") read as two different sums. | walked, not in `c*` |
| CG-K | caregiver | About Us and FAQs open `oaklycare.com` in the in-app browser; Terms opens from sign-up (`c06`). All five pages (terms, privacy, cookies, about, faq) return 200. DNS works. Privacy and Cookies were checked by HTTP only, not opened in the app. | `c06`, `c14`, `c15` |
| CG-O | caregiver | A series offer says "Accepting commits you to all 6 visit days." (single day: "...to this visit day."); single offers show nothing. | `c18` |
| CG-S | caregiver | A follow-up note prefills the parent's title and the title is optional ("Title (optional)"). | `c23` |
| CG-T | caregiver | The clock-out timer reads the start from the server after a reload when the booking carries it. **Backend gap (corrected by [sim pass 2](2026-12-03-sim-pass-2-caregiver.md), M-2):** the live API returns no `actual_start_time` at all, neither in a series day's `visit_day` nor on an ordinary booking, so after a reload the timer and the short-visit warning are missing in both cases and the app falls back to the remembered start. Seen: clock-out on a visit started outside the app completes and shows the review screen. | `c24`, `c25` |

## Owner can change (the lead's defaults)

CG-A slide copy; CG-B and CG-C wording; CG-AA format ("Nurse visit • 3 Dec 2026"); CG-AD labels; CG-AF "Save Reading"; CG-AG "Enter your new password again"; CG-AH wallet wording; the vital report "Ready" wording on both apps.

## Not verified in the simulator, and why

| Item | State |
|---|---|
| CG-D (number pad) | The simulator uses the Mac keyboard, so no on-screen number pad appears. **Needs a real phone.** |
| CG-R | Not re-checked (placeholder glitch needs the specific state). |
| CG-AC | Grace has an active plan, so the empty Active list never showed; Jest covers it. The Completed tab's empty state was seen (`c16`). |
| CG-T, series day and ordinary booking | Needs backend: `actual_start_time` in `BookingResponse` and in `visit_day` (sim pass 2, M-2). |
| CG-K Privacy and Cookies | HTTP 200 only. |
| SP-23 toast | API calls proven, toast not captured. |
| 17 Pro | Device access was never granted, so everything ran on the 375 pt mini. |

## Operate and roll back

App-only change; ships with the next EAS build. Revert the PR to roll back. The lint change makes CI lint real: a new lint error now fails CI (as it should).

## Follow-ups

- Backend: add `actual_start_time` to the ordinary `BookingResponse` (CG-T).
- Designer: carer-facing onboarding art for slides 2 to 4 (CG-A).
- A real phone for CG-D.
- Caregiver lint warnings (34) are untouched.
