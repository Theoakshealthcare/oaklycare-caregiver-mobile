import { ApiError } from "../src/api/errors";
import { createEntryQueue, defaultBackoffMs, type QueuedEntry } from "../src/offline/entryQueue";
import { memoryKeyValueStore } from "../src/offline/kvStore";
import { classifyFailure } from "../src/offline/explainFailure";
import { ownerIdFromToken } from "../src/offline/ownerId";
import { fakeAccessToken } from "../test-utils/offlineHarness";

const OWNER = "user-1";
const VISIT = "visit-1";

function build(send: (entry: QueuedEntry) => Promise<void>, store = memoryKeyValueStore(), clock = { now: 1_000_000 }) {
  let n = 0;
  const synced: QueuedEntry[] = [];
  const who = { current: OWNER as string | null };
  const queue = createEntryQueue({
    store,
    send,
    currentOwnerId: () => who.current,
    now: () => clock.now,
    newId: () => `id-${++n}`,
    onSynced: (e) => synced.push(e),
  });
  return { queue, store, clock, synced, who };
}

const note = (text: string, scope = VISIT) => ({ ownerId: OWNER, kind: "documentation" as const, scope, label: "My documentation", text, payload: {} });
const offline = () => new ApiError(0, null, "Can't reach Oakly.");
const refused = (status: number, code: string) => new ApiError(status, { detail: { code, message: "x" } }, "refused");

describe("the offline entry queue", () => {
  it("saves an entry to the store before anything is sent, with the phone's clock and an idempotency key", async () => {
    const { queue, store } = build(async () => undefined);
    const entry = await queue.enqueue(note("Placeholder one"));
    expect(entry.id).toBe("id-1");
    expect(entry.clientCreatedAt).toBe(new Date(1_000_000).toISOString());
    expect(entry.status).toBe("pending");
    const dump = store.dump();
    expect(Object.keys(dump).sort()).toEqual(["oakly.queue.entry.id-1", "oakly.queue.index"]);
    expect(JSON.parse(dump["oakly.queue.entry.id-1"]).text).toBe("Placeholder one");
  });

  it("keeps an entry when the phone is offline and sends it when the connection is back (same key every time)", async () => {
    const seen: string[] = [];
    let online = false;
    const { queue, clock, synced } = build(async (entry) => {
      seen.push(entry.id);
      if (!online) throw offline();
    });
    await queue.enqueue(note("Placeholder one"));

    expect(await queue.sync(OWNER)).toEqual({ sent: 0, failed: 0, waiting: 1 });
    expect(queue.getSnapshot()).toHaveLength(1);
    expect(queue.getSnapshot()[0]).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: 1_000_000 + defaultBackoffMs(1) });

    // not due yet: nothing is tried (the backoff holds)
    await queue.sync(OWNER);
    expect(seen).toEqual(["id-1"]);

    online = true;
    clock.now += defaultBackoffMs(1);
    expect(await queue.sync(OWNER)).toEqual({ sent: 1, failed: 0, waiting: 0 });
    expect(seen).toEqual(["id-1", "id-1"]); // the same idempotency key on the retry
    expect(queue.getSnapshot()).toHaveLength(0);
    expect(synced.map((e) => e.id)).toEqual(["id-1"]);
  });

  it("survives an app restart: a new queue on the same store finds the entry and syncs it", async () => {
    const store = memoryKeyValueStore();
    const first = build(async () => {
      throw offline();
    }, store);
    await first.queue.enqueue(note("Placeholder one"));
    await first.queue.enqueue(note("Placeholder two"));

    const sent: string[] = [];
    const second = build(async (entry) => void sent.push(entry.text), store);
    await second.queue.load();
    expect(second.queue.getSnapshot().map((e) => e.text)).toEqual(["Placeholder one", "Placeholder two"]);
    await second.queue.sync(OWNER, { force: true });
    expect(sent).toEqual(["Placeholder one", "Placeholder two"]);
    expect(store.dump()["oakly.queue.index"]).toBe("[]");
  });

  it("sends a visit's entries in the order they were saved, and a transient failure stops the ones behind it", async () => {
    const sent: string[] = [];
    let failFirst = true;
    const { queue } = build(async (entry) => {
      if (entry.text === "first" && failFirst) throw offline();
      sent.push(entry.text);
    });
    await queue.enqueue(note("first"));
    await queue.enqueue(note("second"));
    await queue.enqueue(note("elsewhere", "visit-2"));

    await queue.sync(OWNER, { force: true });
    expect(sent).toEqual(["elsewhere"]); // the other visit is not held up; "second" did not overtake "first"

    failFirst = false;
    await queue.sync(OWNER, { force: true });
    expect(sent).toEqual(["elsewhere", "first", "second"]);
  });

  it("never sends the same entry twice when sync is called while one is running", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { queue } = build(async () => {
      calls += 1;
      await gate;
    });
    await queue.enqueue(note("Placeholder one"));
    const a = queue.sync(OWNER, { force: true });
    const b = queue.sync(OWNER, { force: true });
    release();
    await Promise.all([a, b]);
    expect(calls).toBe(1);
  });

  it("treats a replay the server already stored as success (a crash after the send, before the removal)", async () => {
    const store = memoryKeyValueStore();
    const first = build(async () => undefined, store);
    await first.queue.enqueue(note("Placeholder one"));
    // the app died after the server stored it; on restart the same entry is sent again and the server answers 200
    const second = build(async () => undefined, store);
    await second.queue.load();
    expect(await second.queue.sync(OWNER, { force: true })).toMatchObject({ sent: 1 });
    expect(second.queue.getSnapshot()).toHaveLength(0);
  });

  it("keeps an entry the server refused for good, with the reason in plain words, and never retries it", async () => {
    let calls = 0;
    const { queue } = build(async () => {
      calls += 1;
      throw refused(409, "visit_not_active");
    });
    await queue.enqueue(note("Placeholder one"));
    await queue.enqueue(note("Placeholder two"));
    const outcome = await queue.sync(OWNER, { force: true });
    expect(outcome).toEqual({ sent: 0, failed: 2, waiting: 0 }); // a permanent failure does not block the entry behind it
    const [one] = queue.getSnapshot();
    expect(one.status).toBe("failed");
    expect(one.text).toBe("Placeholder one"); // kept for the caregiver to copy
    expect(one.failure?.message).toMatch(/note window had already closed/);
    expect(one.failure?.message).toMatch(/kept on this phone/);

    await queue.sync(OWNER, { force: true });
    expect(calls).toBe(2); // not retried

    await queue.retry(one.id); // the caregiver chose Try again
    expect(queue.getSnapshot()[0]).toMatchObject({ status: "pending", failure: null });
  });

  it("only sends the signed-in user's entries and leaves another account's alone", async () => {
    const sent: string[] = [];
    const { queue } = build(async (entry) => void sent.push(entry.ownerId));
    await queue.enqueue(note("mine"));
    await queue.enqueue({ ...note("theirs"), ownerId: "user-2" });
    await queue.sync(OWNER, { force: true });
    expect(sent).toEqual([OWNER]);
    expect(queue.getSnapshot().map((e) => e.text)).toEqual(["theirs"]);
  });

  it("removes an entry the caregiver dismissed, from the list and from the store", async () => {
    const { queue, store } = build(async () => {
      throw refused(404, "not_found");
    });
    const entry = await queue.enqueue(note("Placeholder one"));
    await queue.sync(OWNER, { force: true });
    await queue.remove(entry.id);
    expect(queue.getSnapshot()).toHaveLength(0);
    expect(Object.keys(store.dump()).filter((k) => k.includes("entry"))).toEqual([]);
  });

  it("tells subscribers about every change", async () => {
    const { queue } = build(async () => undefined);
    const calls: number[] = [];
    queue.subscribe(() => calls.push(queue.getSnapshot().length));
    await queue.enqueue(note("one"));
    await queue.sync(OWNER, { force: true });
    expect(calls).toEqual([0, 1, 0]); // the first 0 is the load of an empty phone
  });
});

