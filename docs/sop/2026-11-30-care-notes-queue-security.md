# Offline queue bound to its author (caregiver app)

| | |
|---|---|
| **What shipped** | The offline entry queue never sends an entry under another account's token, never shows or lets another account touch it, and warns before sign-out. Branch `fix/care-notes-queue-security`, PR to `main`. Pairs with backend `fix/care-notes-security` (that PR also rejects a reading recorded in another user's name). |
| **Date** | 2026-11-30 |
| **Builds on** | `2026-11-30-caregiver-care-notes-append-only-offline.md` (#85) |

## Why

`entryQueue.sync(ownerId)` filtered entries by owner **once, at the start of a run**. The call for each entry (`sendEntry`) uses whichever access token is current when it runs. If the caregiver signed out, or another caregiver signed in, while a run was going, the rest of the first caregiver's entries were sent under the second caregiver's token: care notes and readings filed under the wrong account. A second caregiver's call to `sync` while a run was in flight also got the first run's result and never synced their own entries.

## The rules now

| Rule | Behaviour |
|---|---|
| **Every send is checked** | Before each entry the queue asks `currentOwnerId()` (the `sub` of the live token). If it is not the user the run was started for, or nobody is signed in, the run stops (`outcome.aborted: true`). The entry is untouched: still pending, no attempt counted, no backoff, still in the keychain. |
| **The sender checks too** | `sendEntry` reads the token's `sub` immediately before the call and throws `SessionChangedError` if it is not the entry's `ownerId`; the queue treats that as an abort. Two checks, because the first is a step before the request is built. |
| **A token refresh is not a change** | The check is on the user id, not the token string, so a refresh (same user, new token) does not interrupt a run. |
| **The 401 retry is bound to the user too (review round 1)** | `packages/api-client/src/index.ts` (hand-written part; `requireSameUser` option, see round 2): after a 401 the client asks `onUnauthorized` for a fresh token and re-sends once. That fresh token belongs to whoever is signed in NOW, so if the account switched while the request was on the wire, A's note would have been re-sent with B's token. `sameSubject(original, fresh)` now compares the `sub` of the request's own token with the fresh one: different user, the 401 stands and nothing is re-sent (the queue treats a 401 as "try again later", and its own owner check then stops the run). Same user, the retry works as before. Applies to JSON calls and to `uploadMultipart` / `uploadBytes`. A token with no readable `sub` (opaque, tests) has nothing to compare and is allowed. |
| **The checked token is the token sent (review round 2)** | `sendEntry` reads the session token once, checks its `sub` is the entry's author, and passes it as `EntryMeta.accessToken`; the four write services send it as the call's own `Authorization` header (`entryHeaders`). The client keeps a header that is already set, so it never re-reads the session: an account switch landing between the check and the request cannot put the entry under another account, even with no 401. The 401 retry compares against that pinned token. `createOaklyClient({ requireSameUser: true })` (set by the caregiver app only) makes `sameSubject` fail CLOSED: a token whose `sub` cannot be decoded, on either side, is never retried. Default is off, so the patient and admin apps and tests with opaque tokens are unchanged. |
| **Entries expire (review round 1)** | An entry older than `MAX_ENTRY_AGE_HOURS` (72, the server's `NOTES_OFFLINE_MAX_AGE_HOURS`) by the phone's clock when it was saved is removed from the list and the keychain, for any user, any status (also a refused entry kept to copy). It runs when the queue loads and at the start of every sync. The server would refuse it anyway, and without this a note stays in the shared keychain for ever once nobody signs in to send it. Logout still keeps entries, but now for at most 72 hours. |
| **One run per user, in turn** | `sync` for the same user shares the running promise; `sync` for another user waits for the running one (which stops at its next entry) and then sends only that user's own entries. |
| **Bound to patient and author** | `bindingProblem`: a reading's `patientId` must equal the entry's scope (the patient) and its `recordedByUserId` must equal the entry's owner, else the entry is set aside as failed (`entry_binding_mismatch`, text kept) and never sent. Visit, plan and booking entries are addressed by their scope alone. |
| **Only the author sees and handles them** | `visibleTo(ownerId)`; the screens list only the signed-in user's entries; `retry(id, ownerId)` and `remove(id, ownerId)` do nothing for another account's entry. |
| **Logout keeps, with a warning** | Signing out leaves the author's entries on the phone, in the keychain (device-only, after first unlock), for that account only; they send when that caregiver signs in again. The Log out dialog says how many are waiting (`waitingEntriesNotice`). Not cleared: a care note is clinical data, and silently deleting it is worse than keeping it. |
| **Delete account purges** | After the account is deleted, `entryQueue.purge(ownerId)` removes that account's entries, and only theirs. A purge failure does not turn a successful delete into an error. |

## What's involved

`packages/api-client/src/index.ts` (`tokenSubject`, `sameSubject`, used by both retry paths), `apps/caregiver/src/offline/entryQueue.ts` (`expire`, `MAX_ENTRY_AGE_HOURS`, `currentOwnerId`, `bindingProblem`, `SessionChangedError`, `aborted`, per-owner `running`, `visibleTo`, `purge`, owner-checked `remove`/`retry`), `sender.ts` (`bindingProblem`, owner check before the call), `index.ts` (wiring, `waitingEntriesNotice`), `src/hooks/useEntryQueue.ts`, `src/screens/account/AccountData.tsx`, `test-utils/offlineHarness.ts` (token `iat`). No API or contract change; no backend dependency.

## Verification

`packages/api-client` (`node --test`, 3 new tests in `test/client.test.ts`: a same-user 401 refresh retries; a refresh that returns another user's token does NOT re-send, for JSON calls and for byte uploads). Jest, single worker: `__tests__/offlineQueueSecurity.test.ts` (13, incl. 3 for expiry: 73 h removed for any user, exactly 72 h kept and an expired entry never sent, a refused entry expires too; the original 10: account switch and sign-out during a sync, stale caller, sender abort without penalty, same-user refresh, second user waits then sends only their own, visibility, dismiss and retry by another account, restart then still author-only, purge, binding mismatch) and `__tests__/offlineSessionSecurity.test.tsx` (6, on the real session and real `sendEntry`: switch mid-sync, logout mid-sync then the same user signs in and the entry goes, token refresh mid-sync, sender refusal, reading bound to patient and author, a second caregiver's screen lists only their entries and the notice counts only the signed-in user's). Existing `offlineQueue`, `offlineSync`, `visitDocumentation`, `notesWindows`, `vitals`, `noteEntryForm`, `account`, `carePlanNotesProgress` and `session` suites still pass; typecheck and eslint clean. The network and the keychain are mocked.

## Phone test (owner, next build)

1. Sign in as caregiver A, turn on airplane mode, save a care note ("Saved on this phone, will sync").
2. Log out: the dialog says 1 care entry is waiting. Confirm.
3. Turn airplane mode off and sign in as caregiver B (a different account). Open the same visit's notes if B has it: A's note must not appear, and nothing is sent.
4. Sign out, sign in as A again: the note is listed and sends by itself.

**Not exercised:** a real device, real keychain, a real server (the whole run is mocked at the service layer).

## Operate / roll back

Revert the PR. Entries already on a phone keep their `ownerId` (it was always stored), so an older build reads them as before.

## Follow-ups

* Pass the expected owner into the API client so the token is bound at the request layer, not only checked just before it (a window of microseconds remains between the check and the request being built).
* Show the new `correction_not_applied` flag from the backend when a reading's correction was saved as a new reading.

* Ledger note (2026-11-30): app #87 merged with main after recurring visits and specialists (#84, #86); CI "API client is generated from the committed spec" failed because main's `packages/api-client/src/schema.d.ts` still carried a stale `HomeRole` type; regenerated with `pnpm api:generate` (7 lines removed), nothing hand-merged. Queue rules unchanged.
* **Not built, recorded by decision (review round 1):** colleagues can still add a follow-up to another person's care-plan observation (the backend allows it; an addendum only points). The app must show the **author on each follow-up** so it never reads as an amendment by the original author. The notes screens show a follow-up under the note it continues but do not yet label its author: a UI follow-up. An audited admin path to supersede a vital reading is also not built (backend SOP).
* The app-level piece of the 401 rule is only covered by the package tests (the app's real client is that same client with the session's refresh as `onUnauthorized`); no jest test drives a real fetch through it.
* Review round 2 (2026-11-30): pinned token and fail-closed 401 retry added; tests `__tests__/offlineSessionSecurity.test.tsx` (3: header pinned across a switch right after the check, refresh to another account not re-sent, same-user refresh re-sent once) and `packages/api-client/test/client.test.ts` (2). Note: in a git worktree the app resolves `@oakly/api-client` through `node_modules`, so a worktree must link its own `packages/api-client` for the app tests to see package changes.
