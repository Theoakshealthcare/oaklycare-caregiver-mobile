import { act, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { AppState } from "react-native";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import { useOfflineSync } from "../src/hooks/useOfflineSync";
import { entryQueue } from "../src/offline";
import { visitDocumentationService } from "../src/services/visitDocumentation.service";
import { fakeAccessToken, resetOfflineQueue, TEST_USER } from "../test-utils/offlineHarness";

const Probe: React.FC = () => {
  useOfflineSync();
  return null;
};

beforeEach(async () => {
  await session.signIn({ accessToken: fakeAccessToken(), refreshToken: "refresh" });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await resetOfflineQueue();
  await session.signOut();
});

describe("automatic sync of the offline queue", () => {
  it("sends a waiting entry when the app starts, and again (ignoring the backoff) when it comes back to the foreground", async () => {
    let listener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_type: string, cb: (state: string) => void) => {
      listener = cb;
      return { remove: jest.fn() };
    }) as never);
    const add = jest.spyOn(visitDocumentationService, "add").mockRejectedValueOnce(new ApiError(0, null, "offline"));
    await entryQueue.enqueue({ ownerId: TEST_USER, kind: "documentation", scope: "visit-1", label: "My documentation", text: "Placeholder offline entry", payload: {} });

    await render(<Probe />);
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1)); // launch: tried, the phone is offline
    expect(entryQueue.getSnapshot()).toHaveLength(1);
    expect(entryQueue.getSnapshot()[0].nextAttemptAt).toBeGreaterThan(Date.now()); // backed off: not due for seconds

    add.mockResolvedValue({} as never); // the connection is back
    await act(async () => {
      listener?.("active"); // the caregiver returns to the app
    });
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(entryQueue.getSnapshot()).toHaveLength(0));
    expect(add.mock.calls[0][2]?.clientEntryId).toBe(add.mock.calls[1][2]?.clientEntryId);
  });

  it("does nothing while nobody is signed in, and never sends another account's entry", async () => {
    await session.signOut();
    const add = jest.spyOn(visitDocumentationService, "add").mockResolvedValue({} as never);
    await entryQueue.enqueue({ ownerId: TEST_USER, kind: "documentation", scope: "visit-1", label: "x", text: "Placeholder", payload: {} });
    await render(<Probe />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(add).not.toHaveBeenCalled();
    await session.signIn({ accessToken: fakeAccessToken("someone-else"), refreshToken: "refresh" });
    await render(<Probe />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(add).not.toHaveBeenCalled(); // the entry belongs to user-1
    expect(entryQueue.getSnapshot()).toHaveLength(1);
  });
});
