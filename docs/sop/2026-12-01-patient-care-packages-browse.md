# SOP: patient app care packages, browse and quote (PR 1 of 2)

| | |
|---|---|
| **What shipped** | The patient can browse care packages and see a live price: a two-step questionnaire (who the care is for and the tasks, then optional conditions), the plans the backend matched (Carers, Nurses or Combo, each Basic / Gold / Premium), the term with its upfront discount, the extras (add-ons) and a total from `POST /packages/quote`. A "Care Packages" tile on Home opens it. There is **no Buy button yet**: checkout and My package are PR 2 (`feature/patient-care-packages-checkout`). Branch `feature/patient-care-packages-browse`. PR: see the checklist entry |
| **Why** | The backend sells packages (catalogue, quote, orders and payment are merged). The owner's *Care Services Document* replaces "pick a provider category and hours" with a questionnaire that picks the family for the patient |
| **Backend** | Care packages slices 1 and 3 ([design](../../../backend/docs/plans/2026-11-30-care-packages.md), the guide `docs/fe-integration-guide-patient-care-packages.md`). Only `GET /packages/catalogue` and `POST /packages/quote` are called in this PR |
| **Figma** | **No Figma screen exists for packages.** The screens reuse the patient app's own pieces (`AuthPage` header and step bar, `Select`, `MultiSelect`, `Card`, `Button`) and its tokens; the Home entry is a second Quick Service tile in the same circle and tint as "Book a Nurse" (icon `medkit-outline`, brand coral). Nothing was read from Figma pixels |

## What the patient sees

