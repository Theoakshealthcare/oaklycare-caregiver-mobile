import { classifyFailure } from "./explainFailure";
import type { KeyValueStore } from "./kvStore";

/** Which write the entry becomes on the server. */
export type EntryKind = "documentation" | "observation" | "vital" | "booking_note";

export type EntryStatus = "pending" | "failed";

/**
 * One care entry that was saved on the phone and has not reached the record yet. `id` is the client entry id: the
 * idempotency key sent with every attempt, so a retry can never write the entry twice.
 */
export interface QueuedEntry {
  id: string;
  /** The signed-in user who wrote it. Only that user's session sends it. */
  ownerId: string;
  kind: EntryKind;
  /** The ordering key: entries with the same scope (a visit, a plan, a patient) are sent in the order they were saved. */
  scope: string;
  /** What the caregiver sees on the card, e.g. "My documentation". */
  label: string;
  /** The text to show and to copy. */
  text: string;
  /** What the sender needs to make the call (ids, category, reading). */
  payload: Record<string, unknown>;
  /** The phone's clock when the caregiver tapped Save (ISO, UTC). The server judges the note window by it. */
  clientCreatedAt: string;
  /** The earlier saved entry this one continues, when it is a follow-up. */
  addendumToId: string | null;
  status: EntryStatus;
  attempts: number;
  /** Epoch ms: not before this time (backoff). */
  nextAttemptAt: number;
  /** Set when status is `failed`: why it can never succeed, in words for the caregiver. */
  failure: { code: string | null; message: string } | null;
}

export type NewEntry = Pick<QueuedEntry, "ownerId" | "kind" | "scope" | "label" | "text" | "payload"> & {
  addendumToId?: string | null;
  /** Reuse an id (a test, or a draft re-save); otherwise one is minted. */
  id?: string;
};

/**
 * Thrown by `send` (or by the queue itself) when the signed-in user is no longer the entry's author: the user signed out, or
 * another account signed in. The run stops without touching the entry: it is neither sent, failed nor penalised.
 */
export class SessionChangedError extends Error {
  constructor() {
    super("The signed-in account changed while the queue was syncing.");
    this.name = "SessionChangedError";
  }
}

export interface QueueDeps {
  store: KeyValueStore;
  /**
   * Who is signed in right now (the `sub` of the live access token), or null when nobody is. Asked before EVERY entry is sent,
   * because the call uses whatever token is current at that moment: an entry must never go out under another account's token.
   */
  currentOwnerId: () => string | null;
  /**
   * Whether the entry still matches what it was written for (its visit, plan or patient). A string is the reason it does not:
   * the entry is then set aside as failed and is never sent.
   */
  bindingProblem?: (entry: QueuedEntry) => string | null;
  /** Makes the call. Resolves when the server has the entry (created or already had it); throws an `ApiError` otherwise. */
  send: (entry: QueuedEntry) => Promise<void>;
  /** Called once an entry reached the record (refresh the lists that show it). */
  onSynced?: (entry: QueuedEntry) => void;
  now?: () => number;
  newId?: () => string;
  /** Seconds before attempt n+1 after n failures. */
  backoffMs?: (attempts: number) => number;
  /** Entries older than this many hours (by the phone's clock when they were saved) are removed. Default `MAX_ENTRY_AGE_HOURS`. */
  maxAgeHours?: number;
}

export interface SyncOutcome {
  sent: number;
  failed: number;
  waiting: number;
  /** Present (true) only when the run stopped because the signed-in account changed or signed out. */
  aborted?: boolean;
}

export const BINDING_CODE = "entry_binding_mismatch";

/**
 * How long an entry may wait on the phone. The server refuses an entry written more than `NOTES_OFFLINE_MAX_AGE_HOURS` (72) ago, so
 * an older one can never be accepted; keeping it would leave a care note in the shared keychain for ever (after a logout, nobody
 * signs in again to send it). It is removed instead.
 */
export const MAX_ENTRY_AGE_HOURS = 72;

const INDEX_KEY = "oakly.queue.index";
const entryKey = (id: string) => `oakly.queue.entry.${id}`;

/** 5 s, 10 s, 20 s ... capped at 2 minutes. There is no network-state listener, so the retry timer is the reconnect detector. */
export function defaultBackoffMs(attempts: number): number {
  return Math.min(5_000 * 2 ** Math.max(0, attempts - 1), 120_000);
}

