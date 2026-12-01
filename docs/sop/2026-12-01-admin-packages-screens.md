# SOP: admin console care package screens (Packages group)

| | |
|---|---|
| **What shipped** | A **Packages** group in the admin console with four screens: **Package orders** (list and order detail), **Package staffing** (the queue of positions that need a caregiver, with manual assign), **Package catalogue** (plans, add-ons, discounts, tasks, conditions, with edit) and **Provider pay weights** (with a live preview of what providers would be paid). |
| **Branch / PR** | `feature/admin-packages-screens`, cut from `oakly/main` `d33fe60`. PR to `main` on `Theoakshealthcare/oaklycare-caregiver-mobile` (number in the checklist note; not merged by this session). |
| **Backend** | Uses the care package admin routes: `GET /admin/packages/orders[/{id}]` and `/staffing-queue` (already on `develop`), and `GET /admin/packages/catalogue`, `PUT /plans/{id}`, `/addons/{code}`, `/discounts`, `/tasks/{code}`, `/conditions/{code}`, `/pay-weights`, `POST /pay-weights/preview` from backend PR `Theoakshealthcare/backend#111` (slice 2, **must merge first** for the catalogue and pay-weight screens to work). Assigning a caregiver is the existing `POST /admin/bookings/{id}/assign`. `packages/api-client` was regenerated from the backend's spec (`pnpm api:sync`, never hand-merged). |
| **Status** | Walked in a real browser against a scratch backend at a desktop (1440) and a tablet (820) width: 81 screenshots in `docs/captures/admin-packages/`. See "Verified and not verified". |

## Why
Slices 1 to 4b built the catalogue, orders, payment and staffing behind admin APIs, but the owner and staff had no screens: prices and pay weights needed a deploy, an unfilled position was only reachable by finding the child booking. This gives Finance, Operations and the Super Admin the screens in design section 9.

## How
| Decision | Why / alternative rejected |
|---|---|
| **Permissions follow the backend.** Every page and nav item needs `bookings.read` (there is no `packages.read`); every edit control needs `pricing.write` (today the Super Admin only, as on Prices); the assign button needs `bookings.assign`. A reader sees the same tables with no edit buttons and a line saying why. The backend re-checks every call. | No new permission, so no backend migration or RBAC change. |
| **No proxy change was needed.** The console proxy already forwards everything under `admin/`, and every package route starts with it. A proxy test now pins the six package routes (read, PUT, POST) and that the patient `packages/...` routes stay blocked. | The Prices work needed the proxy extended for `booking-settings/`, which is not under `admin/`; the package admin routes are. |
| **Every edit is one dialog: fields, a live old-and-new table, a required reason, Save.** The shared `ConfirmActionDialog` gained `minReasonLength` (the backend wants 3 or more on money) and `wide`. The sentence in each dialog says what it reaches: "Orders already bought keep the price they were sold at." | The Prices page pattern. Rejected: a separate review step (one more click for no extra information). |
| **Stale edits close the dialog and warn on the page.** A `409 stale_version` reloads the catalogue, closes the dialog and shows "Someone else changed this after you opened it. The page has been reloaded with their version. Check the numbers and make your change again." | The first version kept the dialog open showing the old numbers, so the next Save would be refused again. Found by walking the screens. |
| **The error mapping handles the backend's three real shapes** (`{code, message}` shown as written, pydantic's list turned into one plain sentence, a plain string for 403), in `lib/packages.ts`. | The same trap the Prices page maps. |
| **Money is typed in naira, sent as kobo.** `nairaTextToKobo` accepts `180000`, `₦180,000`, `180000.50`; anything else shows "Type an amount in naira, such as 180000 or 180000.50." Ceilings mirror the backend (plan ₦10,000,000, add-on and discount ₦5,000,000). Weights: more than 0, at most 100, 3 decimals, sent as strings. | The backend is the authority; the page only catches typos early. |
| **Pay weights show the money before it moves.** The editor calls the backend's preview on every valid change and shows pay per plan now and with the new weights side by side; the confirm dialog repeats only the plans that change. No pay maths is done in the browser. | Weights are a promise to caregivers. Rejected: computing shares in TypeScript (a second copy of the rounding rules). |
| **The order detail shows the price it was sold at and the pay terms snapshotted on the order**, not today's catalogue, so a price or weight edit visibly does not reach it. Slots are listed by month, unfilled first (the backend orders them). | Design section 9. |
| **Assign is the existing booking assign action**, inside a dialog (candidate list, radius, required reason), never forced: the caregiver is offered the whole month and must accept. `CandidatePicker` was exported from `booking-actions.tsx` and reused. The backend refuses a caregiver without the slot's skill or one already on the order. | Reuses the one audited path (#106). A force-assign stays on the booking page where `available_actions` decides it. |
| **The shared dialog now scrolls when taller than the screen** (`max-h` and `overflow-y-auto` on `DialogContent`). | A dialog with a long table cut off its title and its Save button on a 900 px screen. Found by walking the pay-weights confirm. It improves every console dialog. |
| **The patient is shown masked exactly as on admin bookings** (the backend shortens the name without `people.pii`; the list marks it "masked"). | Same rule as bookings. |

