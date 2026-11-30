import type { QueryClient } from "@tanstack/react-query";

import { queryClient } from "@/src/api/queryClient";
import { queryKeys } from "@/src/api/keys";
import { session } from "@/src/auth";

import { createDraftStore } from "./drafts";
import { createEntryQueue, type QueuedEntry, type SyncOutcome } from "./entryQueue";
import { secureKeyValueStore } from "./kvStore";
import { ownerIdFromToken } from "./ownerId";
import { bindingProblem, sendEntry } from "./sender";

/** Refresh whatever list shows an entry once it has reached the record. */
export function refreshAfterSync(entry: QueuedEntry, client: QueryClient = queryClient): void {
  if (entry.kind === "documentation") {
    void client.invalidateQueries({ queryKey: queryKeys.visitDocumentation(entry.scope) });
  } else if (entry.kind === "booking_note") {
    void client.invalidateQueries({ queryKey: queryKeys.notes(entry.scope) });
  } else if (entry.kind === "observation") {
    void client.invalidateQueries({ queryKey: queryKeys.carePlanNotes(entry.scope, String(entry.payload.category)) });
    void client.invalidateQueries({ queryKey: queryKeys.carePlanProgress(entry.scope) });
  } else {
    void client.invalidateQueries({ queryKey: queryKeys.vitals(entry.scope) });
  }
}

/** The one queue and the one draft store of the app, both on the keychain. */
export const entryQueue = createEntryQueue({
  store: secureKeyValueStore,
  currentOwnerId: () => currentOwnerId(),
  bindingProblem,
  send: sendEntry,
  onSynced: (entry) => refreshAfterSync(entry),
});
export const draftStore = createDraftStore(secureKeyValueStore);

/** Who is signed in, read from the stored token, so it also works offline right after the app was killed. */
export function currentOwnerId(): string | null {
  return ownerIdFromToken(session.getAccessToken());
}

/** Send what is due. A no-op when nobody is signed in. */
export function syncNow(force = false): Promise<SyncOutcome> {
  const owner = currentOwnerId();
  if (!owner) return Promise.resolve({ sent: 0, failed: 0, waiting: 0 });
  return entryQueue.sync(owner, { force });
}

/**
 * What to tell the caregiver before they sign out or delete the account, or null when nothing is waiting. Signing out keeps the
 * entries on this phone, in the keychain, for this account only: they send when the same caregiver signs in again, and no other
 * account on the phone can see or send them.
 */
export function waitingEntriesNotice(ownerId: string | null = currentOwnerId()): string | null {
  const waiting = entryQueue.visibleTo(ownerId).length;
  if (waiting === 0) return null;
  const noun = waiting === 1 ? "1 care entry has" : `${waiting} care entries have`;
  return `${noun} not reached Oakly yet. They stay on this phone, kept for your account only, and are sent when you sign in again.`;
}
