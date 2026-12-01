# SOP: patient app care packages, checkout, payment and My packages (PR 2 of 2)

| | |
|---|---|
| **What shipped** | The patient can buy a package: a checkout (the either/or specialist pick, when care starts, where it happens with a saved position, card or bank transfer) that makes the order and opens Paystack; a payment screen that asks the backend until it says paid (capped poll) and never trusts a closed browser; **My packages**, a list of the patient's orders and a detail with status, payment window, what was bought and what was paid; a clean place for the care team and visits. Branch `feature/patient-care-packages-checkout`, stacked on [PR 1](2026-12-01-patient-care-packages-browse.md) (`feature/patient-care-packages-browse`, #90). PR: see the checklist entry |
| **Why** | Backend slice 3 (orders and payment) is merged. PR 1 only browsed and quoted |
| **Backend** | `POST /packages/orders`, `GET /packages/orders[/{id}]`, `POST /packages/orders/{id}/payment-link`, `POST /packages/orders/{id}/verify-payment`. Shapes, codes and error strings are the backend guide's (`fe-integration-guide-patient-care-package-orders.md`, copied from its live captures); the Jest fixtures `apps/patient/test-utils/captures/po-*.json` are those captures |
| **Figma** | **No Figma screen exists.** Checkout reuses `AuthPage`, `Select`, `Input`, `ChipSelect`, `VisitLocationCard`, `PriceSummary` and the Payment Details option rows; the payment result copies the booking "Payment Successful" frame's pieces; My packages and the detail use `Screen`, `Card`, `Chip`, `DetailRow` |
| **Not built (on purpose)** | Slots, visits, a care team, renewal, cancel, refund: the backend has none of it. The detail has **one clean place** for the team and visits (`components/packages/CareTeamSection.tsx`) that today shows only an honest sentence and **no invented data** |

## What the patient sees

