import { ApiError } from "../src/api/errors";
import { createEntryQueue, SessionChangedError, type QueuedEntry } from "../src/offline/entryQueue";
import { memoryKeyValueStore } from "../src/offline/kvStore";

const A = "user-a";
const B = "user-b";
const VISIT = "visit-1";

function build(send: (entry: QueuedEntry) => Promise<void>, options: { bindingProblem?: (e: QueuedEntry) => string | null } = {}) {
  let n = 0;
  const who = { current: A as string | null };
  const store = memoryKeyValueStore();
  const queue = createEntryQueue({ store, send, currentOwnerId: () => who.current, newId: () => `id-${++n}`, ...options });
  return { queue, store, who };
}

const note = (text: string, ownerId = A, scope = VISIT) => ({ ownerId, kind: "documentation" as const, scope, label: "My documentation", text, payload: {} });

describe("the queue never sends an entry under another account", () => {
  it("stops at the next entry when the account switches during a sync, and leaves it untouched on the phone", async () => {
    const sent: string[] = [];
    const harness = build(async (entry) => {
      sent.push(entry.id);
      harness.who.current = B; // user B signs in while the first entry is on the wire
    });
    await harness.queue.enqueue(note("one"));
    await harness.queue.enqueue(note("two"));

    const outcome = await harness.queue.sync(A, { force: true });

    expect(sent).toEqual(["id-1"]); // the second never went out
    expect(outcome).toEqual({ sent: 1, failed: 0, waiting: 0, aborted: true });
    const left = harness.queue.getSnapshot();
    expect(left.map((e) => e.id)).toEqual(["id-2"]);
    expect(left[0]).toMatchObject({ ownerId: A, status: "pending", attempts: 0, failure: null }); // not failed, not penalised
    expect(Object.keys(harness.store.dump())).toContain("oakly.queue.entry.id-2"); // still on the phone
  });

  it("stops when the user signs out during a sync", async () => {
    const sent: string[] = [];
    const harness = build(async (entry) => {
      sent.push(entry.id);
      harness.who.current = null;
    });
    await harness.queue.enqueue(note("one"));
    await harness.queue.enqueue(note("two", A, "visit-2"));
    const outcome = await harness.queue.sync(A, { force: true });
    expect(sent).toEqual(["id-1"]);
    expect(outcome.aborted).toBe(true);
    expect(harness.queue.getSnapshot()).toHaveLength(1);
  });

  it("does not start at all when the signed-in user is not the one the run was started for", async () => {
    const send = jest.fn(async () => undefined);
    const harness = build(send);
    await harness.queue.enqueue(note("one"));
    harness.who.current = B; // a stale caller still holding user A's id
    const outcome = await harness.queue.sync(A, { force: true });
    expect(send).not.toHaveBeenCalled();
    expect(outcome.aborted).toBe(true);
  });

  it("treats a SessionChangedError from the sender as an abort: no attempt counted, no backoff", async () => {
    const harness = build(async () => {
      throw new SessionChangedError();
    });
    await harness.queue.enqueue(note("one"));
    const outcome = await harness.queue.sync(A, { force: true });
    expect(outcome.aborted).toBe(true);
    expect(harness.queue.getSnapshot()[0]).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: 0 });
  });

  it("keeps sending after a token refresh: the user is the same, only the token changed", async () => {
    const sent: string[] = [];
    const harness = build(async (entry) => void sent.push(entry.id)); // currentOwnerId reads the `sub`, not the token string
    await harness.queue.enqueue(note("one"));
    await harness.queue.enqueue(note("two"));
    expect(await harness.queue.sync(A, { force: true })).toEqual({ sent: 2, failed: 0, waiting: 0 });
    expect(sent).toEqual(["id-1", "id-2"]);
  });

  it("a second user's sync waits for the first user's run, then sends only their own entries", async () => {
    const sent: string[] = [];
    let release: () => void = () => undefined;
    const harness = build(async (entry) => {
      sent.push(`${entry.ownerId}:${entry.id}`);
      if (entry.id === "id-1") await new Promise<void>((resolve) => (release = resolve));
    });
    await harness.queue.enqueue(note("a1"));
    await harness.queue.enqueue(note("a2"));
    await harness.queue.enqueue(note("b1", B, "visit-b"));

    const first = harness.queue.sync(A, { force: true });
    while (sent.length === 0) await new Promise((resolve) => setTimeout(resolve, 0)); // A's first entry is on the wire
    harness.who.current = B; // B signs in while A's first entry is in flight
    const second = harness.queue.sync(B, { force: true });
    release();

    expect((await first).aborted).toBe(true);
    expect(await second).toEqual({ sent: 1, failed: 0, waiting: 0 });
    expect(sent).toEqual(["user-a:id-1", "user-b:id-3"]); // A's second entry never went out under B's session
    expect(harness.queue.getSnapshot().map((e) => e.id)).toEqual(["id-2"]);
  });
});

