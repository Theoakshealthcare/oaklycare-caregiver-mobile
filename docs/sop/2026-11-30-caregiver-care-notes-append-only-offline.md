# SOP: caregiver app, append-only care notes, draft autosave, offline queue

| | |
|---|---|
| **What shipped** | In the caregiver app, every typed care entry (typed visit notes, care plan notes, My documentation, vitals) is saved through a durable, secure on-phone queue that syncs by itself; text typed in a note box is autosaved as a draft; a saved entry has no edit or delete control, only "Add a follow-up"; entries show date and time; a state line says where each entry is ("Draft, not saved to the record", "Saved on this phone, will sync", refused with a reason). |
| **Branch / PR** | monorepo `feature/care-notes-append-only-offline` (PR to `main`). Backend side: `feature/care-notes-append-only` (PR to `develop`); **this PR needs that one merged first** for the new request fields (the old server ignores them, so nothing breaks, but retries would not be idempotent). Not merged: waits for the owner's "merge #N". |
| **Backend SOP / FE guide** | backend `docs/sop/2026-11-30-care-notes-append-only-offline.md`, `docs/fe-integration-guide-care-notes-append-only.md` (live-captured). |

## Why
The owner's care-services document, General Notes 2 and 3: care providers cannot modify saved documentation but may continue their notes; every saved note is time-stamped and dated; auto-save; document offline and sync automatically when online.

## Inventory: every care documentation screen, and what was editable before

| Screen (file) | Writes | Edit/delete UI before | Now |
|---|---|---|---|
| Note Taker, typed note (`src/screens/chat/AINoteTaker.tsx`) | `POST /booking/notes/{id}/create` | none (create only) | queue + title and note drafts + follow-up |
| Note Taker, voice note | voice-note endpoints | **Discard on an unsaved note only**; saved notes already had no delete | unchanged on the app; the server now also refuses a delete of a saved note. **Voice is not offline**: the recording must reach the server |
| Care plan, Notes / Special notes (`src/components/careplan/NotesSection.tsx`) | `POST /care-plans/{id}/observations` | none | queue + draft + follow-up |
| My documentation (`src/screens/visit/VisitDocumentation.tsx`) | `POST /bookings/{id}/documentation` | none | queue + draft + follow-up |
| Add vitals (`src/screens/vitals/AddVitals.tsx`, `VitalEntryModal.tsx`) | `POST /vitals/` | none (history and detail are read-only) | online first so the server's checks show; no connection or an outage: queued |
| Care plan edit sheets, goals, tasks, medications (`EditPlanSheet`, `GoalModal`, `TaskModal`, `MedicationModal`) | plan edits | edit and remove exist | **unchanged**: the plan is a living record with its own version history, not an entry of care given (flagged below) |
| Daily tasks tick / untick (`DailyTasks.tsx`) | `PUT .../completion` | untick exists | **unchanged** (flagged below) |

