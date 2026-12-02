import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert, type RefreshControlProps } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { ApiError } from "../src/api/errors";
import { DECLINE_CANCEL, DECLINE_CONFIRM, DECLINE_FINAL_NOTICE, DECLINE_MESSAGE, DECLINE_TITLE } from "../src/constants/offerCopy";
import {
  firstName,
  formatNaira,
  greeting,
  homePollInterval,
  HOME_POLL_ACTIVE_MS,
  HOME_POLL_IDLE_MS,
  isLocationStale,
  mapHome,
  shouldRefetchHomeAfterPing,
} from "../src/home/homeModel";
import Home from "../src/screens/home/Home";
import { theme } from "../src/constants/theme";
import { authService } from "../src/services/auth.service";
import { bookingService } from "../src/services/booking.service";
import { notificationService, type CaregiverNotification } from "../src/services/notification.service";
import { walletService, type WalletSummary } from "../src/services/wallet.service";
import { session } from "../src/auth";
import { locationService, type CaregiverHome } from "../src/supply/locationService";
import { locationPermissionStore } from "../src/supply/permissionState";
import { LOCATION_SHARING_SENTENCE } from "../src/supply/permissions";

const mockNavigate = jest.fn();
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useFocusEffect: jest.fn(),
}));
const mockEnsureForeground = jest.fn();
jest.mock("../src/supply/permissions", () => ({
  ...jest.requireActual("../src/supply/permissions"),
  ensureForegroundLocation: () => mockEnsureForeground(),
  ensureBackgroundLocation: jest.fn(),
}));
const mockReadPosition = jest.fn();
jest.mock("../src/supply/foregroundTracker", () => ({
  readCurrentPosition: () => mockReadPosition(),
}));

// Shaped after captures 091 (visit today + offer) and 073 in the backend guide.
const homeWithVisitAndOffer: CaregiverHome = {
  profile_status: "approved",
  is_available: true,
  location_updated_at: "2026-10-06T08:23:25.756428",
  today_visits: [
    {
      id: "d4055373-bee6-431e-977a-11b01af19a96",
      booking_code: "ECCADB9F",
      service_type: "nurse",
      status: "accepted",
      dispatch_state: "matched",
      scheduled_date: "2026-10-06T08:38:27.862624",
      scheduled_end_date: "2026-10-06T10:38:27.862624",
      duration_hours: 2,
      duration_minutes: 120,
      patient_name: "Placeholder Patient",
      patient_address: "12 Placeholder Street, Lekki",
      patient_city: "Lagos",
      patient_state: "Lagos",
    },
  ],
  upcoming_visits: [],
  open_offers: [
    {
      booking_id: "d63f2ad6-2f83-4d58-98cd-3c241fc8e354",
      service_type: "nurse",
      scheduled_date: "2026-10-06T08:38:27.867152",
      scheduled_end_date: "2026-10-06T10:38:27.867152",
      duration_hours: 2,
      duration_minutes: 120,
      area: "Lagos",
      state: "Lagos",
      offered_at: "2026-10-06T08:23:29.659045",
    },
  ],
  wallet_balance_naira: 125000.5,
  currency: "NGN",
  can_author_care_plans: false,
};

const emptyHome: CaregiverHome = {
  profile_status: "approved",
  is_available: false,
  location_updated_at: null,
  today_visits: [],
  upcoming_visits: [],
  open_offers: [],
  wallet_balance_naira: 0,
  currency: "NGN",
  can_author_care_plans: false,
};

// GET /caregiver/wallet speaks integer kobo.
const walletSummary = (over: Partial<WalletSummary>): WalletSummary => ({
  balance: 12_500_050,
  total_earned: 12_500_050,
  total_withdrawn: 0,
  currency: "NGN",
  available_balance: 12_500_050,
  pending_balance: 0,
  held_balance: 0,
  total_pending: 0,
  next_available_at: null,
  payout_cadence: "weekly",
  payout_min_kobo: 500_000,
  next_payout_on: null,
  payout_in_progress_kobo: 0,
  payout_account_hold: null,
  payout_held_kobo: 0,
  payouts_blocked_until: null,
  ...over,
});

