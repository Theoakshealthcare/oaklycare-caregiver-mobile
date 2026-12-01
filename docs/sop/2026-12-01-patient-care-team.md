# SOP: patient app, "Your care team" on My package

| | |
|---|---|
| **What shipped** | The My package detail now shows **Your care team**: for each carer or nurse position of the current month, who holds it (first name and role) or what is happening to it, plus whether the package is fully or partly staffed. The card refreshes by itself every 45 seconds while a position is still being filled. Branch `feature/patient-care-team` (PR in the checklist note). Replaces the placeholder `CareTeamSection` that #92 left. |
| **Why** | The owner asked when a patient will see their care team. Backend staffing (#105, #106, merged) puts `staffing` and `care_team` on every package order response; nothing in the app read them. |
| **Backend** | **No backend change.** `GET /packages/orders/{id}` already returns `staffing` and `care_team` (backend repo, `docs/fe-integration-guide-patient-care-package-staffing.md`, section 2). Shapes in the Jest fixtures `apps/patient/test-utils/captures/ps-*.json` are copies of the backend's live captures (`patient-care-package-staffing/001, 003, 009, 012, 016`). |
| **Figma** | **None exists for packages.** Reuses `Card`, `Chip`, `ProviderAvatar` (the rounded letter tile the booking cards use) and the card/row typography of the rest of My package. |
| **Not built (on purpose)** | Specialist visits (nothing shown for them, not even a placeholder), a link from a team member to chat/tracking, a photo, any cancel/refund/renewal. |

## What the patient sees (all verified on the iPhone 17 Pro simulator, screenshots in `docs/captures/package-team/`)

| State (from the backend) | Card shows | Evidence |
|---|---|---|
| Order not paid | "Your care team will be chosen once the package is paid." (no people) | 08 |
| Paid, nobody accepted (`open`) | Chip "Finding your team"; each position "Finding your carer..." with "We are asking carers near you." | 03 |
| Some accepted | Chip "Partly staffed", "1 of 2 in place. We are still finding the rest."; accepted rows show the caregiver's **first name** on a letter tile | 04, 02 |
| Every position accepted | Chip "Fully staffed", "Everyone on your care team is in place." | 05 |
| `unfilled` (dispatch ended, an Oakly person assigns) | "Arranging your carer": "Nobody nearby has taken this yet. A member of our team is sorting it out for you. You do not need to do anything." Never a failure, refund or cancel | 07 |
| `replacing` (a drop-out) | "Replacing your carer...": "We are finding someone to take over." | 02 |
| Paid, team empty | "We are setting up your care team. This usually takes a moment." (not an error) | Jest only |
| `void` slot | Hidden | Jest only |
| Six-month term | "Month 1 of 6" under the title (a one-month term shows no month line) | 02, 06 |

## How, and the decisions that matter

| Decision | Why |
|---|---|
| **All wording and rules in one pure file**, `src/domain/careTeam.ts` (`careTeamView`); the component only draws it | Testable without rendering; the same file is what Jest pins |
| **First name only**, even though the backend sends the full name (`firstNameOf`, which also drops "Dr."/"Nurse") | Privacy brief: first name and role; the rest of the app also shows the family a first name |
| **No photo** | `care_team` carries no photo and no caregiver id; the booking screens' photo comes from a different payload. Nothing is invented: the tile shows the first letter |
| **`open`, `unfilled`, `replacing` are "still finding someone"; `unfilled` is worded as a person sorting it out** | Backend guide section 1 and 6: never a failure, never a refund or cancel option |
| **Current month only** (first month not wholly done, the backend's own rule for `staffing`) | Later months do not exist yet; when rollover ships the card follows the month the backend calls current |
| **Poll every 45 s** while the order is paid and a position is not `filled`/`done` (or the team is empty), only while the screen is in front (`usePackageOrder`, `careTeamPending`) | The server pushes nothing (guide: 30 to 60 s). Verified live: a carer accepted by API while the screen was open; the card changed to "Partly staffed", then "Fully staffed" with no touch |
| The "paid" sentence under the status now reads "Your care team is shown below." | The old "Oakly will contact you to arrange your care" is no longer true: the team is arranged by the server |

## What's involved
| Area | Where |
|---|---|
| Logic | `apps/patient/src/domain/careTeam.ts` |
| UI | `apps/patient/src/components/packages/CareTeamSection.tsx` (called from `screens/packages/PackageOrder.tsx`, unchanged call) |
| Poll | `apps/patient/src/hooks/usePackageOrders.ts` (`refetchInterval`) |
| Copy | `apps/patient/src/domain/packageOrders.ts` (`kindSentence("paid")`) |
| Tests | `__tests__/careTeamDomain.test.ts` (12), `__tests__/careTeamScreen.test.tsx` (6), `myPackages.test.tsx` and `packageCheckoutFlow.test.tsx` updated for the new sentence; fixtures `test-utils/captures/ps-*.json` |

## Verification
Local, fast checks only (CI runs the full suites): `tsc --noEmit` clean; the Jest files above plus `myPackages`, `packageCheckoutFlow`, `packageOrdersDomain` (all green). `expo lint` reports 2 errors in `src/hooks/useFallguard.ts` (react-hooks purity: refs and `Date.now` in render), **not in files touched here**, already on `main`.

**Walked on the iPhone 17 Pro simulator (iOS 26.2)** against a local API built from backend `develop` (`2df5ba4`, scratch database, local fake Paystack, placeholder people): log in, Home, My Packages, open six orders, scroll to the card. The states were made like this: unpaid, open, partly and fully staffed by the real endpoints (payment webhook, carer accept); `unfilled` by the real dispatch tick with the clock 31 minutes ahead; **`replacing` by an SQL update of the slot row** (the live run has no drop-out), so that one proves the screen, not the backend. The live refresh was watched for two transitions.

**Not verified:** a small iPhone (SE class) and a large one (Pro Max), VoiceOver, Android, dark mode, a real backend deployment, push (none exists), a real Paystack payment (the orders were paid by a signed webhook to a fake).

## Findings (not fixed here)
- **The patient's Home and My bookings still list the package's child bookings** as ordinary "Caregiver visit, Looking for a caregiver" cards (12 appeared on Home for four orders). The backend already zeroes their amounts; the app should hide or relabel them (backend guide section 4, item 4). Needs a marker on the patient booking payload or a filter by the `booking_id`s in `care_team`.
- A tapped team member opens nothing; the guide offers `booking_id` for chat, tracking and the visit code once the patient app is ready to show a package child as a visit.

## Operate / roll back
Revert the PR: the placeholder card returns. No config, no migration, no backend dependency to roll back.

## Follow-ups
- Hide/relabel child bookings in Home and My bookings.
- A link from a team member to the visit (chat, tracking, visit code).
- Specialist visits (slice 5) when the backend schedules them.
- Small and large iPhone pass, VoiceOver.
