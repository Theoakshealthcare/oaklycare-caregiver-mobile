# SOP: care package renewal and cancel screens (patient app, admin console) (2026-12-02)

| | |
|---|---|
| **What shipped** | Patient: a renewal card on My package, a cancel screen with the server's refund preview, a Cancellation section with the refund status, and the package notices that open the package. Admin: a package refund in the EXISTING refund queue (list, detail, approve), and a read-only Cancellation section on the package order page. Branch `feature/package-renew-cancel-screens`. |
| **Why** | Backend #115 (renewal, slice 7) and #116 (cancel and refund, slice 8) are merged on `develop`. They had no screens, and the admin refund detail would have crashed on a package refund (it read `booking.*` unguarded; a package refund has `booking: null`). |
| **Needs** | Backend `develop` with migrations `0050` and `0051` (#115, #116). The api-client is regenerated from it (`OAKLY_BACKEND_DIR=../backend pnpm api:sync`). |
| **Contract** | `backend/docs/fe-integration-guide-patient-care-package-renewal.md` and `...-cancel.md`. The tests use the backend's own live captures, copied as `apps/patient/test-utils/captures/pr-*` (renewal) and `pc-*` (cancel), and `apps/admin/src/test/*-fixtures.ts`. Only dates are moved in the tests. |

## What the patient sees

| State of the running package (`renewalState`) | My package shows |
|---|---|
| Before the window (`renewal_opens_on`) | Nothing new. |
| A renewal waiting for payment | **Time to renew**: "Your package ends on D. Renew to carry on from D+1 with no gap." The next term and dates, the total, the last day to pay (Lagos), the price change from the renewal's own `renewal_of` ("The monthly price has gone up by ₦10,000 since you last paid.") and "Nothing is charged unless you pay. If you don't, your package simply ends on D." **Renew and pay** opens the payment screen on the RENEWAL order, which uses that order's own link. |
| The renewal is paid | **Renewed**: the next term's dates and **See your next term**. |
| The renewal ran out unpaid, the old term not over | **Your renewal was not paid in time**: **Renew** sends the same package again (`POST /packages/orders` with `renews_order_id`); the new renewal then shows with its price BEFORE paying. A refusal shows the server's sentence. |
| Inside the window, no renewal (plan withdrawn) | **This package can't be renewed as it is** with **Start a new package**. |
| The renewal order itself | A "Renewal" section: which order it continues, "the day after your current package ends", and the price change. |

| Cancel | |
|---|---|
| **Cancel package** (red outline) | On a paid or unpaid running package with no cancellation. |
| Cancel screen | The server's preview: its message, then for a paid package "What happens": care ends, months used, months cancelled, you paid, unused months, the upfront discount that no longer applies, any earlier refund, the **suggested** refund, and that Oakly reviews it (may approve less, never more), it goes back to the card, banks take days, the started month is not refunded. An unpaid package: "nothing is charged or refunded". An optional reason (500 characters). **Cancel package** opens a confirm dialog ("Your care continues until D. Oakly will review your refund..."); **Keep my package** goes back. |
| Can't cancel | `can_cancel: false`: the server's `blocked_message` and a back button. |
| Refused | The server's sentence; `renewal_paid` adds **Open the renewal**. |
| After the cancel | Back on My package at once (the cancel answer is the order): a **Cancellation** section: care continues until D (or ended), when and whether Oakly cancelled, the reason, and the refund line: "We are reviewing your refund." / "on its way" / "We need your bank details" / "Refunded ₦X to the card you paid with." (only on `succeeded`) / "contact Oakly support"; the suggested amount says "(Oakly approves the amount)". No cancel button and no renewal card afterwards. |
| Notices | A feed row or push about a package (`target: package_order`, or the renewal push's `type` + `order_id` with no target) opens that package. |

## What the admin sees

| Page | Change |
|---|---|
| Refunds list | A package refund row reads "Package PKG-…" and links to the package order page (the column is "Booking or package"). |
| Refund detail | "Refund for package PKG-…", an **Order** section (plan, status, term, months used, care ends, cancelled by, reason, paid, committed, still refundable, Paystack fee, months a carer worked), the backend's note and reason for the suggestion. No caregiver take-back. Approve, reject and the "you raised this refund" refusal are the existing flow. |
| Package order | A read-only **Cancellation** section (when, who, reason, care ends, refund status and amounts). No admin cancel button (not in scope; the backend has it). |

## How

| Decision | Why / alternative rejected |
|---|---|
| The renewal state is read from the order the screen already loads (`renewal`, `renewal_opens_on`, `ends_on`); only the pay-by time and "today in Lagos" use the clock. | The guide says no polling is needed; the feed and push say when a renewal appears. |
| The price change comes from the renewal order's `renewal_of` (one more read of that order), not from comparing totals on the phone. | The guide: compare monthly totals, and the server already does; terms can differ. |
| "Renew" after an unpaid renewal re-sends the same package and stays on the screen. | The patient sees the new price before paying. Changing tier or term at renewal (the checkout with `renews_order_id`) is a follow-up. |
| The cancel answer's `order` is written into the cache before going back. | My package shows the cancellation at once, with no second read. |
| The care-team test's "no cancel button" check now excludes the package-wide "Cancel package". | The care team still offers no refund or cancel of its own. |
| Admin: `booking` is nullable everywhere it was read; the take-back section and option are skipped for a package. | The backend refuses take-back for a package (422). |
| The regenerated schema renamed `CancelIn` to `app__schemas__admin_booking__CancelIn` (two schemas share the name now); `apps/admin/src/lib/bookings.ts` follows. | Generated file, never hand-edited. |

## What's involved

| Area | Files |
|---|---|
| api-client | `packages/api-client/openapi.json`, `src/schema.d.ts` (generated) |
| Patient domain and data | `src/domain/packageLifecycle.ts` (new), `src/domain/notifications.ts`, `src/services/packageOrders.service.ts`, `src/hooks/usePackageOrders.ts` |
| Patient screens | `src/components/packages/RenewalCard.tsx`, `CancellationSection.tsx` (new), `src/screens/packages/PackageCancel.tsx` (new), `PackageOrder.tsx`, `src/screens/home/Notifications.tsx`, `src/push/native.ts`, `src/navigation/routes.ts`, `Navigations.tsx` |
| Admin | `src/lib/refunds.ts`, `src/lib/bookings.ts`, `queues/refunds/refunds-list.tsx`, `refund-detail.tsx`, `components/refund-actions.tsx`, `packages/orders/order-detail.tsx` |
| Tests | `apps/patient/__tests__/packageRenewCancel.test.tsx` (15), `careTeamScreen.test.tsx`; admin `refunds-list.test.tsx`, `refund-detail.test.tsx`, `packages.test.tsx` |

## Verification

| Check | Result |
|---|---|
| Patient Jest | `packageRenewCancel` (18), `careTeamScreen`, `myPackages`, `notifications`, `push`, `packageOrdersDomain`; after the `Input` change also `fallguard`, `bookingFlows`, `trackingChat`: all pass. |
| Admin Vitest | the touched refund, package and booking-actions files: 110 passed. |
| Typecheck, lint | `pnpm typecheck` (all apps) clean; eslint clean on every touched patient file; `pnpm --filter admin lint` clean. |
| Simulator (iPhone 17 Pro, iOS 26.2) | Against a local API (backend `develop` `682c6d3`, scratch DB seeded by the backend's own `capture_care_package_renewal` and `_cancel` scripts, fake Paystack). **Simulated:** one order's dates were moved into its renewal window with a DB update (as the backend capture does). Walked: the renewal notices open the package (`01`); an expired renewal points back to its package (`03`); Renew again makes a new renewal live and the card shows the next term, total, last day to pay, price line and "nothing is charged" (`04`, `05`); Renewed (`06`); the cancel preview of a not-yet-started package (`08`), reason typed (`09`), confirm dialog (`10`), cancelled with "We are reviewing your refund" (`12`); after the admin approval, "Your refund is on its way" with the approved amount (`13`). |
| Admin console (Playwright, 1440 px and 820 px) | Signed in as Finance and Super Admin (placeholder admins; MFA codes served to the browser by a local helper, never printed). The patient's refund is in the existing queue as "Package PKG-…" (`20`); the detail shows the Order section and the existing Finance limit (₦170,000 needs a Super Admin) (`21`); the Super Admin's approve dialog has no take-back (`22`); approved to the original payment method (`23`); the order page's Cancellation section (`24`); no horizontal overflow at 820 px (`25`). |
| Found on the simulator, fixed | An expired renewal said "start a new one" (`02`): it now offers "Go to your current package". Before the term starts the preview said "Care ends <today>" and "The month that has started is not refunded" (`07`), the dialog and the Cancellation section said "care continues until <today>" (`11`): all now say care had not started. A multiline field only focused on a tap on its first line: the shared `Input` now fills its box (cancel reason, booking notes, FallGuard text answers). Tests added for each. |
| 375 pt phone (iPhone 13 mini, iOS 26.2) | My packages list (`30`); a cancelled package with "Your refund is on its way" (`31`); Renewed (`32`); the blocked cancel of a package in its last month, with the server's sentence and "Back to my package" (`33`); a renewal order's Renewal section (`34`); the unpaid cancel preview, where a tap in the middle of the reason box now focuses it (`35`); "Keep my package" returns with nothing cancelled; "Time to renew", with the long "Next term" value on one line (`37`). Nothing truncated or overflowing. |
| Found at 375 pt, fixed | The unpaid preview said "nothing is charged" twice (the server's sentence, then the app's own card) (`35`). The app's card now shows only when the server sends no message (`36`, test added). |
| Not seen | "Renew and pay" opening Paystack (the fake hands out a real `checkout.paystack.com` link, not opened); the paid-renewal block (`renewal_paid`) and "can't be renewed as it is" on a device (Jest only); the refund reaching `succeeded` (needs the send job and Paystack's webhook); Android. |

## Follow-ups

- The keyboard covers most of a multiline field near the bottom of a screen (the typed line stays visible); the shared scroll view does not scroll the field up. App-wide, not this change.
- The backend sends `effective_on` = today for a cancel before the term starts; the admin Order section shows it as "Care ends" next to "Months used 0". Consider showing it only when a month was used.
- Renew with another tier or term (the checkout with `renews_order_id`).
- Admin cancel for a patient (`POST /admin/packages/orders/{id}/cancel`) and the manual refund request for a payment after expiry.
- The resolve dialog and the shared refund-rules box still say "booking".
- The backend sends no push or e-mail for the cancel and refund notices yet (backend follow-up).
