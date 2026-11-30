# SOP: app tests that timed out on slow CI runners

| | |
|---|---|
| **What shipped** | Three test files made reliable on the slow GitHub runners without touching jest's global 5000 ms `testTimeout`: `apps/patient/__tests__/fallguard.test.tsx`, `apps/caregiver/__tests__/home.test.tsx`, `apps/caregiver/__tests__/carePlanDetails.test.tsx`. Test-only change, no app code. Branch `fix/app-test-timeouts`. |
| **Why** | The CI `checks` job failed on main (`ec30165`, `13f9e38`) with `Exceeded timeout of 5000 ms` on FallGuard "path 1", which turned unrelated PRs red. The same runners run these files 5 to 6 times slower than a developer Mac (for example `fallguard` 17 s locally, 63 to 95 s on CI), so any test that takes about 1 s locally is a flake waiting to happen. |
| **Verified** | `tsc --noEmit` (patient, caregiver), ESLint on the three files, Jest on the three files only, one at a time. Timings before and after are below. CI `checks` is the authority for the rest. |

## What was slow, and the fix

| Test | Cause | Fix | Local time |
|---|---|---|---|
| FallGuard "path 1, no fall" (the first test of the file) | The first render of the whole app in a jest worker pays for lazy module loads and a cold JIT, about 0.5 s here, and that landed inside the first test next to its 28 answers. | A `beforeAll` renders the signed-in app once and unmounts it (own 30 s hook limit; tests keep the default). | 824 ms to 340 ms |
| FallGuard "a config that cannot load says so and can retry" | A failed GET is retried twice by the app's query client with 1 s then 2 s of **real** backoff; the test already needed `findByText(..., { timeout: 8000 })`, longer than the 5 s test limit. | In the `errors` describe, `retryDelay: 0` is set on the shared query client's defaults and restored after each test. The two retries still happen; only the waiting goes. The 8 s `findBy` override is removed. | 3.2 s to 0.24 s (file 17 s to 6.5 s) |
| Home "renders everything from GET /caregiver/home" (the first screen test) | Same cold first render of `Home`. | Same warm-up in a `beforeAll` of the `Home screen` describe. The warm-up awaits `unmount` (an un-awaited unmount overlapped the next `act` and broke every later test). | 645 ms to 30 ms (file 12.9 s to 3.4 s) |
| Care plan details "spinner, then an error" and "not-available notice" | `renderDetails()` calls `openAllSections()`, which waits its full 600 ms for a plan that never loads in an error test. | These two call `renderDetails(false)`: there are no sections to open. | 664 ms to 107 ms, 611 ms to 57 ms |

## Rules of thumb for the next slow test

- Measure with `npx jest <file> --verbose` and treat anything above about 1 s locally as at risk on CI (5 to 6 times slower).
- Real waiting hides in query retries (`retryDelay`), `findBy` timeouts that are longer than the test limit, and helpers that poll and give up (`openAllSections`).
- Pay one-off cold costs in `beforeAll`, and always `await` `unmount()` there.
- Do not raise the global `testTimeout`.

## Operate / roll back

Test-only; revert the commit. No config, migration or app behaviour changed.

## Follow-ups

- Main is also red for a different reason, unrelated to timeouts: `API client is generated from the committed spec` fails on `2911a61` (the regenerated `schema.d.ts` drops `HomeRole`). Needs the spec regenerated and committed.
- Patient `bookingFlows` (60 tests, 78 s on CI) has tests with real 150 and 250 ms sleeps; the slowest is 0.6 s locally, so it is not failing, but it is the next candidate.
