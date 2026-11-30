import type { QueryClient } from "@tanstack/react-query";

import { queryClient } from "@/src/api/queryClient";
import { queryKeys } from "@/src/api/keys";
import { session } from "@/src/auth";

import { createDraftStore } from "./drafts";
import { createEntryQueue, type QueuedEntry, type SyncOutcome } from "./entryQueue";
import { secureKeyValueStore } from "./kvStore";
import { ownerIdFromToken } from "./ownerId";
import { sendEntry } from "./sender";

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
export const entryQueue = createEntryQueue({ store: secureKeyValueStore, send: sendEntry, onSynced: (entry) => refreshAfterSync(entry) });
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
