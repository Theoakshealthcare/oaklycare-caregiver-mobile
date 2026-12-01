import { act, render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import React from "react";

import { queryKeys } from "../src/api/keys";
import { queryClient } from "../src/api/queryClient";
import AppRuntime from "../src/navigation/AppRuntime";
import { parseBankDecision, parseJobOffer } from "../src/push/registration";

const mockNavigate = jest.fn();
jest.mock("../src/navigation/navigationRef", () => ({
  navigationRef: { isReady: () => true, navigate: (...args: unknown[]) => mockNavigate(...args) },
}));
jest.mock("../src/hooks/queries", () => ({
  ...jest.requireActual("../src/hooks/queries"),
  useCaregiverHome: () => ({ data: { profile_status: "approved", is_available: false, today_visits: [], open_offers: [] } }),
}));
jest.mock("../src/supply/permissionState", () => ({
  locationPermissionStore: { getState: () => ({ refresh: jest.fn() }) },
  useLocationPermissions: () => ({ foreground: true, background: false, loaded: true }),
}));
jest.mock("../src/supply/backgroundLocationTask", () => ({ startVisitUpdates: jest.fn(async () => {}), stopVisitUpdates: jest.fn(async () => {}) }));
jest.mock("../src/supply/foregroundTracker", () => ({
  createExpoForegroundTracker: () => ({ start: jest.fn(async () => {}), stop: jest.fn() }),
  readCurrentPosition: jest.fn(async () => null),
}));

/** The pushes the backend sent to a fake Expo in its capture run (`docs/fe-captures/caregiver/975` and `979`, placeholder token). */
type Capture = { request: { body: { data: Record<string, string>; title: string; body: string }[][] } };
const approvedPush = (require("../test-utils/captures/bank-decision/975-push-after-approval.json") as Capture).request.body[0][0];
const rejectedPush = (require("../test-utils/captures/bank-decision/979-push-after-rejection.json") as Capture).request.body[0][0];

const tap = (id: string, data: unknown) => ({ notification: { request: { identifier: id, content: { data } } } });
const onTap = () => (Notifications.addNotificationResponseReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (r: unknown) => void;
const onReceived = () => (Notifications.addNotificationReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (n: unknown) => void;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("the payout-account decision push (backend captures 975 and 979)", () => {
  let invalidate: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    invalidate = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  const invalidated = () => invalidate.mock.calls.map(([filter]) => (filter as { queryKey: unknown[] }).queryKey);

  it("is parsed from the captured data and is not mistaken for an offer", () => {
    expect(parseBankDecision(approvedPush.data)).toBe("approved");
    expect(parseBankDecision(rejectedPush.data)).toBe("rejected");
    expect(parseJobOffer(approvedPush.data)).toBeNull();
    expect(parseJobOffer(rejectedPush.data)).toBeNull();
  });

  it.each([
    ["approved", approvedPush],
    ["rejected", rejectedPush],
  ])("a tap on the %s push reads the wallet and bank account again and opens the Bank account screen, once", async (_name, push) => {
    await render(<AppRuntime />);
    await flush();
    onTap()(tap("b1", push.data));
    onTap()(tap("b1", push.data)); // the same notification delivered twice
    await flush();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("BankDetails");
    expect(invalidated()).toEqual(expect.arrayContaining([queryKeys.wallet, queryKeys.bankAccount]));
  });

  it("a push that arrives while the app is open refreshes the wallet and bank account without navigating", async () => {
    await render(<AppRuntime />);
    await flush();
    onReceived()({ request: { content: { data: rejectedPush.data, title: rejectedPush.title, body: rejectedPush.body } } });
    await flush();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(invalidated()).toEqual(expect.arrayContaining([queryKeys.wallet, queryKeys.bankAccount]));
  });
});