/** A random v4-style id for the client entry id. It makes a retry idempotent; it is not a secret. */
export function newEntryId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function createEntryQueue(deps: QueueDeps) {
  const now = deps.now ?? Date.now;
  const backoff = deps.backoffMs ?? defaultBackoffMs;
  const mint = deps.newId ?? newEntryId;
  const maxAgeMs = (deps.maxAgeHours ?? MAX_ENTRY_AGE_HOURS) * 3_600_000;

  let order: string[] = [];
  const byId = new Map<string, QueuedEntry>();
  let loaded: Promise<void> | null = null;
  let running: { owner: string; promise: Promise<SyncOutcome> } | null = null;
  let snapshot: readonly QueuedEntry[] = [];
  const listeners = new Set<() => void>();

  const publish = () => {
    snapshot = order.map((id) => byId.get(id)).filter((e): e is QueuedEntry => e !== undefined);
    listeners.forEach((l) => l());
  };

  const writeIndex = () => deps.store.set(INDEX_KEY, JSON.stringify(order));
  const writeEntry = (entry: QueuedEntry) => deps.store.set(entryKey(entry.id), JSON.stringify(entry));

  /** Read what the last run of the app left on the phone. Idempotent; every other call waits for it. */
  function load(): Promise<void> {
    loaded ??= (async () => {
      let ids: string[] = [];
      try {
        const raw = await deps.store.get(INDEX_KEY);
        ids = raw ? (JSON.parse(raw) as string[]) : [];
      } catch {
        ids = [];
      }
      for (const id of ids) {
        try {
          const raw = await deps.store.get(entryKey(id));
          if (!raw) continue;
          const entry = JSON.parse(raw) as QueuedEntry;
          if (!byId.has(entry.id)) {
            byId.set(entry.id, entry);
            order.push(entry.id);
          }
        } catch {
          // An unreadable entry is skipped here; its key stays in the store untouched.
        }
      }
      publish();
      await expire();
    })();
    return loaded;
  }

  /** Remove every entry (any user's, any status) that has waited longer than the server would still accept. */
  async function expire(): Promise<number> {
    const stale = [...byId.values()].filter((e) => {
      const saved = Date.parse(e.clientCreatedAt);
      return Number.isFinite(saved) && now() - saved > maxAgeMs;
    });
    for (const entry of stale) await removeEntry(entry.id); // not `remove`: that waits for `load`, and expire runs inside it
    return stale.length;
  }

  async function enqueue(input: NewEntry): Promise<QueuedEntry> {
    await load();
    const entry: QueuedEntry = {
      id: input.id ?? mint(),
      ownerId: input.ownerId,
      kind: input.kind,
      scope: input.scope,
      label: input.label,
      text: input.text,
      payload: input.payload,
      clientCreatedAt: new Date(now()).toISOString(),
      addendumToId: input.addendumToId ?? null,
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      failure: null,
    };
    // The entry is written to the keychain before anything else happens: a crash after this line loses nothing.
    await writeEntry(entry);
    byId.set(entry.id, entry);
    order = [...order, entry.id];
    await writeIndex();
    publish();
    return entry;
  }

  async function removeEntry(id: string): Promise<void> {
    if (!byId.has(id)) return;
    byId.delete(id);
    order = order.filter((x) => x !== id);
    await writeIndex();
    await deps.store.remove(entryKey(id));
    publish();
  }

  /** Take an entry off the phone. With `ownerId`, only that user's own entry: nobody dismisses another account's entry. */
  async function remove(id: string, ownerId?: string): Promise<void> {
    await load();
    const entry = byId.get(id);
    if (!entry || (ownerId !== undefined && entry.ownerId !== ownerId)) return;
    await removeEntry(id);
  }

  async function update(entry: QueuedEntry): Promise<void> {
    byId.set(entry.id, entry);
    await writeEntry(entry);
    publish();
  }

  async function run(ownerId: string, force: boolean): Promise<SyncOutcome> {
    await load();
    await expire();
    const outcome: SyncOutcome = { sent: 0, failed: 0, waiting: 0 };
    const abort = (): SyncOutcome => ({ ...outcome, aborted: true });
    const scopes = new Map<string, QueuedEntry[]>();
    for (const entry of snapshot) {
      if (entry.ownerId !== ownerId || entry.status !== "pending") continue;
      scopes.set(entry.scope, [...(scopes.get(entry.scope) ?? []), entry]);
    }
    for (const entries of scopes.values()) {
      // One scope is sent in the order it was saved. A transient failure stops the scope (the later ones must not overtake);
      // a permanent one is set aside, because it says nothing about the entries after it.
      for (const queued of entries) {
        const entry = byId.get(queued.id);
        if (!entry || entry.status !== "pending") continue;
        // The run was started for one user. If anybody else is signed in now, or nobody, it ends here: the next call goes out
        // under whatever token is current, and that must be the author's.
        if (deps.currentOwnerId() !== ownerId || entry.ownerId !== ownerId) return abort();
        if (!force && entry.nextAttemptAt > now()) {
          outcome.waiting += 1;
          break;
        }
        const mismatch = deps.bindingProblem?.(entry) ?? null;
        if (mismatch !== null) {
          await update({ ...entry, status: "failed", attempts: entry.attempts + 1, failure: { code: BINDING_CODE, message: mismatch } });
          outcome.failed += 1;
          continue;
        }
        try {
          await deps.send(entry);
        } catch (error) {
          if (error instanceof SessionChangedError) return abort();
          const verdict = classifyFailure(error);
          if (verdict.kind === "permanent") {
            await update({ ...entry, status: "failed", attempts: entry.attempts + 1, failure: { code: verdict.code, message: verdict.message } });
            outcome.failed += 1;
            continue;
          }
          const attempts = entry.attempts + 1;
          await update({ ...entry, attempts, nextAttemptAt: now() + backoff(attempts) });
          outcome.waiting += 1;
          break;
        }
        await remove(entry.id);
        outcome.sent += 1;
        deps.onSynced?.(entry);
      }
    }
    return outcome;
  }

  /**
   * Send what is due for this user, in order per scope. One run at a time. A second call for the SAME user while one is running
   * waits for it and returns its outcome (the server's idempotency would make a double send harmless, but there is no reason to
   * risk it). A call for ANOTHER user waits for the running one (which stops at its next entry, because the account changed) and
   * then sends that user's own entries: it never gets, and never shares, the other user's run. `force` ignores the backoff clock
   * ("Sync now", app foregrounded).
   */
  function sync(ownerId: string, options: { force?: boolean } = {}): Promise<SyncOutcome> {
    if (running && running.owner === ownerId) return running.promise;
    const previous = running?.promise.catch(() => undefined) ?? Promise.resolve();
    const promise: Promise<SyncOutcome> = previous.then(() => run(ownerId, options.force === true)).finally(() => {
      if (running?.promise === promise) running = null;
    });
    running = { owner: ownerId, promise };
    return promise;
  }

  /** Put a failed entry back in the queue (the caregiver chose to try again). With `ownerId`, only that user's own entry. */
  async function retry(id: string, ownerId?: string): Promise<void> {
    await load();
    const entry = byId.get(id);
    if (!entry || entry.status !== "failed" || (ownerId !== undefined && entry.ownerId !== ownerId)) return;
    await update({ ...entry, status: "pending", failure: null, nextAttemptAt: 0 });
  }

  /** Earliest time a pending entry of this user becomes due, or null. */
  function nextDueAt(ownerId: string): number | null {
    const times = snapshot.filter((e) => e.ownerId === ownerId && e.status === "pending").map((e) => e.nextAttemptAt);
    return times.length ? Math.min(...times) : null;
  }

  /** The entries this user wrote. Nobody else's are ever returned: a different account on the same phone sees none of them. */
  function visibleTo(ownerId: string | null): QueuedEntry[] {
    return ownerId === null ? [] : snapshot.filter((e) => e.ownerId === ownerId);
  }

  /** Delete everything this user left on the phone (their account was deleted). Other users' entries are untouched. */
  async function purge(ownerId: string): Promise<number> {
    await load();
    const mine = snapshot.filter((e) => e.ownerId === ownerId);
    for (const entry of mine) await remove(entry.id, ownerId);
    return mine.length;
  }

  return {
    load,
    enqueue,
    remove,
    retry,
    sync,
    nextDueAt,
    visibleTo,
    purge,
    expire,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type EntryQueue = ReturnType<typeof createEntryQueue>;
