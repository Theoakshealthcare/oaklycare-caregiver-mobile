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
import { parseBookingRescheduled, parseJobOffer } from "../src/push/registration";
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

/** The two pushes of the backend's capture run (`booking-reschedule/007` and `008`, placeholder data). */
const cap = (name: string) => require(`../test-utils/captures/booking-reschedule/${name}.json`).observed as { title: string; body: string; data: Record<string, string> }[];
const [releasedPush] = cap("007-expo-push-to-released-caregiver");
const [newWavePush] = cap("008-expo-push-job-offer-new-time");

const tap = (id: string, data: unknown) => ({ notification: { request: { identifier: id, content: { data } } } });
const onTap = () => (Notifications.addNotificationResponseReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (r: unknown) => void;
const onReceived = () => (Notifications.addNotificationReceivedListener as jest.Mock).mock.calls.at(-1)[0] as (n: unknown) => void;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("the 'visit rescheduled' push (backend capture 007)", () => {
  it("is parsed from the captured data, and is not mistaken for an offer, a chat message or a location nudge", () => {
    expect(parseBookingRescheduled(releasedPush.data)).toEqual({ bookingId: releasedPush.data.booking_id });
    expect(parseJobOffer(releasedPush.data)).toBeNull();
    expect(parseBookingRescheduled({ type: "booking_rescheduled" })).toBeNull(); // no booking id
    expect(parseBookingRescheduled({ type: "booking_rescheduled", booking_id: "" })).toBeNull();
    expect(parseBookingRescheduled(null)).toBeNull();
    expect(parseBookingRescheduled(newWavePush.data)).toBeNull(); // the re-offer is an ordinary job offer
    expect(parseJobOffer(newWavePush.data)).toEqual({ bookingId: newWavePush.data.booking_id });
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

    it("a tap opens the bookings list (never an offer), after reading home, the schedule and the notices again", async () => {
      await render(<AppRuntime />);
      await flush();
      onTap()(tap("r1", releasedPush.data));
      await flush();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith("BottomNavigation", { tab: "booking", at: expect.any(Number) });
      expect(mockNavigate).not.toHaveBeenCalledWith("BookingDetails", expect.anything());
      expect(invalidated()).toEqual(
        expect.arrayContaining([queryKeys.home, queryKeys.allBookings, queryKeys.notifications, queryKeys.booking(releasedPush.data.booking_id)]),
      );
    });

    it("handles one tap once, even if the same notification is delivered again (cold start and live listener)", async () => {
      await render(<AppRuntime />);
      await flush();
      onTap()(tap("r2", releasedPush.data));
      onTap()(tap("r2", releasedPush.data));
      await flush();
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it("with the app open, refreshes the schedule so the visit disappears, shows no offer banner and navigates nowhere", async () => {
      await render(<AppRuntime />);
      await flush();
      onReceived()({ request: { content: { data: releasedPush.data, title: releasedPush.title, body: releasedPush.body } } });
      await flush();
      expect(invalidated()).toEqual(expect.arrayContaining([queryKeys.home, queryKeys.allBookings, queryKeys.notifications]));
      expect(bannerStore.getState().banner).toBeNull(); // the banner opens an offer: a stale one must not appear
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});

describe("the 'Visit rescheduled' notice in the notification list", () => {
  /**
   * Shaped after the row the backend writes (`booking_reschedule.py`: title, message, type `booking_update`, response `info`) on a
   * booking that has just lost its caregiver. The capture run records the push, not this row, so the row is built here.
   */
  const notice = (over: Partial<CaregiverNotification> = {}): CaregiverNotification => ({
    id: "e0ba1c7c-0000-4000-8000-000000000001",
    booking_id: releasedPush.data.booking_id,
    title: "Visit rescheduled",
    message: "A visit you accepted was rescheduled by the patient. It is no longer assigned to you.",
    notification_type: "booking_update",
    is_read: false,
    created_at: "2026-11-25T22:23:13.518555",
    response: "info",
    booking: {
      id: releasedPush.data.booking_id,
      booking_code: "D991EC1C",
      channel: "app",
      patient_id: "d6439478-3aa3-40c0-ae01-4545fe16d585",
      patient_details: null,
      caregiver_id: null,
      caregiver_details: null,
      service_type: "nurse",
      assistance_type: "Placeholder assistance",
      condition: null,
      duration_hours: 2,
      duration_minutes: 120,
      scheduled_date: "2026-11-29T22:23:13.085780",
      scheduled_end_date: "2026-11-30T00:23:13.085780",
      patient_address: "Lagos, Lagos",
      patient_latitude: 6.45,
      patient_longitude: 3.47,
      patient_city: "Lagos",
      patient_state: "Lagos",
      status: "pending",
      payment_status: "paid",
      total_amount: 44000,
      service_fee: 40000,
      platform_fee: 4000,
      special_instructions: null,
      booking_for: "myself",
      created_at: "2026-11-25T08:00:00",
      updated_at: "2026-11-25T22:23:13.518555",
      dispatch_state: "dispatching",
      visit_code: null,
      payment_url: null,
      payment_access_code: null,
      payment_error: null,
      chat_open: true,
    },
    ...over,
  });

  it("keeps the server's title and message, offers no state and opens as the bookings list", () => {
    const view = notificationView(notice());
    expect(view).toMatchObject({
      title: "Visit rescheduled",
      detail: "A visit you accepted was rescheduled by the patient. It is no longer assigned to you.",
      state: null,
      stateLabel: null,
      opensAs: "bookings",
    });
  });

  it("an informational update on a booking that is still the caregiver's own does not take this path", () => {
    const mine = notice();
    mine.booking = { ...mine.booking, caregiver_id: "cg-1" };
    expect(notificationView(mine).opensAs).not.toBe("bookings");
  });

  it("tapping it opens the bookings tab, not an offer screen with a stale request", async () => {
    await session.signIn({ accessToken: "access", refreshToken: "refresh" });
    jest.spyOn(notificationService, "list").mockResolvedValue([notice()]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockNavigate.mockClear();
    await render(
      <QueryClientProvider client={client}>
        <Notifications_ />
      </QueryClientProvider>,
    );
    await fireEvent.press(await screen.findByText("Visit rescheduled"));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("BottomNavigation", { tab: "booking", at: expect.any(Number) });
    expect(screen.queryByText("Accept Job")).toBeNull();
    jest.restoreAllMocks();
    await act(async () => {
      await session.signOut();
    });
  });
});
