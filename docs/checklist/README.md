# Checklist

The single master checklist for all of Oakly (backend, caregiver app, admin console, WhatsApp
channel) lives in the backend repo: `docs/checklist/MASTER_CHECKLIST.md`. Update it there.

## App fixes before the first test APK (2026-12-03, branch `fix/apps-pass-2-before-apk`, [SOP](../sop/2026-12-03-apk-app-fixes.md))
- [x] Patient: SP2-03 (package visit "Included in your package"), SP2-04 (failed Pay scrolls to the first error), SP2-05 (step 1 error lines reserved), SP2-06 (package page back to the top after a cancel), SP2-07 (Back from a paid renewal goes to My packages), SP2-08 (Contact support keeps the booking)
- [x] Patient: AND-02 (FallGuard draft read again on focus), AND-03 (Home banner and quick row grow with large text; copy kept clear of the art)
- [x] Caregiver: L-1 (setup step 1 prefilled), L-3 ("Day N of M" kept together), L-4 (Contact header), L-6 (recovery wording), L-8 (FAQs hidden), I-1 (wallet and bank refetch on focus and foreground, spinner only on a pull)
- [x] Seen on iOS (iPhone 17 Pro and 375 pt) against a scratch API; screenshots `docs/captures/apk-app-fixes/`; Jest for every touched file
- [ ] **Android not run** (owner: no emulator): AND-02 and AND-03 are Jest plus iOS only; check them on the test APK at 1.5x text
- [ ] "Confirm new password" seen in Jest only (the reset code is stored hashed); patient recovery wording parity with L-6 (follow-up)

