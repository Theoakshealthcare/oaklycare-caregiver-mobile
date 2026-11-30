import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { currentOwnerId, entryQueue, refreshAfterSync, syncNow } from "@/src/offline";
import type { EntryKind, NewEntry, QueuedEntry } from "@/src/offline/entryQueue";

/**
 * The caregiver's entries still on this phone (waiting to sync, or refused for good), optionally for one scope (a visit, a plan,
 * a patient). `save` writes an entry to the keychain first, then tries to send it straight away.
 */
export function useEntryQueue(kind: EntryKind, scope: string) {
  const client = useQueryClient();
  const all = useSyncExternalStore(entryQueue.subscribe, entryQueue.getSnapshot, entryQueue.getSnapshot);
  useEffect(() => {
    void entryQueue.load();
  }, []);
  const owner = currentOwnerId();
  const entries = all.filter((e) => e.kind === kind && e.scope === scope && e.ownerId === owner);

  /** Sync now, then reload the lists of whatever reached the record. */
  const runSync = useCallback(async () => {
    const before = entryQueue.getSnapshot();
    await syncNow(true);
    const after = new Set(entryQueue.getSnapshot().map((e) => e.id));
    for (const entry of before) if (!after.has(entry.id)) refreshAfterSync(entry, client);
  }, [client]);

  const save = useCallback(
    async (input: Omit<NewEntry, "ownerId" | "kind" | "scope">): Promise<QueuedEntry | null> => {
      const ownerId = currentOwnerId();
      if (!ownerId) return null;
      const entry = await entryQueue.enqueue({ ...input, ownerId, kind, scope });
      // Sent in the background: the entry is already safe in the queue. When it reached the record, the list reloads.
      void runSync();
      return entry;
    },
    [kind, scope, runSync],
  );

  return {
    entries,
    pending: entries.filter((e) => e.status === "pending"),
    failed: entries.filter((e) => e.status === "failed"),
    save,
    syncNow: runSync,
    dismiss: (id: string) => entryQueue.remove(id),
    retry: async (id: string) => {
      await entryQueue.retry(id);
      void runSync();
    },
  };
}
