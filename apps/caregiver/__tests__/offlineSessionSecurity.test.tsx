import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import React from "react";

import { queryClient } from "../src/api/queryClient";
import { session } from "../src/auth";
import { useEntryQueue } from "../src/hooks/useEntryQueue";
import { entryQueue, syncNow, waitingEntriesNotice } from "../src/offline";
import { SessionChangedError } from "../src/offline/entryQueue";
import { bindingProblem, sendEntry } from "../src/offline/sender";
import { visitDocumentationService } from "../src/services/visitDocumentation.service";
import { vitalsService } from "../src/services/vitals.service";
import { fakeAccessToken, resetOfflineQueue, TEST_USER } from "../test-utils/offlineHarness";

const OTHER = "user-2";
const doc = (text: string, ownerId = TEST_USER, scope = "visit-1") => ({
  ownerId,
  kind: "documentation" as const,
  scope,
  label: "My documentation",
  text,
  payload: {},
});

beforeEach(async () => {
  await session.signIn({ accessToken: fakeAccessToken(TEST_USER), refreshToken: "refresh" });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await resetOfflineQueue();
  await session.signOut();
});

describe("the real session and the real sender", () => {
  it("an account switch during a sync sends nothing more, and the new account cannot send or see the old one's entries", async () => {
    const add = jest.spyOn(visitDocumentationService, "add").mockImplementationOnce(async () => {
      await session.signIn({ accessToken: fakeAccessToken(OTHER), refreshToken: "refresh-2" }); // another caregiver signs in mid-sync
      return {} as never;
    });
    add.mockResolvedValue({} as never);
    await entryQueue.enqueue(doc("first, written by user-1"));
    await entryQueue.enqueue(doc("second, written by user-1"));

    const outcome = await syncNow(true);

    expect(outcome.aborted).toBe(true);
    expect(add).toHaveBeenCalledTimes(1); // the second entry did not go out under user-2's token
    expect(await syncNow(true)).toEqual({ sent: 0, failed: 0, waiting: 0 }); // user-2 syncing: nothing of user-1's is sent
    expect(add).toHaveBeenCalledTimes(1);
    expect(entryQueue.visibleTo(OTHER)).toEqual([]); // and user-2 sees none of it
    expect(entryQueue.visibleTo(TEST_USER).map((e) => e.text)).toEqual(["second, written by user-1"]); // kept for user-1
  });

  it("a logout during a sync sends nothing more, and the same user finds the entry waiting after signing in again", async () => {
    const add = jest.spyOn(visitDocumentationService, "add").mockImplementationOnce(async () => {
      await session.signOut();
      return {} as never;
    });
    add.mockResolvedValue({} as never);
    await entryQueue.enqueue(doc("first"));
    await entryQueue.enqueue(doc("second"));

    expect((await syncNow(true)).aborted).toBe(true);
    expect(add).toHaveBeenCalledTimes(1);
    expect(await syncNow(true)).toEqual({ sent: 0, failed: 0, waiting: 0 }); // signed out: a no-op

    await session.signIn({ accessToken: fakeAccessToken(TEST_USER, 2), refreshToken: "refresh-3" });
    expect(await syncNow(true)).toEqual({ sent: 1, failed: 0, waiting: 0 });
    expect(add).toHaveBeenCalledTimes(2);
    expect(entryQueue.getSnapshot()).toHaveLength(0);
  });

  it("a token refresh during a sync does not interrupt it: same user, new token", async () => {
    const add = jest.spyOn(visitDocumentationService, "add").mockImplementationOnce(async () => {
      await session.signIn({ accessToken: fakeAccessToken(TEST_USER, 99), refreshToken: "refresh-rotated" }); // what a refresh stores
      return {} as never;
    });
    add.mockResolvedValue({} as never);
    await entryQueue.enqueue(doc("first"));
    await entryQueue.enqueue(doc("second"));

    expect(await syncNow(true)).toEqual({ sent: 2, failed: 0, waiting: 0 });
    expect(add).toHaveBeenCalledTimes(2);
  });

  it("the sender itself refuses to make the call when the token is not the author's", async () => {
    const add = jest.spyOn(visitDocumentationService, "add").mockResolvedValue({} as never);
    const entry = await entryQueue.enqueue(doc("written by user-1"));
    await session.signIn({ accessToken: fakeAccessToken(OTHER), refreshToken: "refresh-2" });
    await expect(sendEntry(entry)).rejects.toBeInstanceOf(SessionChangedError);
    await session.signOut();
    await expect(sendEntry(entry)).rejects.toBeInstanceOf(SessionChangedError);
    expect(add).not.toHaveBeenCalled();
  });

  it("a reading is only sent for its own patient and for the user who recorded it", async () => {
    const create = jest.spyOn(vitalsService, "create").mockResolvedValue({} as never);
    const reading = (patientId: string, recordedByUserId: string) => ({ vital: { patientId, recordedByUserId, vital_type: "heart_rate", value: "72", unit: "bpm", notes: null } });
    const base = { ownerId: TEST_USER, kind: "vital" as const, label: "Heart rate reading", text: "Heart rate: 72 bpm" };
    await entryQueue.enqueue({ ...base, scope: "patient-1", payload: reading("patient-2", TEST_USER) }); // another patient than its scope
    await entryQueue.enqueue({ ...base, scope: "patient-3", payload: reading("patient-3", OTHER) }); // recorded in someone else's name
    await entryQueue.enqueue({ ...base, scope: "patient-4", payload: reading("patient-4", TEST_USER) });

    expect(await syncNow(true)).toEqual({ sent: 1, failed: 2, waiting: 0 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ patientId: "patient-4", recordedByUserId: TEST_USER });
    expect(entryQueue.getSnapshot().every((e) => e.status === "failed" && e.failure?.code === "entry_binding_mismatch")).toBe(true);
    expect(bindingProblem(entryQueue.getSnapshot()[0])).not.toBeNull();
  });
});