describe("what counts as 'try again later' and what can never succeed", () => {
  it.each([
    ["no connection", offline()],
    ["a server outage", new ApiError(503, null, "x")],
    ["a rate limit", new ApiError(429, null, "x")],
    ["a request timeout", new ApiError(408, null, "x")],
    ["an expired session (the client refreshes and retries)", new ApiError(401, null, "x")],
    ["a failure inside the app", new Error("boom")],
  ])("%s is transient", (_name, error) => {
    expect(classifyFailure(error)).toEqual({ kind: "transient" });
  });

  it.each([
    [409, "visit_not_active", /note window had already closed/],
    [404, "not_found", /can no longer find this visit/],
    [409, "plan_not_editable", /care plan is closed/],
    [422, "addendum_target_invalid", /no longer available/],
    [403, null, /can no longer add/],
    [422, null, /could not accept/],
  ])("%s %s is permanent, explained in words and with the text kept", (status, code, words) => {
    const body = code ? { detail: { code, message: "x" } } : { detail: "x" };
    const verdict = classifyFailure(new ApiError(status, body, "x"));
    expect(verdict).toMatchObject({ kind: "permanent", code });
    expect((verdict as { message: string }).message).toMatch(words);
    expect((verdict as { message: string }).message).toMatch(/kept on this phone/);
  });
});

describe("the owner id", () => {
  it("is read from the token with no network", () => {
    expect(ownerIdFromToken(fakeAccessToken("user-9"))).toBe("user-9");
  });
  it("is null for anything that is not a token", () => {
    expect(ownerIdFromToken(null)).toBeNull();
    expect(ownerIdFromToken("access")).toBeNull();
    expect(ownerIdFromToken("a.b.c")).toBeNull();
  });
});
