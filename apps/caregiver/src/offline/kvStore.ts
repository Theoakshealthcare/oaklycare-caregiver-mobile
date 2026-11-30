import * as SecureStore from "expo-secure-store";

/** The small async key-value store the offline queue and the drafts sit on. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/**
 * Care notes and their drafts are health data, so they go in the platform keychain / keystore, the same place the sign-in tokens
 * live, and never in a plain file or AsyncStorage. `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` lets the queue sync in the background
 * after a reboot and keeps the data out of backups and off other devices. One key per entry, so a single note is never a large value.
 */
export const secureKeyValueStore: KeyValueStore = {
  get: (key) => SecureStore.getItemAsync(key, OPTIONS),
  set: (key, value) => SecureStore.setItemAsync(key, value, OPTIONS),
  remove: (key) => SecureStore.deleteItemAsync(key, OPTIONS),
};

/** In memory only: for tests, and as a stand-in where the keychain is unreadable. */
export function memoryKeyValueStore(initial: Record<string, string> = {}): KeyValueStore & { dump(): Record<string, string> } {
  const items = new Map(Object.entries(initial));
  return {
    async get(key) {
      return items.get(key) ?? null;
    },
    async set(key, value) {
      items.set(key, value);
    },
    async remove(key) {
      items.delete(key);
    },
    dump: () => Object.fromEntries(items),
  };
}