| Screen | Route | Content |
|---|---|---|
| Step 1 of 2 | `PackageStart` | "Who is the care for?" (the PDF's 14 relations), then **two bottom-sheet multi-selects**: "Everyday care (done by a carer)", 12 tasks, and "Nursing care (done by a nurse)", 12 tasks, with the ticks shown as chips and "Done (n selected)". "Continue (n tasks)" |
| Step 2 of 2 | `PackageConditions` | The 33 conditions as wrapping pills (the PDF: "horizontally displayed", pick one or more); a count line; "See my packages" and "Skip this step" (skip clears any ticks) |
| Plans | `PackagePlans` | "We matched you with" + the family name + the **server's reason** (`selection_message`); one card per tier (monthly price, summary line, "Each day: About 4 hours a weekday (to be confirmed)", the either/or note for Gold); term pills 1 / 3 / 6 / 9 / 12 months with "Save ₦5,000 / ₦10,000 / ₦15,000"; extras filtered to the family; "Your price" (plan, extras, months before discount, discount, total); a pinned "Total for N months"; the Custom VIP card with "Chat on WhatsApp" |

## Decisions

| Decision | Why |
|---|---|
| **No provider-category question** (the PDF's removed step 8). The quote request has no category and a test pins that | The server derives the family from tasks and conditions |
| **The app never computes a family or a price.** Every figure and the family sentence come from the quote; the price lines are the server's numbers (no multiplying on the phone) | A wrong price on screen is worse than a slow one. A test pins the exact quote bodies sent |
| **"Who is the care for?" is step 1 here**, with the PDF's list (not the booking form's `RELATIONS`) | The PDF's step 1; it becomes `booking_for` on the order in PR 2. The booking form's own list is untouched |
| **Tasks are two bottom sheets, not 24 inline checkboxes** (the owner asked in review) | 24 rows is two screens of scrolling; the booking form already uses `MultiSelect` for "assistance", so this is consistent. Inline pills stay for the 33 conditions (the PDF asks for that) and inline rows for the two extras (too few for a sheet) |
| **Changing a questionnaire answer clears the chosen tier and extras** (`usePackageDraft.answer`), the term stays | The family may change, and an extra or tier of the old family could be refused. The previous quote is only reused as a placeholder while the answers are the same |
| **Combo says "Final price confirmed at checkout"** on every card and under the total (`final_price_at_checkout`) | PDF: the real Combo price is decided at checkout |
| **Hours are provisional while `schedule_confirmed` is false**: "About 4 hours a weekday (to be confirmed)" and a note; no hourly rate anywhere | Backend guide, section 5 point 9 |
| **Either/or specialist visits** (Gold): "You choose one specialist visit at checkout: Nutritionist / Dietitian or Physiotherapist" | The pick is made in PR 2 (`specialist_choices`); the PDF's two names are one provider type with that label |
| **Errors**: the server's plain `message` is shown; a stale list (`unknown_task`, `unknown_condition`, `unknown_addon`, `tier_unavailable`) says "Something you chose is no longer on offer" with "Start again"; FastAPI's list-shaped 422 is never shown as text | Backend guide, section 3.6 |
| **VIP is a contact, not a plan**: the button opens the catalogue's own `whatsapp_url` in the in-app browser | Backend guide, section 5 point 7 |
| **Signing out clears the questionnaire** (`auth/index.ts` `onSignedOut` resets `usePackageDraft`) | It holds conditions (health data) and who the care is for; a Jest test pins it (security review finding) |
| Terms offered: 1, 3, 6, 9, 12 months (capped by `max_term_months`); the discount text is read from `term_discounts` | The backend accepts any 1 to 12; these are the discount steps |

## What's involved

| Area | Where |
|---|---|
| Domain (pure) | `apps/patient/src/domain/packages.ts` |
| Data | `src/services/packages.service.ts`, `src/hooks/usePackages.ts` (catalogue, quote), `src/hooks/packageDraft.ts`, `src/api/keys.ts` |
| Screens and parts | `src/screens/packages/*`, `src/components/packages/*` (`Checklist` is used for the extras) |
| Navigation | `src/navigation/routes.ts`, `Navigations.tsx` (3 routes; `__tests__/v1Routes.test.tsx` lists them, packages are in v1) |
| Home | `src/screens/home/Home.tsx` (second Quick Service tile; opening it resets the draft) |
| API client | `packages/api-client/openapi.json` and `src/schema.d.ts` regenerated with `OAKLY_BACKEND_DIR=../backend pnpm api:sync` from the backend `develop` (adds the six order routes; other lines are description text) |
| Test data | `apps/patient/test-utils/captures/pk-*.json`, copied from the backend's `docs/fe-captures/patient-care-packages/` (real responses) |

## Verification

- **Local, fast checks only:** `tsc --noEmit` (patient), ESLint on the touched files, Jest on `packagesDomain` (22), `packagesFlow` (13), `v1Routes` (3). CI runs the full suite.
- **Simulator (iPhone 16e small and iPhone 17 Pro Max large, iOS 26.2, Debug build, Metro, backend `develop` at migration 0043 on the central compose stack with a scratch env; no Paystack involved):** screenshots in `docs/captures/patient-packages/`.

| # | What I did and saw | Result |
|---|---|---|
| 1 | Logged in with a throwaway verified patient. Home shows "Care Packages" beside "Book a Nurse", same circle and tint (`01-home-small`) | PASS |
| 2 | Tapped the tile: step 1 with the PDF wording (`02-questionnaire-step1-small`). "Continue" with nothing chosen: "Tell us who the care is for" and "Choose at least one task" | PASS |
| 3 | Who dropdown lists the PDF's relations (`05-who-sheet-small`); picked "Myself". Opened the nurse sheet: 12 tasks, ticks shown as chips, "Done (2 selected)" (`03-task-sheet-small`) | PASS |
| 4 | Conditions: 33 pills wrap, a ticked pill turns teal, counter "1 condition ticked", "See my packages" and "Skip this step" (`06`, `07`) | PASS |
| 5 | Plans for a carer + nurse selection with no special condition: **Nurses**, with the server's sentence "Nurses can do both..." (`08-plans-top-small`) | PASS |
| 6 | Picked Nurses Gold, 12 months: total ₦3,465,000 = 12 x ₦290,000 - ₦15,000; ticking the doctor extra: ₦4,065,000; pinned total follows (`10`, `11`) | PASS |
| 7 | Added a trigger condition (Stroke): **Combo**, "Final price confirmed at checkout" on the cards (`12-combo-small`) | PASS |
| 8 | Stopped the API: "We couldn't load your package. Can't reach Oakly..." with Try again (`13-offline-error-small`); restarted it, Try again recovered | PASS |
| 9 | "Chat on WhatsApp" opens the in-app browser on the catalogue's link, number +353 83 026 6153 (`15-whatsapp-small`) | PASS |
| 10 | **iPhone 17 Pro Max (large, 440 pt wide)**: logged in, Home tile, step 1, validation (both messages beside the button, the "who" field turns coral), the carer task sheet with "Done (1 selected)", conditions (pills wrap to fit the width), "Skip this step", Carers plans, a plan picked, extras (Carers shows both the doctor and the nurse visit), "Your price", VIP card and the pinned total (`L1` to `L7`, `*-large.png`) | PASS |

- **Found and fixed while walking:** the "who" error was off screen beside a long page, so both messages are repeated beside the button; the pinned total had no edge, so it has a top line.

## Not verified

- Android, a physical phone, VoiceOver, large OS text sizes.
- The quote at `max_term_months` 12 only (the catalogue and the Jest tests cover 1, 3, 6, 9); the empty `package_unavailable` state (needs an admin to disable a whole family; unit-tested message only).
- Buying: nothing here creates an order (PR 2).

## Operate / roll back

Revert the PR. No backend change, no migration, no config. The api-client regeneration is its own commit.

## Follow-ups

- PR 2: checkout (address, start date, either/or pick, payment method), Paystack, My package list and detail.
- A Figma screen for packages, if the designers make one: this build is parity with the app's own components, not with a design.
- The packages Home tile has no Figma counterpart; the owner may want it elsewhere.
