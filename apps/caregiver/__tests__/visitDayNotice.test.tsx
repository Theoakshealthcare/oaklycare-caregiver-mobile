import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import React from "react";

import { session } from "../src/auth";
import { queryKeys } from "../src/api/keys";
import { queryClient } from "../src/api/queryClient";
import { notificationView } from "../src/account/notificationModel";
import AppRuntime from "../src/navigation/AppRuntime";
import { bannerStore } from "../src/push/banner";
import { parseBookingRescheduled, parseJobOffer, parseVisitDayRescheduled } from "../src/push/registration";
import Notifications_ from "../src/screens/account/Notifications";
import { notificationService, type CaregiverNotification } from "../src/services/notification.service";

const mockNavigate = jest.fn();
jest.mock("../src/navigation/navigationRef", () => ({
  navigationRef: { isReady: () => true, navigate: (...args: unknown[]) => mockNavigate(...args) },
}));
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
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

/** The push and the notice of the backend's series reschedule capture run (`series-reschedule/007` and `009`, placeholder data). */
const pushCap = require("../test-utils/captures/series-reschedule/007-expo-push-to-caregiver.json").observed as { title: string; body: string; data: Record<string, string> }[];
const noticeCap = require("../test-utils/captures/series-reschedule/009-c-notifications-notice.json").response.body[0] as CaregiverNotification;
const [dayPush] = pushCap;

const tap = (id: string, data: unknown) => ({ notification: { request: { identifier: id, content: { data } } } });
const onTap = () => (Notifications.addNotificationResponseReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (r: unknown) => void;
const onReceived = () => (Notifications.addNotificationReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (n: unknown) => void;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("the 'visit day moved' push (series reschedule capture 007)", () => {
  it("is parsed from the captured data and is not mistaken for an offer, a chat message or the released-visit push", () => {
    expect(parseVisitDayRescheduled(dayPush.data)).toEqual({ bookingId: dayPush.data.booking_id });
    expect(parseBookingRescheduled(dayPush.data)).toBeNull(); // a different type: the booking is still theirs
    expect(parseJobOffer(dayPush.data)).toBeNull();
    expect(parseVisitDayRescheduled({ type: "booking_visit_day_rescheduled" })).toBeNull();
    expect(parseVisitDayRescheduled({ type: "booking_visit_day_rescheduled", booking_id: "" })).toBeNull();
    expect(parseVisitDayRescheduled(null)).toBeNull();
  });

  describe("in the app", () => {
    let invalidate: jest.SpyInstance;
    beforeEach(() => {
      jest.clearAllMocks();
      bannerStore.getState().hide();
      invalidate = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
    });
    afterEach(() => jest.restoreAllMocks());
    const invalidated = () => invalidate.mock.calls.map(([filter]) => (filter as { queryKey: unknown[] }).queryKey);

    it("a tap opens the bookings list once, after reading home, the schedule and the notices again", async () => {
      await render(<AppRuntime />);
      await flush();
      onTap()(tap("d1", dayPush.data));
      onTap()(tap("d1", dayPush.data));
      await flush();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith("BottomNavigation", { tab: "booking", at: expect.any(Number) });
      expect(invalidated()).toEqual(expect.arrayContaining([queryKeys.home, queryKeys.allBookings, queryKeys.notifications, queryKeys.booking(dayPush.data.booking_id)]));
    });

    it("with the app open, refreshes quietly: no offer banner, no navigation", async () => {
      await render(<AppRuntime />);
      await flush();
      onReceived()({ request: { content: { data: dayPush.data, title: dayPush.title, body: dayPush.body } } });
      await flush();
      expect(invalidated()).toEqual(expect.arrayContaining([queryKeys.home, queryKeys.allBookings, queryKeys.notifications]));
      expect(bannerStore.getState().banner).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});

describe("the 'Visit day moved' notice in the notification list (series reschedule capture 009)", () => {
  it("keeps the server's title and message and opens the JOB, because the booking is still the caregiver's", () => {
    const view = notificationView(noticeCap);
    expect(noticeCap.booking.caregiver_id).toBeTruthy();
    expect(view).toMatchObject({ title: "Visit day moved", state: null, stateLabel: null, opensAs: "job" });
    expect(view.detail).toMatch(/moved one visit day of this booking/);
  });

  it("the same notice on a booking that has lost its caregiver still opens the bookings list", () => {
    expect(notificationView({ ...noticeCap, booking: { ...noticeCap.booking, caregiver_id: null } }).opensAs).toBe("bookings");
  });
});
