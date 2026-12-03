# Patient reschedule test: month-end date fix (2026-12-03)

**What shipped:** a test-only fix to `apps/patient/__tests__/rescheduleScreen.test.tsx`, test "only offers days inside the window: the day after the last allowed day is disabled". Branch `fix/patient-reschedule-test-month-end`.

## Why
`main` CI went red on 2026-12-03 (on the #106 merge commit, and on PR #107). The test built its picker window from the real clock: last allowed day = now + 28 days. On 3 Dec that is **31 Dec**, so "the day after" is **1 Jan**. The test then paged the calendar towards January. But the calendar correctly refuses to page past the last allowed month ("Next month" is disabled there). So "January 1" was never drawn, and `getByRole` threw. This was a time bomb in the test, not a product bug: it fails on any day when now + 28 days is the last day of a month.

## How
The test now walks to the month of the **last allowed** day and asserts:
- the last allowed day is enabled;
- "Next month" is disabled;
- the day after: if it is in the same month, it is shown and disabled; if it is in the next month, it is not drawn at all.

The rule being tested is unchanged. **Rejected:** pinning the clock with Jest fake timers. That would touch every async render in a 25-test file.

## Verification
- The test file passes locally on 2026-12-03, which is the month-end case (25/25).
- ESLint is clean on the file.
- CI runs the full suite.

## Follow-ups
- Other tests in this file still read the real clock: `withWindow`, and `chooseNewTime`, which handles month changes. A shared fixed-clock helper would remove this class of failure.
- Locally, `pnpm lint` in `apps/patient` reports 2 `react-hooks` errors in `src/hooks/useFallguard.ts` that CI's lint does not report. This is likely a stale local `node_modules` (installed 2026-11-24). Reinstall before trusting local lint there.