const T0 = Date.parse("2026-10-06T08:30:00Z");

describe("mapHome", () => {
  it("maps visits, offers and the wallet from the response, nothing hardcoded", () => {
    const view = mapHome(homeWithVisitAndOffer, T0);
    expect(view.approved).toBe(true);
    expect(view.isAvailable).toBe(true);
    expect(view.walletBalance).toBe("₦125,000.50");
    expect(view.todayVisits).toHaveLength(1);
    expect(view.todayVisits[0]).toMatchObject({
      id: "d4055373-bee6-431e-977a-11b01af19a96",
      title: "nurse visit",
      patientName: "Placeholder Patient",
      address: "12 Placeholder Street, Lekki, Lagos",
      duration: "2 hours",
      statusLabel: "Accepted",
      inFlight: false,
    });
    expect(view.offers).toEqual([
      {
        id: "d63f2ad6-2f83-4d58-98cd-3c241fc8e354",
        serviceType: "nurse",
        assistanceType: null,
        durationHours: 2,
        scheduledDate: "2026-10-06T08:38:27.867152",
        scheduledEndDate: "2026-10-06T10:38:27.867152",
        area: "Lagos, Lagos",
      },
    ]);
  });

  it("an offer is the narrow view: no patient field can exist on it", () => {
    const [offer] = mapHome(homeWithVisitAndOffer, T0).offers;
    expect(Object.keys(offer ?? {}).sort()).toEqual(
      ["area", "assistanceType", "durationHours", "id", "scheduledDate", "scheduledEndDate", "serviceType"].sort(),
    );
  });

  it("takes the care plan entry point from the server field, not from any skill", () => {
    expect(mapHome({ ...emptyHome, can_author_care_plans: true }, T0).canAuthorCarePlans).toBe(true);
    expect(mapHome({ ...emptyHome, can_author_care_plans: false }, T0).canAuthorCarePlans).toBe(false);
  });

  it("flags non-approved statuses so the switch and accept are disabled", () => {
    const view = mapHome({ ...emptyHome, profile_status: "under_review" }, T0);
    expect(view.approved).toBe(false);
    expect(view.profileStatus).toBe("under_review");
  });

  it("marks en_route / in_progress visits as in flight", () => {
    const visit = homeWithVisitAndOffer.today_visits[0];
    if (!visit) throw new Error("fixture");
    const view = mapHome({ ...emptyHome, today_visits: [{ ...visit, status: "en_route" }, { ...visit, id: "x", status: "in_progress" }] }, T0);
    expect(view.todayVisits.map((v) => [v.statusLabel, v.inFlight])).toEqual([
      ["On the way", true],
      ["In progress", true],
    ]);
  });

  it("falls back to 'Patient' when a visit has no name", () => {
    const visit = homeWithVisitAndOffer.today_visits[0];
    if (!visit) throw new Error("fixture");
    const view = mapHome({ ...emptyHome, today_visits: [{ ...visit, patient_name: null }] }, T0);
    expect(view.todayVisits[0]?.patientName).toBe("Patient");
  });
});

describe("home helpers", () => {
  it("formats naira with grouping and two decimals", () => {
    expect(formatNaira(0)).toBe("₦0.00");
    expect(formatNaira(1234567.8)).toBe("₦1,234,567.80");
    expect(formatNaira(999)).toBe("₦999.00");
  });

  it("greets by first name only, and drops the name rather than inventing one", () => {
    expect(firstName("  Ada Obi ")).toBe("Ada");
    expect(greeting("Ada Obi")).toBe("Hello Ada");
    expect(greeting(undefined)).toBe("Hello");
    expect(greeting("")).toBe("Hello");
  });

  it("location is stale after 15 minutes only while available", () => {
    const at = "2026-10-06T08:23:25.756428"; // 6.5 minutes before T0 (UTC, no Z)
    expect(isLocationStale({ is_available: true, location_updated_at: at }, T0)).toBe(false);
    expect(isLocationStale({ is_available: true, location_updated_at: at }, T0 + 9 * 60_000)).toBe(true);
    expect(isLocationStale({ is_available: true, location_updated_at: null }, T0)).toBe(true);
    expect(isLocationStale({ is_available: false, location_updated_at: null }, T0)).toBe(false);
  });

  it("polls every 20 s while available or on a visit, every 60 s otherwise", () => {
    expect(homePollInterval(undefined)).toBe(HOME_POLL_ACTIVE_MS);
    expect(homePollInterval(homeWithVisitAndOffer)).toBe(HOME_POLL_ACTIVE_MS);
    expect(homePollInterval(emptyHome)).toBe(HOME_POLL_IDLE_MS);
    const visit = homeWithVisitAndOffer.today_visits[0];
    if (!visit) throw new Error("fixture");
    expect(homePollInterval({ ...emptyHome, today_visits: [{ ...visit, status: "en_route" }] })).toBe(HOME_POLL_ACTIVE_MS);
    expect(HOME_POLL_ACTIVE_MS).toBeGreaterThanOrEqual(15_000);
    expect(HOME_POLL_ACTIVE_MS).toBeLessThanOrEqual(30_000);
  });
});

