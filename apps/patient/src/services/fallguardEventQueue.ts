import * as SecureStore from "expo-secure-store";

import { isFinalEventRefusal, type RedFlagEventBody } from "@/src/domain/fallguard";

import { fallguardService } from "./fallguard.service";

// What the Urgent screen did, kept until the server has it: the screen works with no network (SR-1), so the record is queued on the
// phone and sent when there is a connection. Item ids and a time only (no answers, no names); still in the keychain with the draft.
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const EVENT_QUEUE_KEY = "oakly.fallguard_events";
const MAX_QUEUED = 50;

interface Queued {
  userId: string;
  event: RedFlagEventBody;
}

async function load(): Promise<Queued[]> {
  try {
    const raw = await SecureStore.getItemAsync(EVENT_QUEUE_KEY, OPTIONS);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Queued[]).filter((q) => q && typeof q.userId === "string" && q.event) : [];
  } catch {
    return [];
  }
}

async function save(queue: Queued[]): Promise<void> {
  try {
    if (queue.length === 0) await SecureStore.deleteItemAsync(EVENT_QUEUE_KEY, OPTIONS);
    else await SecureStore.setItemAsync(EVENT_QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUED)), OPTIONS);
  } catch {
    // A record that cannot be kept must never get in the way of the Urgent screen.
  }
}

let flushing: Promise<void> | null = null;

/**
 * Sends this person's queued events, oldest first, and removes each one the server stored (200 or 201) or refused for good. A network
 * failure, a 5xx, a 401 or a 429 stops the run and keeps the rest for next time. Events queued by another account are left alone:
 * they are sent only when that account is signed in. Never throws; one run at a time.
 */
export function flushEvents(userId: string): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const queue = await load();
    const remaining: Queued[] = [];
    let stopped = false;
    for (const item of queue) {
      if (item.userId !== userId || stopped) {
        remaining.push(item);
        continue;
      }
      try {
        await fallguardService.recordRedFlagEvent(item.event);
      } catch (error) {
        if (isFinalEventRefusal(error)) continue;
        stopped = true;
        remaining.push(item);
      }
    }
    // Re-read before writing: an event queued while this run was sending must not be lost.
    const latest = await load();
    const sent = new Set(queue.map((q) => q.event.client_event_id));
    const kept = new Set(remaining.map((q) => q.event.client_event_id));
    await save(latest.filter((q) => !sent.has(q.event.client_event_id) || kept.has(q.event.client_event_id)));
  })()
    .catch(() => undefined)
    .finally(() => {
      flushing = null;
    });
  return flushing;
}

/** Keeps the event, then tries to send the queue. Resolves when the attempt is over; never throws. */
export async function queueEvent(userId: string, event: RedFlagEventBody): Promise<void> {
  const queue = await load();
  await save([...queue, { userId, event }]);
  // A run already in flight may have read the queue before this event was added, so look again once it is over.
  await flushEvents(userId);
  await flushEvents(userId);
}

export const eventQueueForTests = { load };