describe("queued entries belong to the account that wrote them", () => {
  it("another account sees none of them, cannot dismiss them and cannot retry them", async () => {
    const harness = build(async () => undefined);
    const mine = await harness.queue.enqueue(note("private care note"));
    expect(harness.queue.visibleTo(A).map((e) => e.id)).toEqual([mine.id]);
    expect(harness.queue.visibleTo(B)).toEqual([]);
    expect(harness.queue.visibleTo(null)).toEqual([]);

    await harness.queue.remove(mine.id, B);
    expect(harness.queue.getSnapshot()).toHaveLength(1);
    await harness.queue.remove(mine.id, A);
    expect(harness.queue.getSnapshot()).toHaveLength(0);
  });

  it("the previous user's entries come back for that user after a restart, and still only for them", async () => {
    const first = build(async () => undefined);
    await first.queue.enqueue(note("kept overnight"));
    const second = createEntryQueue({ store: first.store, send: async () => undefined, currentOwnerId: () => B });
    await second.load();
    expect(second.visibleTo(B)).toEqual([]);
    expect(second.visibleTo(A).map((e) => e.text)).toEqual(["kept overnight"]);
    expect(await second.sync(B, { force: true })).toEqual({ sent: 0, failed: 0, waiting: 0 });
  });

  it("purges one account's entries without touching another's", async () => {
    const harness = build(async () => undefined);
    await harness.queue.enqueue(note("a1"));
    await harness.queue.enqueue(note("b1", B));
    expect(await harness.queue.purge(A)).toBe(1);
    expect(harness.queue.getSnapshot().map((e) => e.text)).toEqual(["b1"]);
    expect(Object.keys(harness.store.dump()).filter((k) => k.includes("entry"))).toEqual(["oakly.queue.entry.id-2"]);
  });

  it("an entry whose scope no longer matches what it was written for is set aside and never sent", async () => {
    const send = jest.fn(async () => undefined);
    const harness = build(send, { bindingProblem: (entry) => (entry.scope === "visit-moved" ? "does not match" : null) });
    await harness.queue.enqueue(note("one", A, "visit-moved"));
    await harness.queue.enqueue(note("two", A, "visit-ok"));
    const outcome = await harness.queue.sync(A, { force: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ sent: 1, failed: 1, waiting: 0 });
    expect(harness.queue.getSnapshot()[0]).toMatchObject({ status: "failed", failure: { code: "entry_binding_mismatch", message: "does not match" } });
  });
});

describe("entries do not wait on the phone for ever", () => {
  const HOUR = 3_600_000;

  it("removes an entry older than the server would accept, from the list and from the keychain, for any user", async () => {
    const clock = { now: 1_000_000 };
    const store = memoryKeyValueStore();
    const make = () => createEntryQueue({ store, send: async () => undefined, currentOwnerId: () => A, now: () => clock.now, newId: (() => { let n = 0; return () => `id-${++n}`; })() });
    const first = make();
    await first.enqueue(note("mine, old"));
    await first.enqueue(note("someone else's, old", B, "visit-b"));
    clock.now += 71 * HOUR;
    await first.enqueue(note("mine, fresh", A, "visit-c"));

    clock.now += 2 * HOUR; // the first two are now 73 h old, the third 2 h
    const restarted = createEntryQueue({ store, send: async () => undefined, currentOwnerId: () => A, now: () => clock.now });
    await restarted.load();
    expect(restarted.getSnapshot().map((e) => e.text)).toEqual(["mine, fresh"]);
    expect(Object.keys(store.dump()).filter((k) => k.includes("entry"))).toEqual(["oakly.queue.entry.id-1".replace("id-1", "id-3")]);
  });

  it("keeps an entry just inside the limit and never sends an expired one", async () => {
    const clock = { now: 5_000_000 };
    const send = jest.fn(async () => undefined);
    const queue = createEntryQueue({ store: memoryKeyValueStore(), send, currentOwnerId: () => A, now: () => clock.now, newId: () => "e1" });
    await queue.enqueue(note("one"));
    clock.now += 72 * HOUR;
    expect(await queue.expire()).toBe(0); // exactly at the limit: kept
    clock.now += 1;
    expect(await queue.sync(A, { force: true })).toEqual({ sent: 0, failed: 0, waiting: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(queue.getSnapshot()).toHaveLength(0);
  });

  it("a failed entry kept for the caregiver to copy expires too", async () => {
    const clock = { now: 1 };
    const queue = createEntryQueue({ store: memoryKeyValueStore(), send: async () => { throw new ApiError(409, { detail: { code: "visit_not_active" } }, "x"); }, currentOwnerId: () => A, now: () => clock.now, newId: () => "f1" });
    await queue.enqueue(note("refused"));
    await queue.sync(A, { force: true });
    expect(queue.getSnapshot()[0].status).toBe("failed");
    clock.now += 73 * HOUR;
    await queue.expire();
    expect(queue.getSnapshot()).toHaveLength(0);
  });
});
