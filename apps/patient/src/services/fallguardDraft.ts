import * as SecureStore from "expo-secure-store";

import type { FgDraft } from "@/src/domain/fallguard";

// The draft holds health answers and a date of birth: it goes in the keychain with the tokens, never in plain storage.
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const DRAFT_KEY = "oakly.fallguard_draft";

/** Autosave on this phone. Every call swallows a keychain failure: a draft that cannot be saved must never block the assessment. */
export const fallguardDraftStorage = {
  async load(): Promise<unknown> {
    try {
      const raw = await SecureStore.getItemAsync(DRAFT_KEY, OPTIONS);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async save(draft: FgDraft): Promise<void> {
    try {
      await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify(draft), OPTIONS);
    } catch {
      // Worst case the person starts again after a restart.
    }
  },
  async clear(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(DRAFT_KEY, OPTIONS);
    } catch {
      // Nothing more to do.
    }
  },
};