| Screen | Route | Content |
|---|---|---|
| Plans (PR 1) | `PackagePlans` | The pinned bar now has "Continue" beside the total, once a plan is picked |
| Checkout | `PackageCheckout` | Package name and term, the price lines (the quote's, Combo says "final price confirmed at checkout"), "Choose your specialist visit" for an either/or Gold (required), "When should care start?" (Tomorrow and the next 13 days), state, city, house address, the location card, "How do you want to pay?" (Card Payment / Bank Transfer, optional), pinned "Pay ₦X" |
| Payment | `PackagePayment` | Opens Paystack in the system browser. States: "Confirming your payment (n of 10)", "Payment Successful. Package Confirmed", "Payment not confirmed yet" (Pay now / Check again / View my package), "We could not start your payment" (Try again), "Payment under review", "This package can't be paid" |
| My packages | `MyPackages` | Newest first: name, status chip, team and term, dates, total, order code, "Pay within N hours" while payable. Empty: "You do not have a care package yet" and "Browse care packages" |
| Detail | `PackageOrder` | Status and what it means; "Pay now" (waiting) or "Start a new package" (expired, cancelled); "What you bought"; "Payment" lines; "Care team and visits"; "Care details" (tasks and conditions by their catalogue labels, address) |
| Home | | A third Quick Service tile, "My Packages" |

## Decisions

| Decision | Why |
|---|---|
| **The app sends what was chosen and `expected_total_kobo`, never a price.** The body has no price, patient, plan or status field (a test pins it) | The server prices again; the expected total only guards against a change |
| **`409 price_changed` is shown before anything is charged**: "The total is now ₦X. Nothing was charged." then "Show the new price" reads the quote again and **makes a new idempotency key** | Backend guide section 2: never silently charge another amount; the same key with another request is `409 idempotency_key_reused` |
| **One idempotency key per checkout** (`usePackageCheckout`), kept for every retry, replaced when the plans screen starts a new checkout or the price changed | A retry or a double tap can never make a second order |
| **A closed browser is never a payment result.** After it closes, or the return link `oaklypatient://payment-complete` opens the app on this screen, the app calls `verify-payment` up to 10 times, 3 s apart (about 30 s); only `paid` / `already_paid` is success | Backend guide section 4 |
| The checkout link is **the order's own `payment_url`**; when it is null (Paystack would not start the payment) "Pay now" asks `payment-link` | Works after an app restart; no in-memory link store like bookings |
| **Auto-open waits for a fresh read of the order** (`isFetchedAfterMount`) | Found on the simulator: opening Pay now from a stale detail opened Paystack for an order that had been paid |
| **Money states, in the app's words** (`domain/packageOrders.ts`): waiting for payment; paid; expired (also when `payment_expires_at` has passed but the sweep has not run); **a charge that matched nothing** and **money after expiry** both read "Payment under review", "Oakly support will contact you", with **no pay button and no refund promise** | Backend guide sections 1, 4 and 5 |
| Either/or pick is required before Pay, and sent as `specialist_choices [{kinds, kind}]` | `choice_required` otherwise |
| Start dates: tomorrow and 13 days after (the backend allows today to 60 days; its default is tomorrow) | The guide asks the app to ask for a date instead of relying on the default |
| The deep link handler (`hooks/usePaymentDeepLink.ts`) treats an open `PackagePayment` screen like an open booking result screen | The return page links without an id today |
| Sign-out clears the checkout form (care address and position) as well as the questionnaire | Security review finding; Jest pins both |
| Shared pieces reused as they are, so their wording is the booking one: the location card says "Visit location" and "caregivers", and the payment option rows say "Card Payment" / "Bank Transfer" | Not changed here (shared with the booking form that another session is editing) |

## What's involved

| Area | Where |
|---|---|
| Domain | `apps/patient/src/domain/packageOrders.ts` (states, request body, dates, labels, error sentences) |
| Data | `src/services/packageOrders.service.ts`, `src/hooks/usePackageOrders.ts`, `usePackagePaymentCheck.ts`, `packageCheckout.ts`, `src/api/keys.ts` |
| Screens | `src/screens/packages/PackageCheckout.tsx`, `PackagePayment.tsx`, `MyPackages.tsx`, `PackageOrder.tsx`; `src/components/packages/CareTeamSection.tsx` |
| Edits to shared code | `PackagePlans.tsx` (Continue), `Home.tsx` (tile), `hooks/usePaymentDeepLink.ts`, `auth/index.ts` (sign-out), `navigation/*` (4 routes; `v1Routes.test.tsx` lists them) |
| Backend / API client | No change (types were regenerated in PR 1) |

## Verification

- **Local fast checks only:** `tsc --noEmit` (patient, caregiver, admin), ESLint, Jest on `packageOrdersDomain` (23), `packageCheckoutFlow` (11), `myPackages` (8), `packagesFlow`, `v1Routes`. CI runs the full suite. The fixtures are the backend's real captures.
- **Simulator (iPhone 17, 402 pt, iOS 26.2, Debug build + Metro, local backend at migration 0043; the 16e was in use by another session):** screenshots `docs/captures/patient-packages/P2-*.png`.

| # | What I did and saw | Result |
|---|---|---|
| 1 | Home shows three Quick Service tiles; "My Packages" with no orders: "You do not have a care package yet" + Browse (`P2-01`, `P2-02`) | PASS |
| 2 | Questionnaire to Carers Gold; the pinned bar shows "Total for 1 month ₦220,000" and "Continue" (`P2-03`) | PASS |
| 3 | Checkout: package, price, "Choose your specialist visit" (Nutritionist / Dietitian, Physiotherapist), start-date chips, "Pay ₦220,000" (`P2-04`, `P2-05`) | PASS |
| 4 | "Pay" with the form empty: "City is required", "House address is required", the location sentence, "State is required"; nothing sent (`P2-06`) | PASS |
| 5 | Typed city and address, chose Lagos from the state sheet, picked Physiotherapist and Card Payment, "Use my current location": the iOS permission dialog, "Location saved" (`P2-07`) | PASS |
| 6 | "Pay ₦220,000": the API log shows `POST /packages/orders` 201; the checkout opens in the system browser on Paystack's own **test-mode** page "Pay NGN 220,000" (`P2-08`). **I did not pay.** | PASS |
| 7 | Closed the browser without paying: "Confirming your payment... (3 of 10)" (`P2-09`), then after the cap "Payment not confirmed yet" with Pay now / Check again / View my package (`P2-10`); nothing marked paid | PASS |
| 8 | View my package: "Waiting for payment", "Pay within 23 hours", what was bought (the physiotherapist pick), price, order code, the Care team and visits sentence (`P2-11`) | PASS |
| 9 | **Settlement was simulated**: `UPDATE care_package_orders` on the local scratch database (status active, paid, paid_at, paid_kobo). Then Pay now → closed the browser → "Payment Successful. Package Confirmed" with the order code and amount (`P2-12`); detail "Paid" with the paid line and the honest next step (`P2-13`); list shows the paid card (`P2-14`) | PASS (settlement itself not exercised, see below) |
| 10 | Simulated by SQL: **expired** (detail "The time to pay... ran out", "Start a new package", no Pay now; `P2-15`) and **a charge that matched nothing** (`refund_required`; "Payment under review", "Oakly support will contact you", no Pay now; `P2-16`) | PASS |
| 11 | iPhone 17 Pro Max (440 pt): Home with three tiles, My packages and the detail (`P2-L1-detail-large.png`) | PASS |

- **Found and fixed while walking:** the empty My packages sentence promised "every weekday" (the hours are not confirmed) and was reworded; the detail's two "Care team" labels read like the placeholder card and became "Includes"; Pay now from a stale detail opened Paystack for a paid order (fixed, see Decisions).

## Not verified (said plainly)

- **A real payment.** The simulator run reached Paystack's **test-mode** checkout page (the local backend was configured with a Paystack test key; I did not set it) and I closed it unpaid. The paid, expired and under-review states were produced by SQL updates on the local scratch database, not by Paystack, a webhook or the worker. The Jest tests drive the same screens with the backend's captured webhook outcomes (`paid`, `amount_mismatch`, `paid_after_expiry`).
- The return link `oaklypatient://payment-complete` on a device (Jest only); the Android Custom Tab path; a price change and an idempotent retry on a device (Jest only); the "bank transfer only" checkout; the Paystack-refuses state on a device (Jest only).
- Checkout and the payment screens on the iPhone 16e and the Pro Max; VoiceOver; large text sizes; a physical phone.
- Combo and the nurse family at checkout on a device (Jest uses the captured nurse quote).

## Operate / roll back

Revert the PR. No backend change, migration or config. Orders already made stay in the backend and are simply not shown by the previous app version.

## Follow-ups

- When staffing ships, fill `CareTeamSection` from the backend (team, visit dates); nothing else on the detail needs to change.
- The return link carries no order id: if the payment screen is not on top when the app is opened by the link, the person lands on Home and sees the result in My packages. A `?order_id=` on the backend's return page would fix it.
- The detail does not refresh by itself while the person watches it; it reads on open.
- The shared location card and payment rows use booking words; a package wording pass needs the owner's copy.
- Renewal, cancel and refund screens follow the backend slices.
