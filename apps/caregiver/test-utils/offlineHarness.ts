import * as SecureStore from "expo-secure-store";

import { entryQueue } from "../src/offline";

/** A token the offline queue can read the user id from (`sub`). Not verifiable; no test sends it to a real server. */
export function fakeAccessToken(userId = "user-1", issuedAt = 1): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${encode({ alg: "none" })}.${encode({ sub: userId, iat: issuedAt })}.signature`;
}

export const TEST_USER = "user-1";

/** The queue is one object for the whole app, so a test that saves an entry removes what it left before the next one. */
export async function resetOfflineQueue(): Promise<void> {
  await entryQueue.load();
  for (const entry of [...entryQueue.getSnapshot()]) await entryQueue.remove(entry.id);
  (SecureStore as unknown as { __clear?: () => void }).__clear?.(); // drafts too
}
