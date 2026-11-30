import type { KeyValueStore } from "./kvStore";

/** A draft the caregiver was typing: kept on the phone until Save, so a crash or an app kill loses nothing. */
export interface Draft {
  text: string;
  /** Epoch ms of the last autosave. */
  savedAt: number;
}

const draftKey = (ownerId: string, key: string) => `oakly.draft.${ownerId}.${key}`;

/** How often a changed draft is written to the keychain while the caregiver types. */
export const AUTOSAVE_MS = 3_000;

export function createDraftStore(store: KeyValueStore, now: () => number = Date.now) {
  return {
    async load(ownerId: string, key: string): Promise<Draft | null> {
      try {
        const raw = await store.get(draftKey(ownerId, key));
        if (!raw) return null;
        const draft = JSON.parse(raw) as Draft;
        return typeof draft.text === "string" && draft.text.length > 0 ? draft : null;
      } catch {
        return null;
      }
    },
    async save(ownerId: string, key: string, text: string): Promise<Draft | null> {
      if (!text.trim()) {
        await store.remove(draftKey(ownerId, key));
        return null;
      }
      const draft: Draft = { text, savedAt: now() };
      await store.set(draftKey(ownerId, key), JSON.stringify(draft));
      return draft;
    },
    clear(ownerId: string, key: string): Promise<void> {
      return store.remove(draftKey(ownerId, key));
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