## How
| Decision | Why |
|---|---|
| **Storage: `expo-secure-store` (iOS keychain / Android keystore), one key per entry plus an index**, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. `src/offline/kvStore.ts`. | It is health data and this is the store the app already uses for tokens: encrypted at rest, kept out of backups and off other devices. The app has no AsyncStorage or file store, and a plain file would have been the unsafe choice. One key per entry keeps each value small (a note is at most 4000 characters). |
| **Queue-first for notes** (`src/offline/entryQueue.ts`): Save writes the entry to the keychain first, then tries to send. Vitals are **online-first** (the server's range checks show right in the dialog) and queue only on a transient failure, using the same key. | A note's text must never be lost: the box clears only after the keychain has it. A vital's refusal ("must be between 50 and 260") is information the caregiver can fix at once. |
| **Idempotency key = the entry id, minted on Save, sent on every attempt** (`client_entry_id` plus `client_created_at`, the phone's clock at Save). A crash after the server stored it and before the app removed it replays as a 200 on the next start. | Retries can never duplicate. |
| **Order is kept per scope** (a visit, a plan, a patient): a transient failure stops that scope so a later entry cannot overtake an earlier one; other scopes keep going. A permanent failure is set aside and does **not** block the entries behind it. | Order matters inside one visit; a refused entry says nothing about the next. |
| **Permanent vs transient** (`src/offline/explainFailure.ts`): no connection, 408, 429, 401 (the client refreshes) and 5xx retry with backoff 5 s, 10 s ... 2 min. Everything else (409 `visit_not_active`, 404, 409 `plan_not_editable`, 422 `addendum_target_invalid`, 403) is permanent: the card says why in plain words, shows the text, offers "Copy or share text", "Try again" and "Remove from this phone". The app never removes it. | The caregiver must be able to keep their words. |
| **Sync triggers** (`src/hooks/useOfflineSync.ts`, mounted in `MainApp.tsx`): app launch, every return to the foreground (ignoring the backoff), the next due retry timer, the "Sync now" button, right after a Save. **No network-state listener**: `NetInfo` is not installed (it is a native module and needs a new build). The retry timer is the reconnect detector (at most about 2 minutes after the signal returns, at once on foreground). | Honest limit, listed in follow-ups. |
| **Drafts** (`src/hooks/useDraft.ts`, `src/offline/drafts.ts`): the text is written to the keychain every 3 s while it changes, on blur, when the app goes to the background and on unmount; restored when the screen opens ("We restored what you were writing. It is not saved to the record until you tap Save."); labelled "Draft, not saved to the record" while there is text; removed after Save has put the entry on the queue. | Crash and kill safe within 3 s of typing. |
| **Owner of an entry = the `sub` of the stored access token** (`src/offline/ownerId.ts`), not `GET /auth/me`. Only the signed-in user's entries are sent. | Works right after a kill with no network. Entries of another account on the same phone are left alone (not sent, not shown). |
| **Follow-up, never edit.** "Add a follow-up" on a saved entry sets `addendum_to_id`; the new entry shows "Follow-up to your note of {date, time}". Saved entries show the server's `created_at` as date and time. | The earlier entry stays exactly as written. |

## What's involved
`src/offline/` (new: `entryQueue.ts`, `drafts.ts`, `kvStore.ts`, `explainFailure.ts`, `ownerId.ts`, `sender.ts`, `copy.ts`, `index.ts`), `src/hooks/useEntryQueue.ts`, `useDraft.ts`, `useOfflineSync.ts` (new), `src/components/offline/CareEntryComposer.tsx`, `EntryQueueList.tsx` (new), the four screens above, `src/services/*` (the optional `entry` argument), `src/components/ui/input.tsx` (a caller's `onBlur` now runs after the focus style is cleared), `MainApp.tsx`, `packages/api-client` (regenerated from the new backend spec).

## Verification
* Jest (single worker): `__tests__/offlineQueue.test.ts` (offline save, restart, sync with the same key, duplicate replay, permanent failure, order, owner scoping, backoff, classification, owner id) and the screen tests `visitDocumentation`, `carePlanNotesProgress`, `noteEntryForm`, `notesWindows`, `vitals` (offline save, same key on retry, restored draft, autosave with no blur, follow-up, no edit or delete control, refused entry kept with its reason). The network is mocked at the service layer; the keychain is the jest in-memory mock.
* `tsc --noEmit`, `eslint` on the touched files: clean (existing warnings only).
* **Not verified: any real phone behaviour.** The keychain, airplane mode, app kill and background sync cannot be proven in Jest.

## Phone test (owner, next build, airplane mode)
1. Sign in as a caregiver with a visit **in progress** (start it online). Open **My documentation**.
2. Turn on **airplane mode**. Type a few words. Wait 5 seconds. Expect the label "Draft, not saved to the record".
3. Force-quit the app (swipe it away), turn airplane mode **off for a moment only to open the app**, reopen My documentation: the words are back with "We restored what you were writing". (A cold start with no connection cannot open a visit, a known limit below.)
4. Turn airplane mode **on**. Tap **Save entry**. Expect: the box clears and a card says "Saved on this phone" with a banner "1 entry is saved on this phone and will sync".
5. Repeat on **Notes** inside a care plan and on the typed **Note Taker**, and add one **vital** (heart rate): expect "Saved on this phone, will sync" on the vital row.
6. Turn airplane mode **off**, keep the app open. Within about 2 minutes (or tap **Sync now**) the cards disappear and the entries appear in the list with the time they were saved. Check the admin console shows each **once**.
7. Backgrounding test: with an entry waiting, turn airplane mode off, send the app to the background, wait a minute, return to the app: it syncs on return.
8. Window test (needs a short visit): write an entry offline during the visit, end the visit, wait over 2 hours (or ask for the window to be shortened on staging), then go online: the entry must still be accepted and show its saved time (the 72-hour rule). Write an entry **after** the window closed: expect a card that says the window had closed, with the text and "Copy or share text".
9. Tap **Add a follow-up** on a saved entry: a chip "Follow-up to your note of ..." appears; save it; the new entry shows the link. Confirm there is **no** edit or delete button anywhere on a saved entry.

## Operate / roll back
Revert the PR. Entries still waiting on a phone stay in the keychain and are sent by the next build that has the queue; if the app is rolled back below this PR, they remain unsent until it returns.

## Follow-ups
* **Cold start offline:** after an app kill with no connection the visit list cannot load, so the caregiver cannot reach a visit's screen until there is a connection. Drafts and queued entries are safe on the phone. Fix: persist the active visit's identity (and a visit shortcut on Home) so the note screens open offline.
* **`NetInfo`**: add `@react-native-community/netinfo` (needs a new native build) to sync the moment the connection returns instead of within about 2 minutes.
* **Sign-out leaves queued entries on the phone** (encrypted, device-only) for their owner: now bound and warned, see `2026-11-30-care-notes-queue-security.md`. Retention beyond that is still the owner's call.
* **Voice notes are not offline** (recording must reach the server for transcription).
* **Owner decisions** (backend SOP): unticking a task (still allowed, audited), and the 72-hour late-sync bound.
* Medication change notes in PR #81/#93 and the plan edit sheets: apply the same rule when those PRs merge; this PR did not touch `MedicationModal` or `MedicationsSection`.