## Second verification pass: patient app and admin console (2026-12-03, branch `fix/sim-pass-2-patient-admin`, [SOP](../sop/2026-12-03-sim-pass-2-patient-admin.md))
- [x] Patient on the iPhone 17 Pro and a 375 pt iPhone 13 mini: sign-up, forgot password success, package renew / cancel / unfilled place, checkout, SP-09 card, chat, FallGuard full run, vitals, reschedule one visit; screenshots `docs/captures/sim-pass-2-patient-admin/`
- [x] Patient on an Android emulator (debug build): login, booking to Payment Details, package wizard and checkout, FallGuard, hardware Back, 1.5x text
- [x] Admin console: 33 routes at 1440 / 820 / 375 as Super Admin, six more roles at 1440, read-only mode, pay-weights save, refund raise and finance limit flows; no money or permission defect
- [x] Fixed: FallGuard review detour (Jest only), checkout footer line, staffing filter overflow at 375 px, Android hardware Back in FallGuard (re-shown)
- [x] Owner decisions 2026-12-03: who may read the catalogue and pay weights (ADM2-03: Super Admin, Operations, Finance via `pricing.read`; console PR on `fix/console-role-scope-and-server-text` + backend#124, [SOP](../sop/2026-12-03-console-role-scope.md)), Finance price requests (ADM2-04: no change); reschedule sheet "You paid" line for a package visit (SP2-03: done, see "App fixes before the first test APK")
- [ ] Owner decisions still open: delete-account wording (legal)
- [ ] Open Low items: ~~SP2-04 to SP2-08, AND-02, AND-03~~ (fixed, see "App fixes before the first test APK"), ADM2-02, 07, 08, 10; re-walk SP2-01 on a simulator; Android on a physical phone (real GPS, notification prompt)

## Simulator-pass leftovers, apps half (2026-12-03, branch `fix/apps-sim-pass-leftovers`, [SOP](../sop/2026-12-03-sim-pass-leftovers-apps.md))
- [x] Patient: SP-20 checkout keeps a cleared error's line, SP-21 vital chart starts at the first reading, SP-23 forgot-password walk, vital report "Ready" wording
- [x] Both: SP-22 lint really runs in CI (root cause: `--if-present` leaks into nested `pnpm eslint`) and the two `react-hooks` errors it hid
- [x] Caregiver: CG-A, B, C, G, O, S, AA, AC, AD (plus the Notifications refetch it exposed), AE, AF, AG, AH, K (About, FAQ, Terms in the app)
- [x] 375 pt simulator walk (iPhone 13 mini) against a scratch API; screenshots `docs/captures/apps-leftovers/`
- [ ] Backend: `actual_start_time` on the ordinary booking response (CG-T); designer: carer onboarding art (CG-A); real phone for CG-D; CG-R and the empty Active care-plan hint not seen live

## Care package place nobody fills, screens (2026-12-02, branch `feature/package-unfilled-place-screens`, [SOP](../sop/2026-12-02-package-unfilled-place-screens.md); needs backend #117)
- [x] Patient: "Your carer places" card (the moved end date and why, each empty place, the option date, cancelled place under review, the last place), Ends row with the added days
- [x] Patient: cancel a place / the whole package: confirm screen with the server's refund, dialog, refusal sentence, back to "Oakly is reviewing"; the whole cancel shows the Cancellation section
- [x] Admin: Overdue filter and badges on the staffing queue; extension and slot fields on the order page; "Places nobody has taken" with the audited place / whole-package cancel (`bookings.cancel`, hidden otherwise)
- [x] Simulator walk on the iPhone 17 Pro and the iPhone 13 mini (375 pt), console at 1440 and 820 px, against a local API; screenshots `docs/captures/package-unfilled-place/`; seven fixes from the walk
- [ ] Patient: the status of a place refund after "Oakly is reviewing" (needs a backend field)

## Care package renewal and cancel screens (2026-12-02, branch `feature/package-renew-cancel-screens`, [SOP](../sop/2026-12-02-package-renew-cancel-screens.md); needs backend #115 and #116)
- [x] Patient: renewal card on My package (pay the renewal with its price change and last day to pay; renewed; renew again after an unpaid renewal ran out; not renewable), the renewal order's own "Renewal" section
- [x] Patient: cancel screen with the server's preview and the suggested refund's working, confirm dialog, blocked and refused states (`renewal_paid` opens the renewal), Cancellation section with the refund status; package notices and pushes open the package
- [x] Admin: package refunds in the existing refund list and detail (Order section, approve unchanged, no take-back); read-only Cancellation on the package order page
- [x] api-client regenerated from backend `develop`; Jest and Vitest on the backend's live captures
- [x] Simulator walk on the iPhone 17 Pro (notices, renew again, time to renew, renewed, cancel before start, refund on its way) and the admin refund queue, detail, approve and order page in a browser at 1440 and 820 px; screenshots `docs/captures/package-renew-cancel/`; four fixes from the walk
- [x] 375 pt phone check (iPhone 13 mini): list, cancelled with refund on its way, renewed, blocked cancel, renewal order, unpaid cancel preview, time to renew; screenshots `30`-`37`; one fix (duplicate "nothing is charged")
- [ ] Renew with another tier or term; admin cancel for a patient; manual refund request after expiry

## Patient app: FallGuard "Download PDF" and "Share" (2026-12-02, branch `feature/fallguard-pdf-share`, [SOP](../sop/2026-12-02-fallguard-pdf-share.md))
- [x] Download PDF (folder picker, then the server's PDF written there, "Saved <file> to <folder>") and Share (share sheet, temporary file deleted after, no success claim) on a new and a reopened result; file name `oakly-fallguard-<Lagos date>.pdf`; busy and error states; no buttons on an earlier check
- [x] Jest (9 new tests) and a live capture of the endpoint (`docs/captures/fallguard-pdf/pdf-endpoint-live.json`)
- [x] Simulator walk on the iPhone 17 Pro against a local API (save to On My iPhone, second save `-2`, picker closed, share sheet, offline error), screenshots `docs/captures/fallguard-pdf/01`-`09`; folder label fixed
- [x] 375 pt phone check (iPhone 13 mini) after the merge: buttons, saved line, share sheet; screenshots `10`-`12`
- [ ] Not seen: Android; PDF on the under-60 referral (decision); Set reminders (no endpoint)

## Admin console: verification pass (2026-12-02, branch `fix/admin-verification-pass-1`, [SOP](../sop/2026-12-02-verification-pass-admin.md))
- [x] Every built page and its dialogs walked in Chromium at 1440 and 820 px as Super Admin, Finance, Operations and Read-only Analyst against a local API (180+ shots in `docs/captures/sim-pass-admin/`)
- [x] Fixed: recurring booking visit days on the booking page (ADM-07), tables widening the page at tablet width (ADM-10), and 8 Low text/label defects (ADM-01 to ADM-06, ADM-08, ADM-09)
- [x] **Decision:** Read-only Analyst can open nothing (ADM-11): owner 2026-12-02 "give it reads"; `bookings.read` + `people.read` granted (backend#118), `payments.read` / `caregivers.read` wait for PII masking on those endpoints
- [x] **Backend field:** show a pending manual offer on staffing / unmatched rows (ADM-12): backend#118 + console, see "Sim-pass decisions" below
- [x] Low/Info list ADM-13 to ADM-30: fixed in the leftovers PR (branch `fix/admin-console-sim-pass-leftovers`, needs backend#119; [SOP](../sop/2026-12-03-admin-sim-pass-leftovers.md)); ADM-25 no change (read-only rules intended)
- [ ] **Not verified:** real Paystack and the send jobs, e-mail delivery, Safari/Firefox, screen reader, 375 px, the Verification / Support / Clinical Reviewer roles page by page

## Admin console: care package screens (Packages group, 2026-12-01, branch `feature/admin-packages-screens`, [SOP](../sop/2026-12-01-admin-packages-screens.md); needs backend `#111`)
- [x] Package orders list (filters, masked patient, money-to-give-back flag) and order detail (price sold at, payment, pay terms, slots by month with unfilled first, refund warnings)
- [x] Package staffing queue with manual assign through the existing booking assign action (offer, never forced)
- [x] Package catalogue editing (plans, add-ons, discount ladder, tasks, conditions) and provider pay weights with a live per-plan preview; every edit has an old-and-new table and a required reason; stale versions close the dialog with a warning
- [x] Walked in a real browser at desktop and tablet widths, every state (81 screenshots in `docs/captures/admin-packages/`); Vitest on the backend's real captures, proxy test, typecheck of admin, patient, caregiver and api-client, lint clean
- [ ] Two states (money to give back, unpaid) were database edits on the scratch backend, the caregiver's accept after an assign was not walked, no phone, Safari or screen-reader pass (see the SOP)
- [ ] Visits queue and order cancel/refund screens (backend slices 5 and 8 first)

## Patient app: "Your care team" on My package (2026-12-01, branch `feature/patient-care-team`, [SOP](../sop/2026-12-01-patient-care-team.md))
- [x] Per carer/nurse position of the current month: the caregiver's first name and role, or "Finding your carer...", "Arranging your carer" (an Oakly person is sorting it out), "Replacing your carer..."; chip "Partly staffed" / "Fully staffed"; "Month 1 of 6" on a multi-month term; specialist visits shown nowhere
- [x] Refreshes itself every 45 s while a position is open; paid sentence updated ("Your care team is shown below")
- [x] Jest on the backend's real captures (`ps-*`); walked on the iPhone 17 Pro simulator (screenshots `docs/captures/package-team/`), two live transitions watched
- [ ] **Not verified:** small and large iPhone, VoiceOver, Android; `replacing` was an SQL edit of a slot, not a real drop-out
- [ ] Hide or relabel the package's child bookings in Home and My bookings (they show as "Caregiver visit, Looking for a caregiver")
- [ ] A team member opens the visit (chat, tracking, visit code); specialist visits (backend slice 5)

## Caregiver app: a care-package slot reads as one (2026-12-01, branch `feature/caregiver-package-offer`, [SOP](../sop/2026-12-01-caregiver-package-offer.md))
- [x] "Care package" badge, term and the backend's slot sentence on the offer card (Bookings, Home), the offer detail (with the commitment line), the notification list, and the same badge on the accepted job (Bookings, Home, detail); package pay line reads "for this month's visits"
- [x] Jest on the backend's real captures; walked on the iPhone 17 Pro simulator against a local API (offer seen, accepted, accepted job seen), screenshots `docs/captures/package-team/`
- [ ] **Depends on backend #110** (the `package` marker); merge it first. Api-client regenerated from its spec
- [ ] **Not verified:** small/large iPhone, VoiceOver, Android, push text on a device, visit start/complete on the simulator (code untouched)

## Patient app: care packages, checkout, payment and My packages (2026-12-01, branch `feature/patient-care-packages-checkout`, stacked on browse #90, [SOP](../sop/2026-12-01-patient-care-packages-checkout.md))
- [x] Checkout: either/or specialist pick, start date, address with a saved position, card or bank transfer; the order is made with an idempotency key and the expected total (never a price); a changed price is shown first and re-keyed
- [x] Paystack in the system browser, a capped verify poll (10 x 3 s), the return link; paid, waiting, expired, "payment under review" (unmatched charge, money after expiry: no pay button, no refund promise)
- [x] My packages list and detail (status, pay-within countdown, what was bought, price lines, tasks, address) and a clean place for the care team and visits (nothing invented)
- [x] Jest on the backend's real captures; walked on the iPhone 17 simulator (screenshots `P2-*` in `docs/captures/patient-packages/`)
- [ ] **A real Paystack payment, webhook and worker settlement were not exercised** (the paid, expired and under-review states were SQL on the local database; the checkout page reached was Paystack's test mode, closed unpaid)
- [ ] Device pass: iPhone 16e and Pro Max checkout, Android, the return link, VoiceOver
- [x] Care team: see "Your care team" below. [ ] Specialist visits, renewal, cancel and refund screens

## Patient app: care packages, browse and quote (2026-12-01, branch `feature/patient-care-packages-browse`, [SOP](../sop/2026-12-01-patient-care-packages-browse.md))
- [x] Two-step questionnaire (who the care is for + 24 tasks in two bottom sheets, then optional conditions); no provider-category question; the backend picks the family
- [x] Matched plans with the server's reason, three tier cards, term pills with the upfront discount, extras by family, live price and pinned total from `POST /packages/quote` (no price maths on the phone); Combo "final price confirmed at checkout"; hours shown as to be confirmed
- [x] Home "Care Packages" tile; VIP WhatsApp contact; api-client regenerated; Jest on the real backend captures; walked on the iPhone 16e simulator (screenshots in `docs/captures/patient-packages/`)
- [ ] Checkout, Paystack and My package: PR 2 (`feature/patient-care-packages-checkout`)
- [ ] No Figma screen exists for packages: owner may want a design pass

## Admin console: Prices page (Money > Prices, 2026-11-30, branch `feature/admin-prices-page`)
- [x] Reads the latest `booking_settings` version; an admin with `pricing.write` publishes a new one: base fee, platform fee %, discount, surge + multiplier, one multiplier per service, with the price per hour beside each, a required reason, and a confirm dialog with old vs new numbers ([SOP](../sop/2026-11-30-admin-prices-page.md))
- [x] Shows each service's enabled / priced / bookable status and an enable switch (existing `PUT /admin/service-catalog/{type}`; `service_has_no_price` shown verbatim); read-only version history
- [x] Validation mirrors the backend; the three real error shapes are mapped; read-only for `bookings.read` (there is no `pricing.read`); no backend change, RBAC matrix test unchanged; Vitest, typecheck and lint clean
- [ ] **Owner enters the prices after deploy** (suggested placeholder multipliers in the SOP: caregiver 0.6, nutritionist 1.5, physiotherapist 2.0, doctor 3.0, nurse 1.0; services stay switched off until the owner switches them on); nothing was set on any environment
- [x] Real-app run against a scratch backend (first POST, PUT, enable refused and accepted); it found the console proxy was blocking `booking-settings` and that is fixed in this branch; screenshots in `docs/captures/admin-prices/`; 409, 403 and non-Super-Admin read-only not exercised live

## Caregiver app: offline queue bound to its author (2026-11-30, branch `fix/care-notes-queue-security`, [SOP](../sop/2026-11-30-care-notes-queue-security.md))
- [x] A queued entry is sent only under its author's token: the queue checks the signed-in user before every entry, and the sender checks again before the call; an account switch or sign-out during a sync stops the run with nothing lost
- [x] Entries are listed, retried and dismissed by their author only; another account on the phone sees none of them; a reading must match its patient and the user who recorded it or it is set aside, never sent
- [x] Sign-out and Delete account warn about waiting entries (kept on the phone for that account only); deleting an account purges that account's entries
- [x] The 401 retry in the api client refuses to re-send under another user's token; queued entries older than 72 h are removed (Opus review round 1)
- [ ] Show the author on every follow-up note (so a colleague's follow-up never reads as the original author's)
- [ ] Real-phone check of an account switch with a waiting entry (steps in the SOP)

## Caregiver app: append-only care notes, draft autosave, offline queue (2026-11-30, branch `feature/care-notes-append-only-offline`)
- [x] Saved care entries are final in the app: no edit or delete anywhere; "Add a follow-up" links a new entry to the earlier one; date and time on every saved entry ([SOP](../sop/2026-11-30-caregiver-care-notes-append-only-offline.md))
- [x] Draft autosave every 3 s, on blur and on background, restored after a kill, labelled "Draft, not saved to the record" (typed note, care plan notes, My documentation)
- [x] Secure on-phone queue (keychain) for typed notes, care plan notes, My documentation and vitals; idempotent retries, order per visit, backoff, "Saved on this phone, will sync", refused entries kept with a plain reason and a copy button; Jest covers offline save, restart, sync, duplicate replay, permanent failure
- [ ] **Airplane-mode test on a real phone** after the next build (nine steps in the SOP); nothing about real offline behaviour is proven by Jest
- [ ] Cold start offline cannot open a visit screen (needs a persisted visit shortcut); `NetInfo` for an instant reconnect; voice notes offline
- [ ] Owner decisions: unticking a task, the 72-hour late-sync bound

## Patient app: FallGuard consent (S4), settings and gate sentences (2026-11-30, branch `feature/fallguard-consent-app`, stacked on #80)
- [x] S4 with who is answering, the proxy line, three toggles (SERVICE required, the other two optional and off), the server's DRAFT text; FallGuard settings (read again, change, withdraw); the 403 `fallguard_consent_required` recovery; the server's gate sentences on the result ([SOP](../sop/2026-11-30-fallguard-consent-app.md); backend `feature/fallguard-consent`, migration `0037`)
- [ ] Legal approves the consent text and the retention period (placeholder 7 years); the clinical lead approves the gate sentences (server data, no app release)
- [ ] Visual and screen-reader pass on S4 and the settings screen (not seen on a simulator or phone)
- [ ] 'Alert my carer' (needs the backend route; show only while SHARING is active)

## Patient app: read-only vitals and the booking location read (2026-11-29, branch `feature/patient-vitals-readonly-gps`)
- [x] Vitals tab is read-only for the patient: no "+" or entry screen, a plain line that readings come from a caregiver's visit; badges, History, Download Report kept; the server refuses a patient's write (backend `#90`) ([SOP](../sop/2026-11-29-patient-vitals-read-only.md))
- [x] Booking location: last known position at once, Balanced 10 s then Low 10 s, "Getting your location…", a plain message per failure, Open settings, Find this address never blocked ([SOP](../sop/2026-11-29-patient-booking-location-gps.md))
- [ ] **Device check on the owner's Android phone** after the next build (steps in the location SOP); the real GPS cannot be tested in Jest or the simulator
- [ ] Visual pass on the Vitals tab note and the location card (simulator was held by another session)

## Caregiver iOS dev loop
- [x] iOS **Debug** build links and runs on the simulator with Metro hot reload; one script, `pnpm --filter oaklycare-caregiver-mobile ios:debug dev` (2026-11-07, branch `chore/ios-debug-build`, see docs/sop/2026-11-07-caregiver-ios-debug-build.md). A JS edit shows on the simulator in seconds without a rebuild; no Release workaround, no manual `React.framework` copy
- [ ] Physical iPhone build and signing (this script is simulator only)

## Caregiver "I apply as" (2026-11-24)
- [x] App: setup step 2 has a required multi-select **I apply as** (five roles, backend labels, saved value shown on resume), sent as `applying_as`; copy stays neutral, never a granted qualification ([SOP](../sop/2026-11-24-caregiver-requested-role.md); backend Theoakshealthcare/backend#76). **Not in Figma**, a deliberate owner-approved addition; Step 2 may now scroll.
- [x] Console: caregiver page shows "Requested by the caregiver: ..." and the skills editor opens with those roles pre-selected and tagged "requested"; saving is the admin's click
- [ ] Visual pass on the new field and the console editor; merge order: backend #76 with or before this

## Caregiver UI polish
- [x] Fixed, width-damped type scale and capped OS text scaling (2026-10-07, see docs/sop/2026-10-07-caregiver-typography-layout.md)
- [x] Onboarding Skip safe area, Login link on all slides, Back to home lands on Home
- [ ] Owner visual pass on device

## Device pass 1 app fixes (2026-11-07)
- [x] DP1-02 (blocker), **corrected 2026-11-07**: PR #19's upload fix failed on the simulator (`expo/fetch` rejects the `{ uri, name, type }` file part, `Unsupported FormDataPart implementation`) and broke the network message (RC1-01). Fixed on `fix/dp1-upload-expo-fetch`: shared `filePart` with `bytes()` for both builders, `isNetworkFailure` classifier; **proved on the simulator** (licence 200, photo reaches the backend against a local Cloudinary stub, "Can't reach Oakly" for login and upload with the backend stopped); see docs/sop/2026-11-07-caregiver-device-pass-1-app-fixes.md
- [x] DP1-03: shared `KeyboardScrollView` (sign-up, onboarding 1-2, care-plan details/notes via ScreenShell, change password, visit code, AI notes) and iOS keyboard-inset chat root
- [x] DP1-04: AI note times parsed as UTC through `parseBackendDate`
- [x] DP1-07: Home pull-to-refresh spinner follows only a user pull, not the focus refetch
- [ ] Android: the sign-up page (both apps) could not be scrolled above the keyboard; `KeyboardScrollView` fixed for Android on `fix/auth-screens-keyboard`, **not verified on a device** until a new APK is tried ([SOP](../sop/2026-11-23-keyboard-scroll-android.md))
- [x] Device re-check of DP1-03/04/07 passed (re-check 1); DP1-02 re-proved after its correction
- [ ] Push-token registration loop (both apps, ~12 POSTs/s, found on staging 2026-11-23): fixed on `fix/push-token-loop`, **not verified on a device** until a new APK is tried ([SOP](../sop/2026-11-23-push-token-registration-loop.md))
- [ ] Resend and code-screen feedback, and a 20 s request timeout in the shared client (found on staging 2026-11-23): built on `fix/auth-feedback-and-timeout`, **not verified on a device** ([SOP](../sop/2026-11-23-auth-feedback-and-request-timeout.md))
- [x] Patient Quick Service artwork replaced with the owner's icons (Home tile uses the sharp nurse art; the other three kept for unbuilt services), 2026-11-24, [SOP](../sop/2026-11-24-patient-quick-service-icons.md); not seen on a screen yet
- [ ] Android keyboard pass; patient app to adopt `filePart` and `isNetworkFailure` when it gets uploads
- [ ] DP1-05 (visit rules) and DP1-06 (decline semantics): owner decisions pending

## Caregiver onboarding parity with Figma (2026-11-23)
- [x] Welcome slides: four, Figma copy, FallGuard on the coral panel, Get Started on every slide opens sign-up
- [x] One reusable green toast (`components/ui/toast.tsx`): Login Successful, Email Address Verified (gate path), Password has been Reset Successfully
- [x] Sign-up (no phone box), code screen (OS number pad, no Verify button unless a network failure kept the code), account-created page (Set up your Account signs in and opens the setup), login
- [x] Recover password: Recovery Link, code screen, Reset Password with two fields, toast
- [x] Setup steps 1-3: header, "Step N" bar in quarters, identity step as the Figma two rows; consent screen "Give Consent"; new Profile Setup Completed page
- [x] Staging build turns the identity step on (`EXPO_PUBLIC_KYC_MODE: "api"` in `eas.json` preview)
- [ ] **Not device-verified** (Jest, tsc and ESLint only): built on `feat/caregiver-onboarding-parity` ([SOP](../sop/2026-11-23-caregiver-onboarding-parity.md))
- [x] Visual pass fixes (2026-11-23): teal bands to edge-to-edge white, input borders, labels, slides, success pages, setup fit, toast; **seen on the iOS simulator only (not Android)**; teal/coral tokens deliberately unchanged (Figma PNGs are Display P3). Branch `fix/caregiver-onboarding-visual` ([SOP](../sop/2026-11-23-caregiver-onboarding-visual.md)); open: mock-KYC dead end (B2)
- [ ] Owner decisions: pre-ticked terms box, "Get Started" in the terms line, the account-created body sentence, the removed consent paragraphs, "Email Address Verified" after a recovery code (needs a backend code-check endpoint); the Cookies Policy URL was supplied and wired on 2026-11-23
- [ ] Native Document Scan / Face Scan camera frames (the check runs on the hosted Dojah page)

## Patient app parity with Figma, slice 1 (2026-11-23)
- [x] Welcome slides (white art area, coloured panel, Get Started on all four, teal Skip), sign-up, code screen, account created + Start Booking Journey, login, recover (code screen) and reset with the green toast, Home (banner, Quick Service = Book a Nurse, Remote Monitoring tiles, empty state); branch `feat/patient-onboarding-parity` ([SOP](../sop/2026-11-23-patient-onboarding-parity.md)); **seen on the iOS simulator only, not Android or a real phone**
- [ ] Home items not built, so off: AI search + filter, Medication Reminder, loved-ones carousel, Prescription / Physiotherapy / Nutrition quick tiles
- [ ] Quick Service artwork export at 3x from the designer (the current circle is a low-res crop of the Figma PNG)
- [x] Slice-1 follow-ups applied in slice 2: small "Create account" link on Login, account-created sentence now "care journey"
- [ ] Owner decision: unticked terms box
- [ ] Slice 3 and later: the remaining patient frames (`ledgers/PARITY-patient-A.md` rows 8-22, 25-26, 35 and B)

## Patient app parity with Figma, slice 2: booking and payment (2026-11-23)
- [x] Booking step 1 (dropdowns, calendar field, services from `GET /booking/services`, lengths in 30-minute steps from the catalogue), step 2 (State dropdown, Contact Details, Preference, progress bar), Booking Summary, "Payment Failed! Try Again", "Payment Successful. Booking Confirmed" with the receipt; branch `feat/patient-booking-parity` ([SOP](../sop/2026-11-23-patient-booking-parity.md)); **seen on the iOS simulator only, not Android or a real phone; real Paystack not exercised**
- [x] "Payment Details" method screen (Card Payment / Bank Transfer; no wallet, no card fields) between the summary and Paystack, sending `channels` on `POST /booking/create` (backend #71); branch `feat/patient-payment-details` ([SOP](../sop/2026-11-24-patient-payment-details.md)); **Jest only: visual pass pending**
- [ ] **Owner: run each single channel once in Paystack test mode** (open a `card` link and a `bank_transfer` link, confirm each page offers a usable method) before a build with the single-channel choice goes to patients: a channel not enabled on the merchant account may leave the patient on a checkout with no usable method until the 30-minute window ends
- [ ] Deferred: "Choose Service Time / Immediate booking" and the Wound Care service (no backend service or ASAP rule)
- [ ] Owner decisions: the app's own lists (relations, assistance, conditions), contact phone and e-mail visible to the caregiver, coral failure title, step bar growth

## Patient app: gaps from the first real-phone test (2026-11-25)
- [x] One `+234` phone input (booking contact, Edit Profile phone and emergency phone); one shared pinned-button spacing; chat composer above the Android keyboard; visit location read back, "Find this address" with Confirm / Edit and stale-clear; payment return link `oaklypatient://payment-complete`; chat push tap opens the chat; branch `fix/patient-field-gaps` ([SOP](../sop/2026-11-25-patient-field-gaps.md)); **iOS simulator for the phone input, chat photo and keyboard, and the return link; Android, the Find-this-address flow and the button spacing not seen**
- [ ] Owner: re-test on the Android phone (keyboard, spacing under Make Payment, return from Paystack, a booking for a parent's address)

## Care alerts, admin console page (slice 1c, 2026-11-25)
- [x] "Care alerts" under Queues (`support.inbox`): list with status, severity and type filters, counts, acknowledge and resolve with an optional note, detail view (clinical detail only from the one-alert route, audited); branch `feature/care-alerts-console`, stacked on #75; backend `feature/care-alerts` stacked on backend #84 ([SOP](../sop/2026-11-25-care-alerts-console.md)). **Vitest, tsc and ESLint only; not run in a browser against the backend**
- [ ] Open-count badge on the nav item; family screen and WhatsApp delivery stay parked (owner)

## Caregiver remaining parity with Figma: care plans, chat, vitals, bookings, account (2026-11-24)
- [x] Care plan system: hub (teal header, tabs, search and filter, template and plan cards), details accordions in Figma order, goals, medications (full-page add), tasks (dropdowns), notes, create form, success pages
- [x] Chat header, booking card, stamps, quick replies, composer; AI Notetaker "I'm Listening" with the orb and "Voice to text" (voice notes on); calling stays off
- [x] Vitals: Clients Vitals, "<Vital> Monitoring" with area chart and Last synced, entry modals, "Vital Report Downloaded" page; status badge ON from 2026-11-25 (server `flag`, [SOP](../sop/2026-11-25-vitals-flags-badges.md))
- [x] Bookings (bell, New Request, cards, Start Service, Get Direction), Job Details, Notification groups; Payment & Earning, Earning Payment, payslip success, Update Payment Details, Edit Profile, Contact Us labels; Client Profile headings
- [ ] **Not device-verified** (Jest, tsc and ESLint only; simulator was busy): built on `feat/caregiver-remaining-parity` ([SOP](../sop/2026-11-24-caregiver-remaining-parity.md))
- [ ] Deferred, needs backend or content: FallGuard for caregivers, patient name and price on offers, FAQ and About in-app copy, emergency contact name / address, vitals insights (the Chats list is now built: see "Caregiver Chats tab" below)
- [ ] Owner decisions: medication section collapsed (D4), "Total Amount Paid in / Withdrawn", "Continue Service", lock-screen app name
- [x] Visual pass of the signed-in caregiver app on the iOS simulator (2026-11-24): safe-area strips follow the screen (white pages, teal headers), `Text` flex bug (consent line and menu chevrons), type sizes cut to the design (new `micro` / `label` / `compact` tokens), Home header and cards, bookings chips, chat card, Job Details, Profile, Wallet card, Notifications, Contact, clock dialogs, Client Profile, AI Notetaker consent card; branch `fix/caregiver-screens-visual` ([SOP](../sop/2026-11-24-caregiver-signed-in-visual.md), ledger `ledgers/SIM-caregiver-visual.md`); **iOS simulator only, nothing seen on Android or a real phone**
- [ ] Left from that pass: vital detail round back and smooth chart fill, clock-out dialog sits on the visit page (Figma: over Home), Notetaker round back button, care plan hub / Contact Us / success pages not re-seen after the change

## Patient app parity with Figma, slice 3: bookings (2026-11-24)
- [x] Bookings list (provider photo, name, Track chip, month heading and week strip, Chat / Cancel / Booking Details pills), Booking Details sheet, cancel dialogs, Caregiver Details (stage cards, Track opens the phone's maps), chat restyle; branch `feat/patient-bookings-parity` ([SOP](../sop/2026-11-24-patient-bookings-parity.md)); **seen on the iOS simulator only, not Android or a real phone**
- [ ] Deferred: "Enter Booking Code" (no backend claim endpoint), nurse note after a visit (no patient endpoint), in-app map (no maps key), "Booking Canceled from website"
- [x] Reschedule moved INTO v1 on 2026-11-29: see "Patient reschedule" below
- [ ] Not built, stay off (owner rule): Change Care Provider, ratings, calls, AI notetaker, prescription / nutritionist / physio, provider list
- [ ] Owner decisions: first names only, no verified tick or TAG chip, refund to the original method (not wallet), chat header without "Active", seven-day week strip

## FallGuard v2.0 in the patient app (2026-11-29)
- [x] Runner driven by the server's `/fallguard/config` (no question in the app): welcome S1-S3, date of birth S5, Part A, red-flag check R1-R7 after A7 = yes with the offline Urgent screen and the "I need help now" button, Part B ("I don't know" / "Skip, ask my nurse"), Part C (Optional), review S10, submit, result S11 (tier word + icon + colour, why, top 3 / all actions, prompt-attention banner, provisional label), safety error S13 (503 / 5xx / offline), under-60 referral S14, history S15, autosaved draft with Continue; old 24-question screens removed; branch `feature/fallguard-v2-patient-app` ([SOP](../sop/2026-11-29-fallguard-v2-patient-app.md)); **Jest only, visual pass pending (simulator held by another session); nothing seen on a phone**
- [x] **Question 8 stall diagnosed** (old APK vs backend v2.0 serving B1, a derived item with no options, as item 8; Jest reproduction on the old screen); the new runner never shows derived items and refuses a newer questionnaire major version
- [ ] Owner: phone check of the new flow (list in the SOP), then rebuild the patient APK
- [x] FallGuard v2.0 signed off by the owner (Appendix E), 2026-11-29: may launch; no sign-off gate in the app
- [ ] Real TODOs: a sentence for each gate-reason code; per-state emergency numbers (only 112)
- [x] Backend gaps built (backend #108) and wired in the app 2026-12-01, branch `feature/fallguard-app-wiring` ([SOP](../sop/2026-12-01-fallguard-app-wiring.md)): Alert my carer with the sharing-consent prompt on every Urgent screen, red-flag event record with an offline queue, the draft saved on the server (resume on another phone), a result reopened by id, an Idempotency-Key on submit; api-client regenerated. **Sim-verified on an iPhone 17 Pro** (screenshots in `docs/captures/fallguard-wiring/`); **not seen:** small and large iPhones, a submit from the phone with the key, a real push on a carer's phone, Android
- [ ] Still waiting on the backend: PDF download and share, reminders, tier override (backend PR 3); caregiver app handler for the "check in" push
- [ ] Onboarding slide still says "Fall Predictor – Predict. Prevent. Protect." (SR-6 bans "predicts"; owner's Figma copy)

- [x] FallGuard tier override, carer side (2026-12-01, branch `feature/fallguard-override-carer`, [SOP](../sop/2026-12-01-fallguard-override-carer.md); needs backend `feature/fallguard-override`, migration `0050`): a FallGuard button on Client profile for a trained clinician, the review screen (level, reason, note, plain confirmation, refusals), and the training switch on the console caregiver page; api-client regenerated. **Sim-verified on an iPhone 17 Pro** (`docs/captures/fallguard-override/`) and the console in the browser; **not seen:** small and large iPhones, Android, the under-60 state on a phone
- [x] FallGuard tier override, patient side (2026-12-01, branch `feature/fallguard-override-patient`, [SOP](../sop/2026-12-01-fallguard-override-patient.md); needs backend `feature/fallguard-override`, migration `0050`): "Reviewed by your clinician" label and the reviewed tier on the result, history and FallGuard home, the notice and push open the result; api-client regenerated. **Sim-verified on an iPhone 17 Pro** (`docs/captures/fallguard-override/`); **not seen:** small and large iPhones, Android, a real push

## Patient app parity with Figma, slice 4: profile, vitals and FallGuard (2026-11-24)
- [x] Profile Settings, Edit Profile (photo upload, gender, age, Update Password row, toast), Account and Data, Contact Us; Vitals home (Download Report, History & Insights), manual-entry sheets (glucose in mg/dL or mmol/L with three boxes, sleep pickers, BP row), "<Vital> Monitoring" pages, History & Insights, report success page; FallGuard intro, questions (sections, progress bar, "Score : N" from the server), result; branch `feat/patient-profile-vitals-parity` ([SOP](../sop/2026-11-24-patient-profile-vitals-fallguard-parity.md)); **Jest only: the simulator was busy, so the visual pass is pending; nothing seen on Android or a real phone**
- [x] Vitals Normal / High / Low / Critical badges ON from 2026-11-25 (server `flag`, [SOP](../sop/2026-11-25-vitals-flags-badges.md)); the FallGuard risk band badge (`RISK_BANDS`) is gone: FallGuard v2.0 shows the server's tier (see below)
- [ ] **Rebuild the patient dev build** (new native modules `expo-image-picker`, `expo-file-system`, `expo-sharing`)
- [ ] Clinician sign-off: vital thresholds, FallGuard bands and reassessment interval, the three reversed-looking questions (21, 23, 24) now that scores show
- [ ] Deferred: native FAQ accordion (needs answers), support chat and WhatsApp number, Track pages (slice 3), Heart Alerts and caregiver access requests (no endpoint)

## Caregiver Home, profile menu and visit dialogs parity with Figma (2026-11-23)
- [x] Home: menu and bell header, greeting and subtitle, weekly availability with the week strip, CarePlan card (nurses), Upcoming Appointments with Clock in / Clock out, New Job Request with Accept / Decline, Earning Summary, Notification block, Client Care Access
- [x] Shared Figma confirmation dialog: decline (Home and Bookings, "Yes, Decline"), clock in (after the visit code, before it is sent), clock out (running timer, pay-held and care plan notices)
- [x] Full-page "clocked out" success; green toast "Payment Details has been updated"
- [x] Profile Settings menu in Figma order with only the rows that exist (Care Plan for nurses, Security, Account and Data page with Logout and Delete Account)
- [x] Cookies Policy link (https://www.oaklycare.com/cookies) on sign-up and consent
- [ ] **Not device-verified** (Jest, tsc and ESLint only): built on `feat/caregiver-home-parity` ([SOP](../sop/2026-11-23-caregiver-home-parity.md))
- [ ] Deferred, needs backend: Profile Completion card, Weekly Earning, patient first name and initial on offers, clients list for "Clients Profiles", `actual_start_time` on the booking
- [ ] Not built, stays off: Learn tab, Live Chat, Refer and Earn, Complaints
- [ ] Owner decisions: CarePlan card wording, "Yes, Decline" vs "Yes, Cancel", Account and Data page title, menu button target

## Device pass 1 minors and visit-rule follow-ups (2026-11-07)
- [x] Fall tab removed, caregiver welcome slides, logout lands on Login (DP1-18, 11, 12); one truthful location sentence and no stale-location warning before location is shared (DP1-13, 14); Job Details wording, notification rows, declined offers "No longer available", held earning "Under review" (DP1-15, 20, 06); visit screens and care plan / vitals links (DP1-19, 32); shared date formatter and `DateField`, care-plan form defaults (DP1-28, 25); care-plan back stack and client "View all" push (DP1-26, 30); multi-select areas and 4-step onboarding (DP1-29, 09); AI note taker mic on tap (DP1-17); Contact us and delete-account copy (DP1-24, 27). Branch `fix/caregiver-device-pass-minors`, **device-verified on the simulator**, see docs/sop/2026-11-07-caregiver-device-pass-minors.md and ledgers/LEDGER-device-caregiver-minors.md
- [x] Caregiver earning on Job Details and a real "I've arrived" (2026-11-08, branch `feature/caregiver-arrived-earning-ui`, needs backend #48; **device-verified on the simulator**, see docs/sop/2026-11-08-caregiver-arrived-and-earning.md and ledgers/LEDGER-device-caregiver-arrived.md)
- [x] "I've arrived" errors read from `detail.code` (plain strings still work) and a plain explanation for the 60-minute arrival window, `arrived_too_early` (2026-11-08, branch `fix/caregiver-arrived-error-codes`, needs the backend branch `fix/arrived-errors-admin-cancel-terms`; see the update at the end of docs/sop/2026-11-08-caregiver-arrived-and-earning.md). Not shown on a device yet
- [x] **DP2-01 / DP2-04 / DP2-05 app side, P1-20 and FAQs/About in the in-app browser** (2026-11-08, branch `fix/caregiver-dp2-decisions`, **merged as #41** (Jest-verified at the time; the short-visit "under review by Finance" result was walked in the 2026-12-02 caregiver simulator pass, #101); built on the lead's recommendations, the owner had not answered; see docs/sop/2026-11-08-caregiver-dp2-decisions.md): short-visit warning before Complete and "under review by Finance" on the result screen (the 50% constant mirrors the backend default, TODO to read the policy; the visit start comes from the `start` answer because the booking GET has no `actual_start_time`); Resubmit stays disabled until a profile step or upload succeeded, rejected screen has Contact support; bank name mismatch (422 `detail.code`) shows the inline message with a support link (needs the backend branch to be useful); caregiver Jest now exits by itself (react-query gc timers cleared after each test: 5:59 -> 0:37 wall)
- [ ] Owner to supply the real support WhatsApp number (`WHATSAPP_NUMBER` in `apps/caregiver/src/config/contact.ts`); until then both "Contact support" buttons mail info@theoakshealthcare.com
- [ ] Backend: `actual_start_time` and `short_visit_min_percent` on the caregiver booking response; server-side refusal of a resubmit with nothing changed; merge the name-match branch (DP2-05)
- [ ] Backend asks: no ETA / a `distance_km` field in offer notifications, `status_reason` on the wallet list
- [ ] Welcome slide 3 art replacement (shows a "BOOK NOW" phone); sign-up "Create Account" clip after errors and bank picker top inset (DP1-31 remainder); Android pass
- [ ] Leave alone until decided: DP1-10, 16, 21, 22, 23, 33

## Device pass 2 follow-ups (2026-11-07)
- [x] DP2-02 readable payslip with pending and held rows (text, built from the Wallet's payments; empty month says so), DP2-03 held amount on Home, Wallet "Total earned / Paid out to your bank" and one payout banner, DP2-06 bank form spacing and picker inset + Back, DP2-07 no dead Back arrow on Login after a sign-out (`HeaderBack` reads its navigator's state). Branch `fix/caregiver-pass-2-followups`, **device-verified on the simulator**; see docs/sop/2026-11-07-caregiver-pass-2-followups.md and the addendum in ledgers/LEDGER-device-pass-2.md
## Caregiver AI voice notes (UI merged #36; wired to the real service in code, wired #39; backend merged as backend#49 and switched on for staging (backend#69); the APK builds set `EXPO_PUBLIC_VOICE_NOTES=live` (#106, owner 2026-12-02); a real Gemini call ran once with synthetic speech (backend#51); **never recorded on a real device** (status corrected 2026-12-03))
- [x] Plan, API contract, data model and test plan (backend repo, `docs/plans/2026-11-07-ai-note-transcription.md`, merged #47)
- [x] App side against that contract with a fake service (2026-11-07, merged #36, docs/sop/2026-11-07-caregiver-ai-voice-notes-ui.md): consent card, record, upload, transcribing with retry, review screen, saved voice notes, typed note unchanged
- [x] Wiring to the real backend routes (2026-11-08, branch `feature/caregiver-ai-notes-wiring`, docs/sop/2026-11-08-caregiver-ai-voice-notes-wiring.md): `api:sync` from backend `feature/ai-note-transcription`, `realVoiceNoteService` over the generated client, the audio sent as a raw body by a new `uploadBytes` in the api-client, `EXPO_PUBLIC_VOICE_NOTES=live`, fixtures copied from the backend's live captures. Jest only. **Flag stays `off` by default**
- [ ] Backend merged (slice 2 first), deployed and `VOICE_NOTES_ENABLED` on; owner's Gemini key; live smoke (does Gemini accept the phone's m4a? latency, Pidgin quality)
- [ ] Device pass of the whole flow (recorder file, `expo/fetch` raw upload, file delete, keyboard), then build with `EXPO_PUBLIC_VOICE_NOTES=live`
- [ ] Counsel review of the consent copy and the NDPA position; owner answers on retention, patient transcript view and patient opt-out
## Device pass 2 (2026-11-07)
- [x] Second simulator walk of the caregiver app: accept/decline offers, "No longer available", wallet pending/available/on hold, bank add/change and 24 h pause, payslip, vitals entry, normal and short visit completion, under-review / changes-requested / rejected states, note taker with the mic, logout, Home, Job Details, offers list. 9 findings (1 major, 4 minor, 2 polish, 1 note), 2 fixed on `fix/caregiver-device-pass-2` (decline copy says a decline is final; vitals entry clears an old error); see docs/sop/2026-11-07-caregiver-device-pass-2.md and ledgers/LEDGER-device-pass-2.md
- [ ] DP2-01 (major): tell the caregiver, before and after completing, that a visit under half its booked time is held for Finance review (owner wording; backend earning status in the `complete` response)
- [ ] Still unwalked (the "I've arrived" step now is): reset-by-code screens, cancel/drop-out, Android, push, location, keyboard re-check

## Caregiver vitals (Client care v1, part 1)
- [x] Vitals tab: six-vital grid for the patient on the in-progress visit; "available during an active visit" on 403 or before the visit starts (2026-10-27, see docs/sop/2026-10-27-caregiver-vitals-tab.md)
- [x] Per-vital chart (Day / Week / Month) and history; manual entry for all six (glucose mg/dL / mmol/L with RBS / FBS / PP); report download then native share, temp file deleted
- [x] No blank tab: each tab carries its page; Fall tab says "coming soon"
- [x] Vitals polish (2026-10-30, see docs/sop/2026-10-30-caregiver-vitals-home-polish.md): blood pressure chart as bars from the bottom to the top number; "View all History" screen (every reading on record, grouped by day); sleep entry and chart confirmed already shipped
- [x] Home polish (2026-10-30): visit address on each visit row; wallet card opens Wallet and shows pending earnings
- [ ] Home gaps that need backend or a design answer: week strip ("Weekly Availability"), weekly earnings summary
- [ ] Critical / Normal chips (needs clinical sign-off and a status in the API)
- [ ] Insights (clinical and privacy sign-off)
- [ ] Live check against the backend and a device pass (share sheet, entry modal keyboard)
- [ ] FallGuard report (needs a source of incidents)

## Caregiver client profile (Client care v1, part 2)
- [x] Client profile screen from Job details (live visit only): name, age, sex, latest vitals, medical history if stored, emergency contact with call, Add notes (2026-10-27, see docs/sop/2026-10-27-caregiver-client-profile.md). Stacked on the Vitals tab PR; needs the backend endpoint
- [x] Care plan summary row on the client profile (2026-10-28, care plans M1, see docs/sop/2026-10-28-caregiver-care-plans-hub.md)
- [ ] FallGuard entry (no source)
- [x] Full `api:sync` from backend `main` (2026-10-28, care plans M1)
- [ ] Device pass

## Caregiver care plans (backend B1-B4 merged; mobile M1-M3)
- [x] M1 Hub, create, details, goals (2026-10-28, branch `feat/caregiver-care-plans-hub`, see docs/sop/2026-10-28-caregiver-care-plans-hub.md; Jest only, **not device-verified**)
  - [x] Home "Care plans" card from the server field `can_author_care_plans`
  - [x] Hub: Assigned / Templates tabs, search, Active / Completed filter, "Create New Care Plan"
  - [x] Template preview and client picker; create form (pre-filled from a template) and success page
  - [x] Care Plan Details accordions: client profile, goals (add / edit / achieve / discontinue), allergies and special instructions
  - [x] Edit plan sheet (diagnosis, risk, dates, complete, archive) with `expected_version` and conflict recovery
  - [x] Client profile "Care plan" row: Open / Create / Use a template; read-only for non-nurses
  - [x] Spec wording for 404, `client_not_identified`, `not_a_nurse`, `care_plan_exists`, `version_conflict`
  - [ ] Native date picker; task time in the create form; device pass
- [x] M2 Daily tasks, ticks, add task, notes and observations, View Progress (2026-10-28, branch `feat/caregiver-care-plans-tasks`, stacked on M1, see docs/sop/2026-10-28-caregiver-care-plans-tasks.md; Jest only, **not device-verified**)
  - [x] Daily care tasks section: Mon-Sun tabs around the server's "today", tasks by slot with times, "done by name, time"
  - [x] Tick / untick: never optimistic, confirm before unticking, every refusal handled (visit not in progress, midnight, not scheduled, plan closed, 404)
  - [x] Add New Task modal (nurses only) and the shared success page
  - [x] Notes and observations, and special notes under Allergies: newest first, keyset paging, append-only wording, text kept on failure
  - [x] View Progress screen (from the details header and the hub cards): "No visits yet" instead of 0%
  - [x] "Add notes before you finish?" prompt before Complete visit; never blocks completing
  - [ ] Edit / remove a task (nurse); native time picker; device pass
- [x] M3 Medications: list, Add Medication form and success page, the "not clinical advice" notice (2026-10-29, branch `feat/caregiver-care-plans-meds`, see docs/sop/2026-10-29-caregiver-care-plans-medications.md; Jest only, **not device-verified**)
  - [x] "Medication schedules" section on Care Plan Details, never collapsed so the notice is always on screen; active first, stopped greyed under "Stopped"
  - [x] Add Medication (originally nurses only; widened 2026-11-29, see M3b): name, strength, dose, route, reason, prescriber, how often, times, dates, notes; checked before sending; success page
  - [x] Record only: no reminders, no "given" ticks, no due or overdue, nothing calculated from a time (design D4)
  - [x] A test pins the notice to the wording in the committed OpenAPI spec
  - [ ] Stop a medication in the app (nurse only; backend route exists; not drawn in the design); native date and time pickers; device pass
  - [ ] Clinician sign-off of the notice wording (go-live gate; one string, `MEDICATION_NOTICE`)
- [x] M3b Medication changes, clinician pack s2 (2026-11-29, branch `feature/medication-changes-app`, see docs/sop/2026-11-29-medication-changes-apps.md; Jest and vitest only, **visual pass pending**)
  - [x] Notice gains the closing sentence "For a question about a medicine, call the family doctor or the designated doctor." (one string; pinned to the OpenAPI spec by a test)
  - [x] Any caregiver with a live visit adds and edits medicines (`capabilities.can_edit_medications`, not `can_edit_plan`); a non-nurse ticks "I have spoken to the Clinical/Nursing Supervisor" (`medication_supervisor_required`) and the app sends `supervisor_confirmed: true`
  - [x] Edit Medication: prefilled form, only changed fields sent (cleared text as `null`), "Medication Schedule updated" page
  - [x] Admin console Clinical > Care plans: list, plan page with the notice, active and stopped medicines, change history (who, when, before/after) and the AI check panel (shows "switched off" by default); read only, `careplans.read`
  - [ ] Visual pass of the new screens on a device (no simulator was used)
- [ ] Clinical sign-off of seeded templates and copy (go-live gate)

## Caregiver reset password by code (2026-11-07)
- [x] (Reshaped 2026-11-23 by the onboarding parity change: the code is now typed on its own screen, Reset Password has two fields, the success is a toast; see its SOP.) Recover and Reset screens moved to the emailed 5-digit code (`{email, code, new_password}`; no long-token field left), Resend with a 60 s cooldown, `detail.code` sentences, "signed out on your other devices" on success; branch `feature/apps-reset-by-code`, see docs/sop/2026-11-07-apps-reset-password-by-code.md; Jest only, **not device-verified**
- [ ] Walk it on a device with a real inbox (caregiver second device pass)
- [ ] Backend env `PASSWORD_RESET_LEGACY_TOKEN_ENABLED=false` once the previously installed caregiver build (which pastes the long token) is retired: **not flipped by this change**

## Caregiver change password
- [x] Change password screen from Profile settings: current / new / confirm, inline errors per backend code, Retry-After countdown, stays signed in on the returned tokens (2026-10-30, branch `feature/change-password-screen`, see docs/sop/2026-10-30-caregiver-change-password.md; Jest only, **not device-verified**; backend endpoint is backend#37)
- [ ] Device pass; pause the query client during the change (tiny in-flight 401 window, see the SOP follow-ups)

## Caregiver bank account
- [x] Payment details screen: bank picker, name confirmation, add/change, 24 h pause notice, legacy re-verify (2026-10-19, see docs/sop/2026-10-19-caregiver-bank-account.md)
- [x] Wallet shows "payouts paused until ..."
- [ ] Device check against live Paystack

## Admin console: payouts (A3 slice 2 UI)
- [x] Nav entry "Payouts" gated by `payments.read` (what the backend enforces for reads) (2026-10-19)
- [x] Batches list (status filter, paging) and batch detail with its payouts
- [x] Approve batch (confirm dialog re-reads the batch and shows count + total) and Cancel batch
- [x] All payouts list filtered by status; per-payout Cancel / Retry / Resolve (outcome + reason + `force`)
- [x] Needs-attention queue and frozen-caregiver view with Unfreeze (shortfall debit / write-off explained)
- [x] Actions hidden without their permission; Vitest/RTL for every state and action
- [x] Finance sees Approve batch / Cancel batch / Cancel payout only (`payouts.execute`); Retry, Resolve and Unfreeze need `ledger.adjust` (Super Admin only). Follows backend Theoakshealthcare/backend#17 (2026-10-19), see docs/sop/2026-10-19-admin-payouts-console.md
- [ ] Backend: a frozen-caregivers list/filter so the frozen view is not derived from a 200-payout window
- [ ] Live Paystack account exercised (guide §12.11 captures use a local fake)
- [ ] Playwright e2e for the payouts flow

## Admin console: payout account name reviews (Money > Payouts > Account reviews, 2026-11-25)
- [x] Queue of payout accounts held because the holder name did not look like the profile name: profile name and the bank's name side by side, masked account, balance, submitted time; status filter (pending default, rejected, approved) and paging
- [x] Approve / Reject with a required reason, sending the row's `review_token`; shown only with `payouts.execute` and only on pending rows
- [x] A 409 (caregiver saved another account, or already decided) closes the dialog, reloads the queue and shows the server's message
- [x] Vitest/RTL, typecheck and lint clean. Branch `feature/admin-bank-name-reviews`, see docs/sop/2026-11-25-admin-bank-name-reviews.md; needs backend `feature/bank-name-review` (migration `0030`) merged first
- [ ] **Not verified in a browser or against a running backend**; pending-count badge in the nav; Playwright e2e

## Admin console: earnings (Money > Earnings, 2026-11-25)
- [x] Nav entry "Earnings" under Money (`payments.read`), with a "held for review" count badge
- [x] List with tabs: Held for review, On hold by admin, Pending, Released, All; caregiver, booking link, amount, status, why held (short visit / no-show flag / admin hold), dates
- [x] Detail drawer with Hold, Release hold and Void, each with a reason and a confirm; the API's refusal shown verbatim; Hold and Release hold need `ledger.adjust_request`, Void and releasing a no-show hold need `ledger.adjust`; actions not rendered without them
- [x] "Caregiver earning" card on the booking detail page (status from `GET /admin/earnings?booking_id=`; the booking payload carries only the amount)
- [x] Vitest/RTL, typecheck and lint clean. Branch `feature/admin-earnings-page`, see docs/sop/2026-11-25-admin-earnings-page.md
- [ ] **Not verified against a live API or in a browser** (fixtures follow the backend schema); capture real responses on staging
- [ ] Backend: a hold-kind field (the page reads it off the reason wording); Playwright e2e for the earnings flow

## Admin console: bookings operations (A2 UI)
- [x] Nav "Bookings" (`bookings.read`) and "Unmatched" (dispatch/assign/address) (2026-10-19, see docs/sop/2026-10-19-admin-bookings-ops-console.md)
- [x] Bookings list: search, status/payment/dispatch/channel/city/date filters, address-check and no-show toggles, paging, masking markers
- [x] Unmatched queue with reason filter and explanations
- [x] Booking detail: visit, people, address, clinical (gated), price and payment, no-show, dispatch waves/offers, timeline; never polled
- [x] Actions from `available_actions` only: re-dispatch, assign (force for Super Admin), reassign, cancel (refund choice + policy guide), confirm address, flag no-show, correct status
- [ ] Live browser pass against the local backend
- [x] Backend: cancel terms on the admin detail (`cancel_terms`, backend branch `fix/arrived-errors-admin-cancel-terms`); the booking detail now has a "Cancellation terms" card (2026-11-08, branch `feat/admin-booking-policy-short-visit`, see docs/sop/2026-11-08-admin-booking-policy-and-cancel-terms.md). The cancel dialog's own client-side estimate is unchanged (follow-up: use the server's `would_apply_now`)
- [x] Booking policy screen `/settings/booking-policy` (nav "Booking policy", `bookings.read`): every policy value read-only, the short-visit threshold editable with a reason for `settings.write` (2026-11-08, same SOP). Other fields stay read-only for now
- [ ] Edit the other policy fields, audit log screen, Overview attention panel
- [ ] Live browser pass of the new card and policy screen against a local backend

## Admin console: refunds (A3 slice 3 UI)
- [x] Nav "Refunds" for `refunds.request` / `refunds.approve` / `payments.read` (2026-10-27, see docs/sop/2026-10-27-admin-refunds-console.md)
- [x] Queue: default open, status filter, paging, total; raise a refund by booking id (`refunds.request`)
- [x] Refund detail: amounts in naira, booking link, attempts (holder fields blank for roles without access), review flag, take-back preview and debited/owed
- [x] Actions only from `available_actions`: approve (lower amount, never above `max_approvable_naira`, wallet for a Super Admin on app bookings, take-back with reason), reject, retry, bank details (10 digits, only last four shown), switch to wallet, close, resolve (different-amount second call)
- [x] Rules shown as UI text (Finance cumulative limit, Super Admin above it or for wallet, staff-raised needs another approver); Vitest/RTL for every state and action
- [x] Wallet-credit destination hidden in the approve dialog and `detail.code` read from refund errors, incl. `wallet_refunds_disabled` (2026-11-07, branch `fix/admin-hide-wallet-refund`, see docs/sop/2026-11-07-admin-hide-wallet-refund.md; backend flag `REFUND_WALLET_CREDIT_ENABLED` is off)
- [ ] Live browser pass against the local backend
- [ ] Playwright e2e for approve and bank details
- [ ] Live Paystack account and real WhatsApp delivery (guide §12.12 captures use a local fake)
- [ ] Backend: admin bank list for a picker, and admin names for `requested_by` / `approved_by`
- [ ] "Raise a refund" from the booking detail; `above_limit` and `reason_code` queue filters

## Caregiver chat and calling
- [x] Call buttons hidden: the Call screen is a mock, so no entry point shows until masked calling exists (2026-10-30, `CALLING_ENABLED = false` in `src/config/calling.ts`, see docs/sop/2026-10-30-caregiver-calling-hidden.md)
- [ ] Masked calling (backend + app), then set `CALLING_ENABLED = true`

## Caregiver KYC (Dojah, was Prembly until 2026-10-30)
- [x] K7a Identity step: route after Step 2, intro + consent, checking / verified / try again / under review / unavailable / expired / error states, `setupRouteFor` + gate tests (2026-10-30, branch `feat/kyc-mobile-screens`, see docs/sop/2026-10-30-caregiver-kyc-screens.md; Jest only, mocked service, **not device-verified**, off by default behind `EXPO_PUBLIC_KYC_MODE`)
- [x] K7b Launch the hosted Dojah page from the app (2026-10-30, branch `feat/kyc-mobile-launch`, see docs/sop/2026-10-30-caregiver-kyc-launch.md; Jest only, **not device-verified**, needs a new dev build with `expo-web-browser`; still off by default behind `EXPO_PUBLIC_KYC_MODE`). The app does **not** use Dojah's native SDK: it opens the page the backend hosts (`widget_url`, slice KD2) with `openAuthSessionAsync` and learns the result only by polling
  - [x] Browser launcher (`src/identity/browserWidgetLauncher.ts`): https-only url, return `oaklycarecaregivermobile://kyc/return`, redirect = hint `completed`, cancel / dismiss / locked = `dismissed` (not a failure), native error = `error`
  - [x] Checking state: "Still checking..." copy after a minute, polling cadence and 5-minute stop unchanged, "Continue verification" after a dismissal (same open attempt; never once the server has heard `completed`)
  - [x] Prembly wording removed from the consent draft (names Dojah; text version unchanged until counsel signs off)
  - [x] `api:sync` from backend `780563f` (KD2 merged): `widget_url` is generated; widget block reshaped (`app_id`, `public_key`, `reference_id`), `session_id` dropped from the hint
  - [ ] Device pass: camera inside the browser session on iOS and Android, the redirect back, Continue verification (K8)
- [x] K6 Admin console: "Identity needs review" filter and badge, provider summary card, Verify / Fail, Allow another attempt (2026-10-30, branch `feat/kyc-admin-console`, see docs/sop/2026-10-30-admin-kyc-console.md; Vitest/RTL only, **no live browser pass**)
  - [x] `api:sync` from backend `6d7d315` (K5 merged); `identity` block, `needs_review_count` / `stuck_count`, `expected_status`, `identity-reset`
  - [x] Queue: chips Everyone / Identity needs review / stuck / failed (URL `identity=`), badges from the response counts, kept while another filter loads
  - [x] Detail Identity card: status, review reason in words, attempts used of max, attempts newest first (scores with pass mark, name / DOB match, ID type, reason codes in words, provider reference), link to the other caregiver
  - [x] Mark verified / Mark failed with required notes and `expected_status`; `IDENTITY_CASE_CHANGED` reloads and says so; Allow another attempt (only when `can_reset`, confirm + notes), `IDENTITY_RESET_NOT_ALLOWED` handled
  - [x] Read = `caregivers.read`, decide / reset = `caregivers.approve`
  - [ ] Live browser pass against a local backend; Playwright flow for review and reset
- [ ] K8 Device pass against sandbox keys (and one live-key check)

## Patient app (moved into the monorepo as `apps/patient`; plan from the 2026-11-07 audit, ledger `LEDGER-patient-audit.md` §5)
Owner decisions (2026-11-07): move the old app into the monorepo on SDK 57, copied without git history, using the generated `packages/api-client`; v1 sign-in is email + password only; WhatsApp parked (the app sits beside it later); in-app chat IN; patient wallet HIDDEN (card per booking via Paystack); FallGuard IN; nutritionist, physio, prescriptions, video call, AI note taker, ratings hidden or deferred. Screen map of the 51 owner designs: `LEDGER-patient-screens.md` (outside the repo).
- [x] P0 Decisions: repo move, v1 scope, sign-in (2026-11-07)
- [x] P1a Foundation shell (2026-11-07, branch `feature/patient-app-foundation`, see docs/sop/2026-11-07-patient-app-foundation.md; Jest only, **not device-verified**)
  - [x] `apps/patient` on Expo SDK 57 / RN 0.86 (same versions as the caregiver app), app identity "Oakly Health", slug `oakly-patient`, `com.oakly.oaklypatient`, scheme `oaklypatient`
  - [x] Secure-store session, single-flight refresh (a 401 on the refresh call = logout), React Query client, typed api-client with `EXPO_PUBLIC_API_URL`
  - [x] Auth gate (loading / error / signed out / wrong account / verify email placeholder / app), Login (email + password), placeholder Home from `/auth/me`, Logout clearing keychain and query cache
  - [x] RNTL tests: gate table, session state machine, App boot / login / wrong account / logout, refresh failure through the real client
  - [x] No MMKV, no hard-coded key, no `android/`, no keystore, no `.env`; CI covers the new app through `pnpm -r`
  - [ ] Device pass (iOS and Android) of login / home / logout
- [x] P1b Port the UI kit, navigation and the v1 screens (2026-11-07, branch `feature/patient-ui-port-auth`, see docs/sop/2026-11-07-patient-app-ui-port-and-auth.md; Jest only, **not device-verified** at the time; merged as #23; walked in the 2026-12-02 patient simulator pass, #100)
  - [x] UI kit on the caregiver tokens and type scale; stack + custom floating tab bar (Home, Booking, Vitals, Fall); one route list pinned by a test, nothing out of v1 reachable
  - [x] Screens: intro, auth (6), home, notifications, bookings tabs, booking details with the **visit code**, cancel with the fee tier shown first, booking steps 1 and 2 and summary, payment result, track, chat, vitals (tiles, entry, detail, history, who can see), FallGuard (intro, one generic question screen, result), profile (menu, edit, contact, account and data)
  - [x] Design mistakes fixed (units, typos, currency, no scores, no Critical chips); dead code not carried (24 FallGuard files, wallet, prescriptions, call, AI note taker)
  - [x] Every screen reads one `useXxx` hook over sample data and draws a "shows sample information" notice; the wiring slices below delete the notice
  - [x] Still to wire, per slice: booking, vitals, FallGuard, notifications, profile and tracking + chat are wired (below)
  - [ ] Device pass: layouts, fonts, the keyboard helpers on a phone, intro slides
- [ ] P2 Security: archive the old repo and rotate the old upload key (owner: was `com.oakly.oaklypatient` ever published, is the old repo public?); full logout also unregisters push
- [ ] P3 Auth correctness (partly done 2026-11-07, same branch and SOP as P1b; Jest only, **not device-verified**)
  - [x] Register (email path; the backend's real 400 duplicate-email and 422 messages), verify email with the 5-digit code (auto-submit, 400 shown, boxes clear), resend with a 30 s cooldown and a `Retry-After` path, unverified login lands on the verify step, forgot password (same 200 for any email), delete account with the backend's 409 text
  - [x] Reset password by the emailed 5-digit code (2026-11-07, branch `feature/apps-reset-by-code`, see docs/sop/2026-11-07-apps-reset-password-by-code.md; Jest only, **not device-verified**): `resetPassword({ email, code, newPassword })` against backend #42, 5-box code UI, Resend with a 60 s cooldown, plain sentences read from `detail.code` (`invalid_or_expired_code`, `weak_password`, `too_many_attempts` with and without `Retry-After`), "signed out on your other devices" on success
  - [ ] Walk reset on a device against a real mailbox (the backend's mail transport was faked in its captures) in the patient device pass
  - [x] Change password screen; profile edit refetches `/auth/me` (2026-11-07, branch `feature/patient-wiring-b`)
  - [ ] Deep link scheme for the emailed link
  - [ ] Live capture of register / verify / resend / forgot / delete against the running backend (owed; the FE guide rule), device pass
- [ ] P4-BE Backend: `GET cancel-terms` + `POST cancel` with fee tiers, cancel/refund state on the booking, FE guide with live captures
- [x] P5 Booking on the real backend (2026-11-07, branch `feature/patient-booking`, stacked on #23, see docs/sop/2026-11-07-patient-booking-wiring-and-device-proof.md; **proved on the iOS simulator** against a scratch backend with a fake Paystack, ledger `LEDGER-device-patient-booking.md`; merged as #25)
  - [x] Preview price (backend only), create with the phone's location, language / gender in the special instructions, chip date and time
  - [x] Paystack checkout in the system browser, capped backend confirm, "Payment not confirmed yet", Pay now (in memory)
  - [x] List and detail: every status and `dispatch_state`, caregiver first name, visit code (20 s refresh while open and active), Pay now for an unpaid booking
  - [x] Cancel: terms first, `accepted_fee_kobo`, `terms_changed`, every `detail.code` in a sentence, refund summary from the booking; no wallet wording
  - [x] One error place: "Can't reach Oakly" only for a request that never completed (copy of the #22 classifier)
  - [x] `ios-debug.sh --app patient`
  - [x] **Pay now after an app restart** (2026-11-07, branch `feature/patient-wiring-c`, see docs/sop/2026-11-07-patient-wiring-c-fallguard-paylink-vitals-access-profile.md; Jest only, **not device-verified**): `POST /booking/{id}/payment-link` when this phone has no checkout URL, in-app browser flow unchanged; already-paid is confirmed, cancelled / expired / not payable say why, 503s say "try again"; `booking_settings_not_configured` 503 in plain words
  - [ ] **Backend: store the Paystack URL at create** (a real Paystack may refuse the repeated reference, so the new route can answer 503 `payment_link_unavailable` for every booking `/create` already started; the app then says try again / contact support), **coordinates from the address** (the phone's location is used today), caregiver phone in the booking
  - [ ] Show the time left from `payment_expires_at` on Pay now (guide section 10.4 item 2; the app only reacts to `payment_window_expired` today)
  - [ ] Not run: physical phone, Android, live Paystack
- [x] P6 Vitals wired (2026-11-07, branch `feature/patient-wiring-b`, see docs/sop/2026-11-07-patient-app-wiring-b-notifications-profile-vitals-fallguard.md; Jest + live captures, **not device-verified**)
  - [x] Readings, add reading and history for BP, glucose (random / fasting / after meal), heart rate, temperature, respiratory, sleep (bed and wake times); the patient id, not the user id; caregiver-app vocabulary (`sleep_duration`); client validation (300/20 refused; the server accepts it)
  - [x] **P6-BE merged (backend #43)**: server-side vitals validation (the client ranges stay as a first check); caregiver access grant / revoke / list fixed. **"Who can see my vitals" is enabled** (2026-11-07, branch `feature/patient-wiring-c`, Jest only, **not device-verified**): list of active grants, confirm before sharing, "Stop sharing", candidates are the caregivers on the patient's own bookings
  - [ ] Insights shape and report download not in v1
  - [x] Profile name and phone **persist for real** (backend #43): the "not saved" workaround is gone; the server's 422 / 409 sentences show under the field (branch `feature/patient-wiring-c`, Jest only, **not device-verified**)
- [x] P7 FallGuard wired (same branch and SOP): the real 24 questions, submit, server total and AI text only when present, no per-option scores shown
  - [x] **P7-BE merged (backend #44)**: the server scores; the app no longer sends a `score`, reads the four 422 codes (`fallguard_no_answers`, `_duplicate_question`, `_unknown_question`, `_invalid_option`) and reloads the questions when the questionnaire changed (branch `feature/patient-wiring-c`, Jest only, **not device-verified**)
  - [ ] History screen is an open owner question
- [x] P8 Notifications wired (same branch and SOP; needs backend PR #40 for the routes): feed with paging, unread badge on the bell, mark read, read all, tap opens the booking, push registration that skips quietly without an EAS project id, token forgotten on log out and delete
  - [ ] Owner: `eas init` for the patient app, APNs / FCM keys; then a push test on a phone (real push, banner and tap not verified); rebuild the dev build (new native module `expo-notifications`)
- [x] Profile wired (same branch and SOP): edit profile (re-reads `/auth/me`, keeps `user.patient`), change password (400 codes, 429 countdown, new token pair stored), FAQs and About open oaklycare.com (in the in-app browser since polish 1b); Terms / Privacy rows were hidden until URLs were known (now added, see "Terms and Privacy links" below)
  - [ ] **Backend: `PUT /auth/profile` does not save name or phone (live capture), and cannot clear a field**; the app says so instead of "updated"
- [x] P9 Live tracking and chat wired (2026-11-07, branch `feature/patient-tracking-chat`, see docs/sop/2026-11-07-patient-tracking-and-chat.md; **proved on the iOS simulator**, ledger `LEDGER-device-patient-tracking-chat.md`; merged as #31)
  - [x] Tracking as text, polled every 15 s while the screen is in front and the caregiver is accepted / on the way: distance, estimated arrival (on the way only), "Updated ... ago", out-of-date warning from 5 min, "Location not shared yet" (404), nothing when closed (409), "Open in Maps" (Apple Maps on iOS, Google Maps link elsewhere)
  - [x] Chat: the real conversation (5 s poll while open), send with the words given back and a reason when it fails, empty state, 1,000-character cap, no sample notice anywhere
  - [x] Fixtures are 21 live captures (`__tests__/fixtures/live/63-83`, `scripts/capture-tracking-chat.mjs`); sample plumbing (`hooks/fixture.ts`, `fixtures/bookings.ts`) deleted
  - [ ] **No in-app map** (needs a native module and a Google Maps key, owner has none) and **no WebSocket** (polling is enough at this scale; `/booking/ws/patient/tracking` is documented in the SOP); a chat push or unread badge has no backend support yet
  - [ ] Not run: Android, a physical phone, a real caregiver phone feeding positions
- [x] **Device pass 1 of the patient app** (2026-11-07 night, branch `fix/patient-device-pass-1`, see docs/sop/2026-11-08-patient-device-pass-1.md; ledger `LEDGER-device-patient-pass-1.md`; **walked on the iOS simulator**, merged as #37): sign-up, verify, log-in, reset by code, booking with the backend price, Paystack in the in-app browser, Pay now after a restart, visit code, tracking states, chat, cancel with refund, notifications, profile, change password, six vitals, vitals sharing, FallGuard (server scored), log-out all pass; no screen shows sample data. Three fixes (booking screens follow the booking; Go key logs in; code boxes keep the keyboard); 20 findings, 17 open
  - [ ] Real phone + Release build + Android + live Paystack page + push (keystroke loss P1-04, strong-password sheet, first-tap drops)
  - [ ] Test-backend readiness: SMTP, worker, pricing row, FallGuard seed, Gemini key (P1-05, P1-06)
  - [x] **Polish pass 1b** (2026-11-08, branch `fix/patient-polish-pass-1b`, see docs/sop/2026-11-08-patient-polish-1b.md; Jest only, **not device-verified** at the time; merged as #40; walked in the 2026-12-02 patient simulator pass, #100): P1-07 past chips disabled, P1-08 cancelled booking shows refund state and no Chat, P1-09 log-out confirm, P1-11 bottom room and onboarding edge, P1-12 app dialog for "Password changed", P1-13 caregiver as first name + last initial on the sharing screen, P1-14 FAQ and About in the in-app browser, P1-05 FallGuard fallback wording, P1-18 `SampleNotice` removed
  - [ ] P1-04 keystroke loss: code audited and sound, regression test added; **still to confirm on a real phone with a Release build**; look at the layout items (P1-11) on a screen
- [ ] P10-P12 Nutritionist / physio, wallet / support, prescriptions / video call / AI note taker / ratings / care-plan view: hidden or deferred per the owner's v1 scope
- [ ] P13 Tests per slice, device pass, EAS builds, TestFlight / Play internal track (owner: Apple / Google accounts)
- [x] **Patient visual pass on the simulator** (2026-11-24, branch `fix/patient-visual-parity`, see docs/sop/2026-11-24-patient-visual-parity.md and `ledgers/SIM-patient-visual.md`; iOS simulator only, **not seen on Android or a real phone**): Vitals, FallGuard, Profile and the sheets/dialogs fixed against the Figma frames (dimmed strips, smooth chart, double top inset, clipped initials); onboarding slides 2-4, sign-up/recovery, booking step 2/summary, payments and the tracking page not re-seen in this pass
- [ ] Theme aligned to the designs (primary about `#3D8082`, coral about `#EB695A`; the shell still carries the caregiver tokens; owner to confirm, see `LEDGER-patient-screens.md` §6 Q4)
- [ ] Extract shared auth / theme / ui package (the shell was copied from the caregiver app on purpose; two copies of `session.ts`, `errors.ts`, theme and ui primitives now exist)
- [ ] Production font licence check for GT Walsheim Pro (the files were copied from the caregiver app)

## Terms and Privacy links (both mobile apps)
- [x] Real Terms (`https://www.oaklycare.com/terms`) and Privacy (`https://www.oaklycare.com/privacy`) URLs in config (`TERMS_URL`, `PRIVACY_URL`); every Terms / Privacy mention on caregiver sign-up, consent screen, identity consent block and patient sign-up opens in the in-app browser; patient Profile gets Terms of Service and Privacy Policy rows; a failed open shows the app's own error (2026-11-08, branch `feat/terms-privacy-links`, **not pushed, Jest-verified only, not device-verified**; see docs/sop/2026-11-08-terms-privacy-links.md). No consent word or `CONSENT_TEXT_VERSION` changed; admin untouched
- [ ] **Counsel still has to sign off the consent wording** (identity consent design 10.2 and the background-check consent)
- [ ] Look at the links on a device (wrapping inside the sign-up sentence, tap size, in-app browser close button)
- [ ] Owner: Cookies Policy URL (or drop the mention; it is not tappable today); optional Terms/Privacy rows in the caregiver Profile

## Caregiver Chats tab (2026-11-24)
- [x] Chats as the 3rd bottom tab (Home, Bookings, Chats, Vitals) from `GET /api/v1/caregiver/chats` (backend PR #77): header and search, avatar row, conversation rows with last message and time, pull to refresh, loading / error / empty states, opens the existing chat ([SOP](../sop/2026-11-24-caregiver-chats-tab.md)); branch `feat/caregiver-chats-tab`, depends on backend #77, not merged, not device-verified
- [ ] Not built: "Oakly Admin" support conversation, filter button, unread badge (the server records no read state), photos in the avatars; Learn stays off
- [x] **Final visual pass** (2026-11-24, branch `fix/final-visual-pass`, [SOP](../sop/2026-11-24-final-visual-pass.md), ledger `ledgers/SIM-final.md`; iOS simulator only, **not seen on Android or a real phone, real Paystack not exercised**): Payment Details button pinned, booking titles/summary rhythm, payment success position and green, Home tile ring, caregiver Login wording (email only), setup step 2 heading, Chats header; setup step 2 resume, Chats empty/search states and patient Profile not re-seen

## Caregiver field-test gaps (2026-11-25)
- [x] `+234` pre-filled phone fields (Edit Profile phone and emergency phone, setup step 1), E.164 normalised; Full Name locked after identity verification; Chats photos (`patient_photo_url`, optional) in list, strip and chat header; Android chat keyboard fix; `chat_message` push tap opens the chat; shared `BottomCta` gap (branch `fix/caregiver-field-gaps`, [SOP](../sop/2026-11-25-caregiver-field-gaps.md); Jest, tsc and lint only, **not seen on the simulator or any device**)
- [ ] Look at it on a real Android phone and the iOS simulator
- [ ] Server-side lock of `full_name` after verification; backend `patient_photo_url` and `chat_message` push

## Caregiver typed visit-note entry UX (2026-11-25)
- [x] Labelled, outlined Title and Note fields (shared `Input`, placeholders "Note title" / "Write your note here"), multiline body min 140 / max 200 pt, "Save Note" pinned above the keyboard with the shared bottom gap, form scrolled into view on focus; AI Notetaker block and Voice notes list unchanged (branch `fix/caregiver-notes-entry-ux`, [SOP](../sop/2026-11-25-caregiver-notes-entry-ux.md); Jest, tsc, lint; **seen on the iOS simulator, Android not seen**)
- [ ] Deferred: a time window and length cap for typed notes (backend has none today), per-field inline errors

## Chat and visit notes close after the visit; stale-location nudge (2026-11-25, both apps)
- [x] `@oakly/api-client`: `chat_open` / `chat_closes_at` / `notes_*` from backend #81, shared `chatWindow` / `notesWindow` and the `chat_closed` / `visit_not_active` / `not_found` codes, with node tests
- [x] Patient chat and caregiver chat room: closed line in place of the composer (visit over / booking cancelled), "You can chat until ..." hint, a racing 409 closes the screen with no toast; caregiver Chats list "Closed" label
- [x] Caregiver notes screen: closed banner and no entry forms, "You can add notes until ..." after completion, 409 on save keeps the typed note, 404 / expired read shows "These notes are no longer available."
- [x] `location_stale` push: tap opens Home and sends one position; a push with the app open does the same, no banner
- [x] **Seen on the iOS simulator** (fake API answering with the backend's captures): every state above except the notification tap and the cancelled-booking line; branch `feature/apps-post-visit-windows` ([SOP](../sop/2026-11-25-apps-post-visit-windows.md), ledger `ledgers/LEDGER-apps-windows-ui.md`)
- [ ] **Not seen:** Android, a real phone, a real notification tap (Jest only)
- [ ] Merge after the owner's "merge #N" with CI green; backend #81 is already on `develop`

## Patient reschedule: screens (2026-11-29)
- [x] Patient app: **Reschedule** on the booking detail only when the server says so (`can_reschedule`), with the free reschedules left; reschedule dialog (`RescheduleBooking`): picker bounded by the server's window, price at the new time shown BEFORE confirming (lower price: "refunded after your visit"), caregiver-release notice, success state, every server error in plain words, `request_id` and a UTC `Z` time sent, `accepted_total_kobo` echoed ([SOP](../sop/2026-11-29-reschedule-screens.md); backend Theoakshealthcare/backend#87, #89)
- [x] Patient app: when the option is not offered (inside the window, or the free reschedules used) the detail says "Need a different time?" and opens Contact support instead of failing
- [x] Admin console: booking detail "Reschedules" card (old and new time, quoted price, credit for the newest row only, `superseded`, who, when) and the "refund required" note links to the refund queue
- [x] Caregiver app: `booking_rescheduled` push (tap opens the bookings list, foreground refreshes home, schedule and notices), and the "Visit rescheduled" notice opens the bookings list, never a stale offer
- [x] `packages/api-client` regenerated from backend `oakly/feature/booking-reschedule-fixes` (#89); **re-run `pnpm api:sync` from `develop` once #89 has merged** (the schema also moved for FallGuard v2, see the SOP)
- [ ] **Not seen on a simulator or phone**: the calendar sheet, the dialogs and the push taps are covered by Jest only. A real device is needed for push delivery and the visual pass
- [ ] Admin console has no form for the three reschedule settings (`reschedule_free_hours`, `reschedule_max_free`, `reschedule_max_days_ahead`); the backend `GET/PATCH /admin/booking-policy` carries them

## Patient: move one visit of a recurring booking (2026-12-01; backend Theoakshealthcare/backend#104)
- [x] Patient app: series card on the booking detail ("Visit N of M", View visit days); Visit days sheet; Reschedule this visit (only that visit moves, price unchanged, caregiver stays) ([SOP](../sop/2026-12-01-series-reschedule-app.md))
- [x] Caregiver app: `booking_visit_day_rescheduled` push (quiet refresh, tap opens bookings) and the "Visit day moved" notice opens the job
- [x] `packages/api-client` regenerated from backend `feature/series-reschedule`; **re-run `pnpm api:sync` from `develop` after #104 merges**
- [x] **Seen on the iOS simulator** against the central backend stack: every patient screen above, the refusal of a time the caregiver cannot make, the 12 hour wall, the renumbering after a move (`docs/captures/series-reschedule/`)
- [x] Shared fixes found there: overlay dim strips stayed white when one dialog replaced another; tall centre dialogs ran past the screen edges
- [ ] Not seen: Android, a real phone, a real push, the caregiver app on a simulator, the limit-reached refusal
- [ ] Follow-ups: hide or reword Cancel for a series (the server refuses it); the existing Reschedule dialog's truncated button labels; admin console label for a series' day moves

## Patient booking form: owner's phone-test feedback (2026-11-29)
- [x] "What Assistance Do You Need?" multi-select (chips, count, checkable rows, Done); "Common Conditions" multi-select with exclusive "None"; "Other" keeps its typed answer; sent joined with ", " (branch `feature/patient-booking-form`, [SOP](../sop/2026-11-29-patient-booking-form-feedback.md); Jest, tsc, lint)
- [x] Summary: one "Booking fee" (service + platform fee) and "Total" replace "Estimated Cost" / "Service fee" / "Platform fee" (presentation only, backend pricing untouched); notes placeholder "Any note the care provider should note?"
- [x] "Live-in" at the end of Duration (server-configured length, default 24 h, price derived by the backend; needs backend PR #91 `feature/live-in-duration`; Jest only)
- [ ] **Visual pass pending** (simulator not run for this change); not seen on Android or a phone
- [ ] Owner decisions: the real Live-in answer (length per day, day or week price, caregiver payout) and which services beyond Nurse to offer; see the SOP's follow-ups and the session notes
- [ ] Remaining "Platform fee" wording to decide: WhatsApp quote copy, admin booking detail

## Caregiver: recurring visits (2026-11-30; backend slice 4a-pre, migration 0041)
- [x] Offer card says "N visit days, X h each"; Home and booking cards say "Day N of M" ([SOP](../sop/2026-11-30-recurring-visits-caregiver-app.md))
- [x] Visit steps send the current day as a staleness guard; after a day that is not the last, a "Day N done, next visit ..." page; the last day uses the ordinary clocked-out page
- [x] Refusal codes `visit_day_*` mapped by code
- [x] Jest on the new model and the screen; existing suites unchanged and green; tsc and ESLint clean
- [ ] Device pass (nothing creates a series yet, so it needs a seeded series)
- [ ] Series drop-out wording and button; per-day schedule list; ~~patient app hides Cancel for a series~~ (done 2026-12-02, [sim pass SP-01](../sop/2026-12-02-sim-pass-patient.md)); admin console day list

## Caregiver: held payout account on the wallet (2026-12-01; needs backend `feature/bank-decision-notifications`)
- [x] Wallet banner for a held payout account (`pending` = being checked, `rejected` = not accepted, add an account in your own name) with the money waiting ([SOP](../sop/2026-12-01-held-payout-wallet.md))
- [x] Bank account screen: rejected notice and button say "Add an account in your own name"
- [x] Decision push (`bank_account_approved` / `bank_account_rejected`) refreshes the wallet and bank account; a tap opens the bank screen (Jest on the backend's captured pushes)
- [x] `packages/api-client` regenerated from the backend branch
- [x] Simulator pass: matched, pending, rejected, approved on iPhone 17 Pro; rejected wallet on iPhone 16e and 17 Pro Max (`docs/captures/held-payout/`)
- [ ] A tap on a real OS notification and a real device push (not possible on the simulator without notification permission)
- [ ] Android

## Caregiver app: simulator pass (2026-12-02, branch `fix/caregiver-sim-pass-1`)
- [x] Every caregiver screen walked on iPhone 17 Pro (code-default flags) and the main ones on iPhone 16e (APK `preview` flags: KYC api, voice notes live) against a local API with seeded data ([SOP](../sop/2026-12-02-sim-pass-caregiver.md), screenshots `docs/captures/sim-pass-caregiver/`); no screen broken, no sample data
- [x] Fixed: accept refusals show the server's reason (not "not approved"), series earning says how many days it covers (card and Job Details), Home availability switch looks on when on (iOS), select sheets clear the home indicator in brand teal, earnings list does not repeat the visit code, three copy slips
- [x] Owner decisions 2026-12-02: CG-J, CG-Q, CG-X built (see "Sim-pass decisions" below); the `preview` profile keeps `VOICE_NOTES=live`
- [ ] Consent page wording (CG-H): legal, open
- [x] Backend: CG-AB and CG-N fixed in backend#118
- [ ] Not verified: real Paystack, real push, Dojah's hosted page, voice recording, Android, VoiceOver, a real phone, a 375 pt phone, legal pages (DNS down)

## Caregiver app: simulator pass 2 (2026-12-03, branch `fix/sim-pass-2-caregiver`, [SOP](../sop/2026-12-03-sim-pass-2-caregiver.md))
- [x] Walked on iPhone 17 Pro and a 375 pt phone against the merged code (backend `c5e4a35`, monorepo `e2a9282`): package slot, series offer and reschedule notice, held-payout wallet, PDF payslip, voice notes off and live, CG-J, clinician FallGuard, care plan from a template, chat window, forgot / reset / change password, Edit Profile, series-day clock-out, leftovers CG-A/B/C/G/K; 96 screenshots, **no High**
- [x] Fixed: CG-R (placeholder letter spacing; Jest test)
- [ ] Backend M-1: drop the sibling package slot from the bookings list and notifications (CG-N was fixed on Home only)
- [ ] Backend M-2: `actual_start_time` in `BookingResponse` and `visit_day` (clock-out timer and the short-visit warning are missing after a reload)
- [ ] Low: payslip PDF repeats the visit code (L-2), "Visit day moved" names nothing (L-5), L-7; L-1, L-3, L-4, L-6, L-8 and I-1 fixed (see "App fixes before the first test APK")
- [ ] **Android: not run** (the owner said not to launch the emulator); push and push taps, photo and licence upload, Gemini and the microphone are not seen on a simulator

## Patient app: simulator pass (2026-12-02, branch `fix/patient-sim-pass-1`)
- [x] Every patient screen walked on iPhone 17 Pro and the main ones on iPhone 16e against a local API with seeded data ([SOP](sop/2026-12-02-sim-pass-patient.md), screenshots `docs/captures/sim-pass-patient/`); no screen broken, no sample data
- [x] Fixed: no Cancel on a recurring booking (Contact support instead), package visit shows no ₦0 amount, package checkout says when details are missing, Contact Us capital, Urgent / report screens colour the status bar strips, whole-booking reschedule buttons visible
- [x] Owner decisions 2026-12-02: SP-07, SP-08 (interim wording, pending legal), SP-09, SP-10 to SP-12, SP-14 to SP-16, SP-18 built (see "Sim-pass decisions" below); SP-17 closed (not a bug)
- [ ] Open: SP-13 (FallGuard clinical content), SP-19 (support e-mail)
- [ ] Not verified: real Paystack, real push, Android, VoiceOver, a real phone, a 375 pt phone, FallGuard Part B/C and submit through the app, package payment return screen

## Sim-pass decisions (2026-12-02, branch `fix/sim-pass-decisions-apps`; backend Theoakshealthcare/backend#118; [SOP](../sop/2026-12-02-sim-pass-decisions-apps.md))
- [x] Patient: SP-08 Delete Account interim wording (pending legal), SP-09 no-caregiver card (Contact support, Cancel for a full refund), SP-10 "Create Account" terms line, SP-11 "Send Recovery Code", SP-12 one date format, SP-14 date of birth judged when complete, SP-15 dated report file, SP-16 "No notes yet"
- [x] Caregiver: CG-J licence before Save + upload on the status screen, CG-Q "Visit notes" without a mic when voice notes are off, CG-X server PDF payslip and honest "Ready" page, SP-07 clinician sees the score
- [x] Admin: ADM-12 pending offer on staffing, order slots and unmatched; refund detail handles a package-order refund (no booking)
- [ ] Owner: ADM-11 `payments.read` / `caregivers.read` for the analyst after PII masking; SP-08 legal approval and a purge job
