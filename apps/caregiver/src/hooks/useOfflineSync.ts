import { useEffect } from "react";
import { AppState } from "react-native";

import { useSession } from "@/src/auth";
import { currentOwnerId, entryQueue, syncNow } from "@/src/offline";

/**
 * Keeps the offline queue moving while the app is open and signed in: syncs at launch and whenever the app comes back to the
 * foreground (ignoring the backoff clock, because the caregiver may just have left airplane mode), and wakes at the time the
 * next retry is due. There is no network-state listener: a failed attempt is the signal that the phone is offline, and the
 * backoff (5 s, 10 s ... 2 min) is how it notices the connection is back.
 */
export function useOfflineSync(): void {
  const signedIn = useSession((s) => s.status === "signedIn");

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const schedule = () => {
      if (timer) clearTimeout(timer);
      const owner = currentOwnerId();
      const due = owner ? entryQueue.nextDueAt(owner) : null;
      if (!alive || due === null) return;
      timer = setTimeout(() => void run(false), Math.max(1_000, due - Date.now()));
    };
    const run = async (force: boolean) => {
      try {
        await entryQueue.load();
        await syncNow(force);
      } catch {
        // The queue never throws on a failed send; a keychain failure here must not crash the app.
      }
      schedule();
    };

    void run(true);
    const unsubscribe = entryQueue.subscribe(schedule);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void run(true);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsubscribe();
      subscription.remove();
    };
  }, [signedIn]);
}