describe("Home screen", () => {
  let getHome: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;
  let walletSpy: jest.SpyInstance;
  const order: string[] = [];

  async function renderHome() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); // no 5-minute gc timer holding jest open
    return await render(
      <QueryClientProvider client={client}>
        <Home />
      </QueryClientProvider>,
    );
  }

  // The first Home render in a jest worker pays for lazy module loads and a cold JIT (about 0.6 s here, several times that
  // on a CI runner, against a 5 s limit) and used to land inside the first screen test. Pay it once, off any test's clock.
  // The hook gets its own limit; the tests keep jest's default.
  beforeAll(async () => {
    await session.signIn({ accessToken: "access", refreshToken: "refresh" });
    jest.spyOn(authService, "getMe").mockResolvedValue({
      email: "ada@example.com",
      full_name: "Ada Obi",
      user_type: "caregiver",
      id: "u1",
      is_active: true,
      is_verified: true,
      created_at: "2026-10-01T00:00:00",
      updated_at: "2026-10-01T00:00:00",
    });
    jest.spyOn(walletService, "getWallet").mockResolvedValue(walletSummary({}));
    jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    const warm = await renderHome();
    await screen.findByText("Hello Ada, 👋");
    await warm.unmount();
    await act(async () => {
      await session.signOut();
    });
    jest.restoreAllMocks();
  }, 30_000);

  beforeEach(async () => {
    mockNavigate.mockClear();
    order.length = 0;
    locationPermissionStore.setState({ foreground: false, background: false, loaded: false });
    await session.signIn({ accessToken: "access", refreshToken: "refresh" });
    jest.spyOn(authService, "getMe").mockResolvedValue({
      email: "ada@example.com",
      full_name: "Ada Obi",
      user_type: "caregiver",
      id: "u1",
      is_active: true,
      is_verified: true,
      created_at: "2026-10-01T00:00:00",
      updated_at: "2026-10-01T00:00:00",
    });
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    walletSpy = jest.spyOn(walletService, "getWallet").mockResolvedValue(walletSummary({}));
    mockEnsureForeground.mockImplementation(async () => {
      order.push("permission");
      return true;
    });
    mockReadPosition.mockImplementation(async () => {
      order.push("position");
      return { latitude: 6.4494, longitude: 3.4723, accuracy: 10 };
    });
    jest.spyOn(locationService, "ping").mockImplementation(async () => {
      order.push("ping");
      return {} as never;
    });
    jest.spyOn(locationService, "setAvailability").mockImplementation(async (value) => {
      order.push(`availability:${value}`);
      return { is_available: value };
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    // Home is still mounted: sign out inside act so its session subscription does not warn.
    await act(async () => {
      await session.signOut();
    });
  });

  it("renders everything from GET /caregiver/home", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    await renderHome();
    expect(await screen.findByText("Hello Ada, 👋")).toBeTruthy();
    expect(await screen.findByText("Placeholder Patient")).toBeTruthy();
    expect(screen.getByTestId("wallet-balance").props.children).toBe("₦125,000.50");
    expect(screen.getByText("Accept")).toBeTruthy(); // the job request
    expect(screen.getByText("What do you like to do today ?")).toBeTruthy();
    for (const title of ["Weekly Availability", "Upcoming Appointments", "New Job Request", "Earning Summary", "Client Care Access"]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    expect(screen.getByTestId("count-Upcoming Appointments")).toHaveTextContent("1");
    expect(screen.getByTestId("count-New Job Request")).toHaveTextContent("1");
    expect(screen.getByTestId("week-strip").children).toHaveLength(5);
    expect(screen.getByTestId("week-today")).toBeTruthy();
    expect(getHome).toHaveBeenCalled();
  });

  it("asks in the Figma dialog before a decline, and says it is final (DP1-06)", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    const act_ = jest.spyOn(bookingService, "act").mockResolvedValue({ status: "declined", arrivedAt: null, actualStartTime: null, actualEndTime: null });
    await renderHome();
    await fireEvent.press(await screen.findByText("Decline"));
    expect(alertSpy).not.toHaveBeenCalled(); // no native alert any more
    expect(screen.getByText(DECLINE_TITLE)).toBeTruthy();
    expect(screen.getByText(DECLINE_MESSAGE)).toBeTruthy();
    expect(screen.getByText(DECLINE_FINAL_NOTICE)).toBeTruthy();
    expect(DECLINE_FINAL_NOTICE).toMatch(/won't be able to accept it afterwards/);
    expect(act_).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(DECLINE_CONFIRM));
    await waitFor(() => expect(act_).toHaveBeenCalledWith("d63f2ad6-2f83-4d58-98cd-3c241fc8e354", "decline", undefined));
  });

  it("'No, Go Back' closes the decline dialog and declines nothing", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    const act_ = jest.spyOn(bookingService, "act");
    await renderHome();
    await fireEvent.press(await screen.findByText("Decline"));
    await fireEvent.press(screen.getByText(DECLINE_CANCEL));
    expect(act_).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(DECLINE_TITLE)).toBeNull());
  });

  describe("pull-to-refresh spinner (DP1-07)", () => {
    const spinner = () =>
      (screen.getByTestId("home-scroll").props as { refreshControl: { props: RefreshControlProps } }).refreshControl;

    it("stays off while the focus refetch runs in the background", async () => {
      getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
      await renderHome();
      expect(await screen.findByText("Hello Ada, 👋")).toBeTruthy();

      // Back from a visit or Notifications: React Navigation runs the focus callback and the refetch is slow.
      let finish: (value: CaregiverHome) => void = () => undefined;
      getHome.mockImplementation(() => new Promise<CaregiverHome>((resolve) => (finish = resolve)));
      const focusCalls = (useFocusEffect as jest.Mock).mock.calls;
      const onFocus = focusCalls[focusCalls.length - 1]?.[0] as () => void;
      await act(async () => {
        onFocus();
      });
      expect(spinner().props.refreshing).toBe(false);

      await act(async () => {
        finish(homeWithVisitAndOffer);
      });
      expect(spinner().props.refreshing).toBe(false);
    });

    it("shows while the caregiver pulls, then clears", async () => {
      getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
      await renderHome();
      expect(await screen.findByText("Hello Ada, 👋")).toBeTruthy();

      let finish: (value: CaregiverHome) => void = () => undefined;
      getHome.mockImplementation(() => new Promise<CaregiverHome>((resolve) => (finish = resolve)));
      await act(async () => {
        spinner().props.onRefresh?.();
      });
      expect(spinner().props.refreshing).toBe(true);

      await act(async () => {
        finish(homeWithVisitAndOffer);
      });
      await waitFor(() => expect(spinner().props.refreshing).toBe(false));
    });
  });

  it("shows where each visit is, from the patient address on the response", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    await renderHome();
    expect(await screen.findByTestId("visit-address")).toHaveTextContent("12 Placeholder Street, Lekki, Lagos");
  });

  it("opens the wallet from the balance card and shows earnings still pending", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    walletSpy.mockResolvedValue(walletSummary({ pending_balance: 4_500_000 }));
    await renderHome();
    expect(await screen.findByTestId("wallet-pending")).toHaveTextContent("₦45,000.00");
    await fireEvent.press(screen.getByTestId("home-wallet"));
    expect(mockNavigate).toHaveBeenCalledWith("Wallet");
  });

  it("also shows the amount on hold for review, as the Wallet screen does (DP2-03)", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    walletSpy.mockResolvedValue(walletSummary({ pending_balance: 8_000_000, held_balance: 4_000_000 }));
    await renderHome();
    expect(await screen.findByTestId("wallet-held")).toHaveTextContent("₦40,000.00");
    expect(screen.getByText("On hold (under review)")).toBeTruthy();
    expect(screen.getByTestId("wallet-pending")).toHaveTextContent("₦80,000.00");
    expect(screen.getByText("Pending Payment")).toBeTruthy();
  });

  it("shows no pending line when nothing is pending, or when the wallet cannot be read", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    const first = await renderHome();
    expect(await screen.findByTestId("wallet-balance")).toBeTruthy();
    await waitFor(() => expect(walletSpy).toHaveBeenCalled());
    expect(screen.queryByTestId("wallet-pending")).toBeNull();
    expect(screen.queryByTestId("wallet-held")).toBeNull();
    await first.unmount();

    walletSpy.mockRejectedValue(new ApiError(0, null, "offline"));
    await renderHome();
    expect(await screen.findByTestId("wallet-balance")).toBeTruthy();
    expect(screen.queryByTestId("wallet-pending")).toBeNull();
  });

  it("shows empty states and the approval gate for an unapproved caregiver", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue({ ...emptyHome, profile_status: "under_review" });
    await renderHome();
    expect(await screen.findByText(/Your profile is under review/)).toBeTruthy();
    expect(screen.getByLabelText("Available for visits").props.disabled).toBe(true);
    expect(screen.getByText("You do not have any appointments")).toBeTruthy();
  });

  it("warns when available but the location is out of date", async () => {
    locationPermissionStore.setState({ foreground: true, background: false, loaded: true });
    getHome = jest
      .spyOn(locationService, "getHome")
      .mockResolvedValue({ ...emptyHome, is_available: true, location_updated_at: "2020-01-01T00:00:00" });
    await renderHome();
    expect(await screen.findByText(/your location is out of date/)).toBeTruthy();
  });

  it("colours the availability track green when on, so iOS 26 (white knob) does not show 'available' as off (sim pass CG-U)", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue({ ...emptyHome, is_available: true });
    await renderHome();
    const toggle = await screen.findByLabelText("Available for visits");
    // Jest runs as iOS: the on-track is the green, the off-track stays the Figma grey.
    expect(toggle.props.onTintColor).toBe(theme.colors.toast);
    expect(toggle.props.thumbTintColor).toBe(theme.colors.white);
    expect(toggle.props.tintColor).toBe(theme.colors.switchTrack);
  });

  it("does not call a location that was never shared 'out of date': asks to allow it instead (DP1-14)", async () => {
    locationPermissionStore.setState({ foreground: false, background: false, loaded: true });
    getHome = jest
      .spyOn(locationService, "getHome")
      .mockResolvedValue({ ...emptyHome, is_available: true, location_updated_at: null });
    await renderHome();
    expect(await screen.findByText(/Oakly needs your location to find visits near you/)).toBeTruthy();
    expect(screen.queryByText(/out of date/)).toBeNull();
    await fireEvent.press(screen.getByText("Allow location"));
    expect(mockEnsureForeground).toHaveBeenCalled();
  });

  it("refetches Home after a ping only while the held Home still shows a stale location (DP1-14)", () => {
    const now = Date.parse("2026-10-06T08:30:00Z");
    const stale = { is_available: true, location_updated_at: null };
    const fresh = { is_available: true, location_updated_at: "2026-10-06T08:29:00" };
    expect(shouldRefetchHomeAfterPing(stale, now)).toBe(true);
    expect(shouldRefetchHomeAfterPing(undefined, now)).toBe(true);
    expect(shouldRefetchHomeAfterPing(fresh, now)).toBe(false);
    expect(shouldRefetchHomeAfterPing({ is_available: false, location_updated_at: null }, now)).toBe(false);
  });

  it("the during-visit location card uses the shared location sentence (DP1-13)", async () => {
    locationPermissionStore.setState({ foreground: true, background: false, loaded: true });
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    await renderHome();
    expect(await screen.findByText(LOCATION_SHARING_SENTENCE)).toBeTruthy();
  });

  it("going available sends a location ping first, then the switch, with no is_available on the ping", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
    await renderHome();
    const toggle = await screen.findByLabelText("Available for visits");
    await fireEvent(toggle, "valueChange", true);
    await waitFor(() => expect(order).toContain("availability:true"));
    expect(order).toEqual(["permission", "position", "ping", "availability:true"]);
    expect(locationService.ping).toHaveBeenCalledWith({ latitude: 6.4494, longitude: 3.4723, accuracy: 10 });
  });

  it("maps 'Share your location before going available' for the caregiver", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
    (locationService.setAvailability as jest.Mock).mockRejectedValueOnce(
      new ApiError(409, { detail: "Share your location before going available" }, "x"),
    );
    await renderHome();
    await fireEvent(await screen.findByLabelText("Available for visits"), "valueChange", true);
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(alertSpy).toHaveBeenCalledWith(
      "Can't go available",
      "We need your location before you can go available. Turn on location and try again.",
    );
  });

  it("refused location permission stops before any request", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
    mockEnsureForeground.mockResolvedValueOnce(false);
    await renderHome();
    await fireEvent(await screen.findByLabelText("Available for visits"), "valueChange", true);
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(locationService.ping).not.toHaveBeenCalled();
    expect(locationService.setAvailability).not.toHaveBeenCalled();
  });

  it("the bell opens notifications and the menu button opens the profile menu", async () => {
    jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
    await renderHome();
    await fireEvent.press(await screen.findByLabelText("Notifications"));
    expect(mockNavigate).toHaveBeenCalledWith("Notifications");
    await fireEvent.press(screen.getByLabelText("Menu"));
    expect(mockNavigate).toHaveBeenCalledWith("Profile");
  });

  it("shows the Care plans card only when the server says the caregiver can author plans", async () => {
    jest.spyOn(locationService, "getHome").mockResolvedValue({ ...emptyHome, can_author_care_plans: true });
    await renderHome();
    expect(await screen.findByTestId("home-care-plans")).toBeTruthy();
    expect(screen.getByText("Let's help you get health care for your loved one")).toBeTruthy();
    await fireEvent.press(screen.getByText("Create Care Plan"));
    expect(mockNavigate).toHaveBeenCalledWith("CarePlans");
  });

  it("hides the Care plans card for a caregiver who cannot author plans", async () => {
    jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
    await renderHome();
    expect(await screen.findByText("You do not have any appointments")).toBeTruthy();
    expect(screen.queryByTestId("home-care-plans")).toBeNull();
  });

  describe("appointments, clock buttons and shortcuts", () => {
    it("Clock in opens the visit for an accepted visit; Clock out is off until it is in progress", async () => {
      jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
      await renderHome();
      await screen.findByText("Placeholder Patient");
      expect(screen.getByText("Clock out").parent?.parent?.props.accessibilityState).toEqual({ disabled: true });
      await fireEvent.press(screen.getByText("Clock in"));
      expect(mockNavigate).toHaveBeenCalledWith("VisitFlow", { bookingId: "d4055373-bee6-431e-977a-11b01af19a96" });
    });

    it("Clock out of a visit in progress opens the visit with its clock-out dialog", async () => {
      const visit = { ...homeWithVisitAndOffer.today_visits[0]!, status: "in_progress" as const };
      jest.spyOn(locationService, "getHome").mockResolvedValue({ ...homeWithVisitAndOffer, today_visits: [visit] });
      await renderHome();
      await screen.findByText("Placeholder Patient");
      await fireEvent.press(screen.getByText("Clock out"));
      expect(mockNavigate).toHaveBeenCalledWith("VisitFlow", { bookingId: visit.id, clockOut: true });
    });

    it("a visit on a later day shows no clock buttons and opens its booking", async () => {
      const visit = homeWithVisitAndOffer.today_visits[0]!;
      jest.spyOn(locationService, "getHome").mockResolvedValue({ ...homeWithVisitAndOffer, today_visits: [], upcoming_visits: [visit] });
      await renderHome();
      await fireEvent.press(await screen.findByLabelText("Open Placeholder Patient"));
      expect(screen.queryByText("Clock in")).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith("BookingDetails", { bookingId: visit.id });
    });

    it("a job request is titled by its service (no patient name exists before accepting) and Accept goes through", async () => {
      jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
      const act_ = jest.spyOn(bookingService, "act").mockResolvedValue({ status: "accepted", arrivedAt: null, actualStartTime: null, actualEndTime: null });
      await renderHome();
      expect(await screen.findByText("Nurse visit")).toBeTruthy();
      await fireEvent.press(screen.getByText("Accept"));
      await waitFor(() => expect(act_).toHaveBeenCalledWith("d63f2ad6-2f83-4d58-98cd-3c241fc8e354", "accept", undefined));
    });

    it("Client Care Access: the profile opens for the live visit, vitals open the Vitals tab", async () => {
      const inFlight = { ...homeWithVisitAndOffer.today_visits[0]!, id: "live-1", status: "in_progress" as const };
      jest.spyOn(locationService, "getHome").mockResolvedValue({
        ...homeWithVisitAndOffer,
        today_visits: [homeWithVisitAndOffer.today_visits[0]!, inFlight],
      });
      await renderHome();
      await screen.findByText("Client Care Access");
      const views = screen.getAllByText("View");
      await fireEvent.press(views[0]!);
      expect(mockNavigate).toHaveBeenCalledWith("ClientProfile", { bookingId: "live-1" });
      await fireEvent.press(views[1]!);
      expect(mockNavigate).toHaveBeenCalledWith("BottomNavigation", expect.objectContaining({ tab: "vitals" }));
    });

    it("Client Care Access: no accepted visit means no client profile to open, and it says so", async () => {
      jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
      await renderHome();
      expect(await screen.findByText("A client's profile opens once you have an accepted visit.")).toBeTruthy();
      await fireEvent.press(screen.getAllByText("View")[0]!);
      expect(mockNavigate).not.toHaveBeenCalledWith("ClientProfile", expect.anything());
    });
  });

  describe("Notification block", () => {
    const note = (over: Partial<CaregiverNotification>): CaregiverNotification => ({
      ...(({ id: "n1", booking_id: "b1", title: "Your Profile has been Approved", message: "ok", notification_type: "profile", is_read: false, created_at: "2026-10-06T08:00:00", response: null, booking: {} }) as unknown as CaregiverNotification),
      ...over,
    });

    it("shows the unread count, the latest notification and See all", async () => {
      jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
      jest.spyOn(notificationService, "list").mockResolvedValue([
        note({ id: "old", title: "Older one", created_at: "2026-10-05T08:00:00" }),
        note({ id: "new", title: "Mrs Thompson sent you a Message", created_at: "2026-10-06T08:00:00" }),
        note({ id: "read", title: "Read one", is_read: true, created_at: "2026-10-04T08:00:00" }),
      ]);
      await renderHome();
      expect(await screen.findByText("Mrs Thompson sent you a Message")).toBeTruthy();
      expect(screen.getByTestId("count-Notification")).toHaveTextContent("2");
      expect(screen.queryByText("Older one")).toBeNull();
      await fireEvent.press(screen.getByLabelText("See all notifications"));
      expect(mockNavigate).toHaveBeenCalledWith("Notifications");
    });

    it("is left out when there is nothing to show", async () => {
      jest.spyOn(locationService, "getHome").mockResolvedValue(emptyHome);
      jest.spyOn(notificationService, "list").mockResolvedValue([]);
      await renderHome();
      await screen.findByText("Client Care Access");
      expect(screen.queryByText("Notification")).toBeNull();
    });
  });

  it("going unavailable only calls the switch", async () => {
    getHome = jest.spyOn(locationService, "getHome").mockResolvedValue(homeWithVisitAndOffer);
    await renderHome();
    await fireEvent(await screen.findByLabelText("Available for visits"), "valueChange", false);
    await waitFor(() => expect(order).toEqual(["availability:false"]));
  });
});