describe("what a second caregiver on the same phone sees", () => {
  const Probe: React.FC<{ onEntries: (texts: string[]) => void }> = ({ onEntries }) => {
    const { entries } = useEntryQueue("documentation", "visit-1");
    onEntries(entries.map((e) => e.text));
    return null;
  };

  it("lists only their own entries, and warns a caregiver about their own waiting entries only", async () => {
    await entryQueue.enqueue(doc("user-1's private care note"));
    await entryQueue.enqueue(doc("user-2's own note", OTHER));
    expect(waitingEntriesNotice()).toMatch(/^1 care entry has not reached Oakly yet/);

    await session.signIn({ accessToken: fakeAccessToken(OTHER), refreshToken: "refresh-2" });
    let seen: string[] = [];
    await render(
      <QueryClientProvider client={queryClient}>
        <Probe onEntries={(texts) => (seen = texts)} />
      </QueryClientProvider>,
    );
    expect(seen).toEqual(["user-2's own note"]);
    expect(JSON.stringify(seen)).not.toContain("user-1");

    await session.signOut();
    expect(waitingEntriesNotice()).toBeNull(); // nobody signed in: nothing to warn about, nothing shown
  });
});

describe("the token checked is the token sent", () => {
  const entryFor = async () => entryQueue.enqueue(doc("written by user-1"));
  const okFetch = () => jest.spyOn(globalThis, "fetch").mockImplementation((async () => new Response(JSON.stringify({ id: "n1" }), { status: 201, headers: { "content-type": "application/json" } })) as never);

  it("an account switch right after the owner check cannot change the Authorization header of the call", async () => {
    const entry = await entryFor();
    const own = fakeAccessToken(TEST_USER);
    const theirs = fakeAccessToken(OTHER);
    // the session answers user-1 for the check, then user-2 for any later read (the switch lands between check and request)
    jest.spyOn(session, "getAccessToken").mockReturnValueOnce(own).mockReturnValue(theirs);
    const fetchMock = okFetch();

    await sendEntry(entry);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.headers.get("Authorization")).toBe(`Bearer ${own}`); // user-1's token, pinned; never user-2's
  });

  it("a 401 whose refresh returns another account's token is not re-sent", async () => {
    const entry = await entryFor();
    const own = fakeAccessToken(TEST_USER);
    jest.spyOn(session, "getAccessToken").mockReturnValue(own);
    jest.spyOn(session, "refresh").mockResolvedValue(fakeAccessToken(OTHER)); // the refresh now belongs to another account
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((async () => new Response("{}", { status: 401, headers: { "content-type": "application/json" } })) as never);

    await expect(sendEntry(entry)).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1); // no second request under user-2's token
  });

  it("a 401 whose refresh is the same user's new token is re-sent once", async () => {
    const entry = await entryFor();
    const own = fakeAccessToken(TEST_USER);
    const renewed = fakeAccessToken(TEST_USER, 2);
    jest.spyOn(session, "getAccessToken").mockReturnValue(own);
    jest.spyOn(session, "refresh").mockResolvedValue(renewed);
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((async (request: Request) =>
      request.headers.get("Authorization") === `Bearer ${renewed}`
        ? new Response(JSON.stringify({ id: "n1" }), { status: 201, headers: { "content-type": "application/json" } })
        : new Response("{}", { status: 401, headers: { "content-type": "application/json" } })) as never);

    await expect(sendEntry(entry)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
