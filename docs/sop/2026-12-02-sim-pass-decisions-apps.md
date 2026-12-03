# SOP: simulator-pass decisions, apps half (2026-12-02)

| | |
|---|---|
| **What shipped** | The app and console changes the owner approved on 2026-12-02 ("agreed to all your recs") from the three verification passes ([patient](2026-12-02-sim-pass-patient.md), [caregiver](2026-12-02-sim-pass-caregiver.md), [admin](2026-12-02-verification-pass-admin.md)). Branch `fix/sim-pass-decisions-apps`, one PR to `main`. Backend half: Theoakshealthcare/backend#118 (`fix/sim-pass-decisions-backend`), whose FE guide `docs/fe-integration-guide-sim-pass-decisions.md` has the live-captured bodies. |
| **Why** | Each item was an owner decision or needed a backend field before the screen could be right. |

## What changed

| ID | App | Change | Files |
|---|---|---|---|
| SP-07 | caregiver | The clinician review shows "FallGuard score: N" when the server sends `score` (null shows nothing). The patient app already shows no score: **FallGuard v2 shows the level and sentence only to the patient** (owner 2026-12-02; supersedes the 2026-11-23 "scores are shown" rule for v2). No admin FallGuard result page exists yet. | `src/fallguard/reviewModel.ts`, `src/screens/booking/FallGuardReview.tsx` |
| SP-08 | patient | Delete Account says: "Your profile and personal details are removed. Records we must keep by law, such as payments and FallGuard assessments, are kept for their legal period and then deleted." **Interim wording, pending legal approval.** What stays is listed in the backend deletion SOP (`docs/sop/2026-10-07-account-deletion.md`, "What stays after a deletion"); no purge job exists yet for the kept records. | `src/screens/profile/AccountData.tsx` (`DELETE_ACCOUNT_TEXT`) |
| SP-09 | patient | A paid booking whose search ended (`dispatch_state` unmatched) shows a card: "We couldn't find a caregiver for this time. Your money is safe." with **Contact support** and **Cancel for a full refund** (the plain Cancel booking button and the reschedule support card are hidden then, so there is one of each). The backend refunds every naira of that cancel (backend#118 test; Finance approves it). | `src/domain/booking.ts` (`noCaregiverFound`), `src/screens/booking/BookingDetails.tsx` |
| SP-10 | patient | Sign-up terms line: "By tapping Create Account" (the button's name). | `src/screens/auth/CreateAccount.tsx` |
| SP-11 | patient | "Send Recovery Code" (the app sends a code). Phone login stays off. | `src/screens/auth/RecoverPassword.tsx` |
| SP-12 | patient | The date picker and booking summary use the app's one format, "10 Dec 2026, 9:00 AM" (was "December 10th 9:00 am"). | `src/domain/slots.ts` (`formatSlot`) |
| SP-14 | patient | FallGuard date of birth is judged only when day, month and year are all filled. | `src/components/fall/DobView.tsx` (`dobProblem`) |
| SP-15 | patient | Vitals report file: `oakly-vitals-YYYY-MM-DD.csv` (the phone's date). | `src/services/vitalsReport.ts` |
| SP-16 | patient | Vital detail: "No notes yet" under History & Insights when the server wrote none. | `src/screens/vitals/VitalDetail.tsx` |
| SP-18 | patient | "Upper respiratory tract infections": a server label (backend migration `0053`), nothing in the app. | n/a |
| CG-J | caregiver | Setup step 2: Save is blocked until each chosen role that needs a licence has one (uploaded on this screen, or already on the server and not refused), with "Upload your {licence} to apply as {Role}." under the block. The under-review screen has an **Upload {licence}** button for a required licence that is missing or refused, for accounts already stuck. | `src/components/setup/RoleLicenceBlock.tsx` (`rolesMissingLicence`), `src/screens/setup/CaregiverSetupStep2.tsx`, `src/components/setup/DocumentsChecklist.tsx` |
| CG-Q | caregiver | With voice notes **off** (code default and the eas `production` profile) the page is titled **"Visit notes"** ("Write your notes for this visit.") and has **no mic**. The `preview` profile's `EXPO_PUBLIC_VOICE_NOTES=live` is unchanged (owner). | `src/screens/chat/AINoteTaker.tsx` |
| Voice notes in production | caregiver | Owner decision 2026-12-02: the store release ships with **live voice notes**. `apps/caregiver/eas.json` `production` now has `"env": {"EXPO_PUBLIC_VOICE_NOTES": "live"}` (`preview` already had it; the backend's `deploy/env.example` has `VOICE_NOTES_ENABLED=true`). The CG-Q fix still applies to dev builds and any build without the flag. `EXPO_PUBLIC_API_URL` is deliberately not added to `production` (the lead is raising it with the owner). | `apps/caregiver/eas.json` |
| CG-X | caregiver | Download Payslip fetches the server's PDF (`?format=pdf`), saves `payslip_YYYY-MM.pdf` and opens the share sheet. The page after says "{Month} Payslip Ready" and "Your payslip PDF opened in the share menu. If you closed it without saving, tap Download Payslip again." (iOS does not report a cancelled share sheet, so it never claims a download). | `src/services/wallet.service.ts` (`getPayslipPdf`), `src/wallet/payslip.ts`, `src/screens/account/PayslipDownloaded.tsx`, `EarningPayment.tsx` |
| ADM-12 | admin | "Offered to {name} by {admin}, {time}. Waiting for their answer." in place of "Dispatch found nobody…" on Package staffing and the order's slots, and under the reason on the Unmatched queue. | `src/components/pending-offer.tsx`, `packages/staffing/staffing-queue.tsx`, `packages/orders/order-detail.tsx`, `queues/unmatched/unmatched-queue.tsx` |
| ADM-11 | admin | No console change: the nav follows the analyst's new permissions (`bookings.read`, `people.read`). `payments.read` / `caregivers.read` are held back (PII, see the backend SOP). | n/a |
| (regen) | admin | Regenerating the client brought in backend slice 8 (#116): a refund can be for a package order and has `booking: null`. Refund detail shows "Care package order" with the order link then; take-back is off for it. | `queues/refunds/refund-detail.tsx`, `components/refund-actions.tsx`, `test/refund-fixtures.ts` |

Left open on purpose: SP-13 (FallGuard clinical content), SP-19 (support e-mail), CG-H (consent wording). SP-17 is **not a bug**
(the owner's PDF prices 9 and 12 months with the same ₦15,000 saving): closed.

## Verification

| Check | Result |
|---|---|
| Fast checks | Root `pnpm typecheck` and `pnpm lint` (as CI), `api:generate` matches the committed spec. Patient `expo lint` keeps its 2 pre-existing `useFallguard.ts` errors (SP-22, untouched). |
| Tests run (touched files only) | Patient Jest: `domain`, `visitDayReschedule`, `bookingFlows`, `fallguardDomain`, `profileParity`, `authFlows`, `legalLinks`, `vitals`, `fallguard`. Caregiver Jest: `aiNoteTaker`, `notesWindows`, `voiceNoteFlow`, `chatParity`, `specialistRoles`, `setupStep2Roles`, `payslip`, `earningPayment`, `walletModel`, `fallguardReview`. Admin Vitest: unmatched, refunds, packages, components. CI runs the rest. |
| Simulator and browser | **Every app change was seen working** against my own API (backend#118 branch, uvicorn :8051, scratch database `oakly_simdec` in the central Postgres, seeded by the caregiver sim-pass driver with its local fake Paystack and Expo). iPhone 17 Pro, iOS 26.2, Debug builds of this branch (Metro :8091 patient, :8092 caregiver). Shots in `docs/captures/sim-pass-decisions/`. Patient (Ada): SP-11 `p01`, SP-10 `p02`, SP-09 card + free cancel with ₦11,000 refund `p07-p09`, SP-12 "7 Dec 2026, 9:00 AM" `p12`, SP-16 "No notes yet" `p14`, SP-15 `oakly-vitals-2026-12-02` in the share sheet `p15`, SP-08 dialog `p18`, SP-14 year alone shows nothing and 31/2/1950 shows the message `p21-p22`, FallGuard home shows "Low risk" and no score. Caregiver (Grace, trained nurse): SP-07 "FallGuard score: 2" `c01`, CG-Q "Visit notes" with the form and no mic `c02`, CG-X share sheet "payslip_2026-12, PDF Document, 20 KB" (the API logged `format=pdf` 200) and "December Payslip Ready" `c03`, `c05`; (pending@, under review) CG-J status-screen Upload button, Files picker, real upload 200 `c07-c09`, step 2 Save refused with "Upload your Medical practising licence to apply as Doctor." while the nurse licence already on the server counts `c10-c11`. Admin (headless Chromium 1440 px, a local Playwright script typed the scratch admins' credentials): ADM-12 note on staffing, the order's slots and unmatched `a01-a03`; ADM-11 analyst nav = Overview, Bookings, Package orders, staffing, catalogue, pay weights, Prices, Booking policy; Payouts says "You don't have access to this page" `a04-a05`. Three SQL steps on the scratch database, all to stage data, never to fake a result: `dispatch_state = unmatched` (stands in for the 30-minute dispatch window), and for the CG-J account its roles, its legacy licence's role and setup step. Not seen: VoiceOver, Android, a real phone, a 375 pt phone, real Paystack or push; Preview did not open the shared PDF (iOS opened Preview's home), so the PDF's look was checked from the server's file. |

## Operate / roll back

Nothing to deploy beyond the normal builds; the caregiver payslip needs backend#118 on the server it talks to (an older server
answers 422 to `format=pdf`, which the app shows as "Couldn't get your payslip"). Revert the PR to roll back.

## Follow-ups

- Owner: analyst `payments.read` / `caregivers.read` after PII masking; legal sign-off of the deletion wording and a purge job.
- Patient "Vital Report Downloaded Successfully" has the same cancelled-share-sheet problem CG-X fixed for the payslip (not in the approved list).
- The patient app's other compact times ("Updated at 10:45am" on a vitals tile, chart axis "9am") keep their short Figma form.