## What's involved
| Path | Change |
|---|---|
| `apps/admin/src/app/(console)/packages/` | `orders/` (list, `[id]` detail), `staffing/`, `catalogue/` (view and `edit-dialogs.tsx`), `pay-weights/` |
| `apps/admin/src/lib/packages.ts`, `lib/nav.ts` | queries, writes, error mapping, money and weight helpers, the Packages nav group |
| `apps/admin/src/components/` | new `change-table.tsx`, `slot-assign-dialog.tsx`; `confirm-action-dialog.tsx` (`minReasonLength`, `wide`), `ui/dialog.tsx` (scroll), `booking-actions.tsx` (export only) |
| `packages/api-client/openapi.json`, `src/schema.d.ts` | regenerated from the backend with `pnpm api:sync` |
| Tests | `lib/packages.test.ts`, `(console)/packages/packages.test.tsx` (20, on fixtures copied from the backend's real captures: `src/test/package-fixtures.ts`), proxy test in `app/api/auth/bff.test.ts`, nav order in `side-nav.test.tsx` |
| Captures | `docs/captures/admin-packages/` (JPEG, desktop and tablet) |

## Verified and not verified
Verified in a real browser (headless Chromium driven by Playwright, plus the in-app browser for the first look) against a scratch backend with seeded data, signed in as a Super Admin, an Operations admin (read only) and a Read-only Analyst (no access):
orders list (filters, empty filter, money-to-give-back filter), order detail (staffed, unfilled, unpaid with no positions, refund-required banner), staffing queue (assign dialog with real candidates and a submitted offer, empty filtered state), every catalogue tab, plan edit (invalid price, reason too short, ready, saved, refused by the server, stale version), add-on, task and condition dialogs, discount ladder (duplicate months, a longer term with a smaller discount, saved), pay weights (preview beside current, zero weight refused, confirm, saved), loading, catalogue error with retry, order not found, read-only role, no-access role, at both widths, no console errors.

**Not verified, plainly:**
* Two states were produced by editing the scratch database, not by the real flow: the order that "holds money to give back" and the unpaid order (the staffing capture script created the paid orders through the real API with a local fake Paystack). No real Paystack payment was made.
* **The caregiver's accept after an assign was not walked** (it happens in the caregiver app). The assign itself was submitted in the browser and the offer went through; the slot stays "Unfilled" in the queue until they accept, which is the backend's behaviour, and the notice on the page says "Waiting for them to accept".
* A true two-admin race: the stale case was staged with two browser pages saving in turn.
* Not viewed on a phone width, in Safari or Firefox, or with a screen reader; keyboard use was not walked beyond Escape closing dialogs.
* The visits queue, order cancel and refund actions, and setting a visit date (design section 9, items 3 and 4) do not exist in the backend yet, so there are no screens for them.

## Operate / roll back
Merge backend `#111` first, then this PR. No new setting. Revert the merge to remove the screens; nothing stored changes shape. The nav group disappears for admins without `bookings.read`.

## Follow-ups
* The visits queue and order cancel/refund screens when slices 5 and 8 land; the unmatched queue and drop-out screens could show the order label (the backend already sends it).
* A concurrent test of two real browsers editing the same plan, and a keyboard and screen-reader pass.
