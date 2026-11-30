import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";

import { ApiError } from "../src/api/errors";
import { session } from "../src/auth";
import VisitFlow from "../src/screens/visit/VisitFlow";
import { bookingService, type Booking } from "../src/services/booking.service";
import type { VisitDayInfo } from "../src/visit/seriesModel";

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
}));
jest.mock("../src/hooks/useCarePlans", () => ({ useVisitCarePlan: () => ({ data: undefined }) }));
jest.mock("../src/supply/permissionState", () => ({ useLocationPermissions: () => ({ foreground: false }) }));
jest.mock("../src/supply/permissions", () => ({ ensureBackgroundLocation: jest.fn(async () => undefined) }));

const BOOKING_ID = "b7eb9e1b-2edd-4500-b408-ba6f1ccb9195";

const DAY2 = {
  day_index: 2, day_date: "2030-01-02", starts_at: "2030-01-02T08:00:00", ends_at: "2030-01-02T12:00:00", status: "scheduled",
  days_total: 30, days_completed: 1, days_missed: 0, days_cancelled: 0, days_remaining: 29,
};

/** Placeholder recurring booking shaped after the backend's captures (fe-integration-guide-recurring-visits.md). */
function booking(over: Partial<Booking> = {}): Booking {
  return {
    id: BOOKING_ID, booking_code: "BK-PLACEHOLDER", channel: "app", patient_id: "p-1",
    patient_details: { patient_id: "p-1", full_name: "Placeholder Patient" }, caregiver_id: "c-1", service_type: "nurse",
    assistance_type: "Placeholder care", duration_hours: 4, scheduled_date: "2030-01-02T08:00:00", scheduled_end_date: "2030-01-02T12:00:00",
    patient_address: "1 Placeholder Street", patient_city: "Lagos", patient_state: "Lagos", status: "accepted", payment_status: "paid",
    total_amount: 55000, service_fee: 20000, platform_fee: 5000, booking_for: "self", created_at: "2030-01-01T10:00:00",
    updated_at: "2030-01-01T10:00:00", arrived_at: null, caregiver_earning: 16000,
    recurrence: { pattern: "daily", start_date: "2030-01-01", end_date: "2030-01-30", minutes_per_day: 240, visit_days: 30 },
    visit_day: DAY2, ...over,
  } as Booking;
}

const clients: QueryClient[] = [];
function renderScreen(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  mockNavigate.mockClear();
});

const flowProps = {
  route: { params: { bookingId: BOOKING_ID } },
  navigation: { navigate: mockNavigate, popTo: jest.fn(), goBack: jest.fn() },
} as unknown as React.ComponentProps<typeof VisitFlow>;

const NEXT_DAY: VisitDayInfo = {
  dayIndex: 3, startsAt: "2030-01-03T08:00:00", endsAt: "2030-01-03T12:00:00", status: "scheduled",
  daysTotal: 30, daysCompleted: 2, daysRemaining: 28, daysMissed: 0,
};

describe("the visit screen for a recurring booking", () => {
  it("says which day of the series it is, and shows nothing extra for an ordinary booking", async () => {
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking());
    await renderScreen(<VisitFlow {...flowProps} />);
    expect(await screen.findByText("Day 2 of 30")).toBeTruthy();
    expect(screen.getByText("1 of 30 days done")).toBeTruthy();
    await cleanup();
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking({ recurrence: null, visit_day: null }));
    await renderScreen(<VisitFlow {...flowProps} />);
    await screen.findByText("Placeholder Patient");
    expect(screen.queryByTestId("series-day-banner")).toBeNull();
  });

  it("sends the day it is showing with an action, and nothing for an ordinary booking", async () => {
    const act = jest.spyOn(bookingService, "act").mockResolvedValue({ status: "accepted", arrivedAt: null, actualStartTime: null, actualEndTime: null });
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking());
    await renderScreen(<VisitFlow {...flowProps} />);
    await fireEvent.press(await screen.findByText("I've arrived"));
    await waitFor(() => expect(act).toHaveBeenCalledWith(BOOKING_ID, "arrived", undefined, 2));
    await cleanup();
    act.mockClear();
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking({ recurrence: null, visit_day: null }));
    await renderScreen(<VisitFlow {...flowProps} />);
    await fireEvent.press(await screen.findByText("I've arrived"));
    await waitFor(() => expect(act).toHaveBeenCalledWith(BOOKING_ID, "arrived", undefined));
  });

  it("after a day that is not the last it shows its own page with the next visit, not the 'appointment over' page", async () => {
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking({ status: "in_progress" }));
    jest
      .spyOn(bookingService, "act")
      .mockResolvedValue({ status: "accepted", arrivedAt: null, actualStartTime: "2030-01-02T08:00:00", actualEndTime: "2030-01-02T12:00:00", visitDay: NEXT_DAY });
    await renderScreen(<VisitFlow {...flowProps} />);
    await fireEvent.press(await screen.findByText("Complete visit"));
    await fireEvent.press(await screen.findByText("Yes, Clock out"));
    expect(await screen.findByTestId("series-day-done")).toBeTruthy();
    expect(screen.getByText("Day 2 of 30 done")).toBeTruthy();
    expect(screen.getByTestId("series-next-visit")).toHaveTextContent(/Next visit:/);
    expect(screen.getByText(/credited once/)).toBeTruthy();
    expect(screen.queryByText("You have successfully clocked out of your appointment")).toBeNull();
  });

  it("after the LAST day (the booking comes back completed) the ordinary done page is used", async () => {
    let current = booking({ status: "in_progress" });
    jest.spyOn(bookingService, "getBooking").mockImplementation(async () => current);
    jest.spyOn(bookingService, "act").mockImplementation(async () => {
      current = { ...current, status: "completed" };
      return { status: "completed", arrivedAt: null, actualStartTime: "2030-01-30T08:00:00", actualEndTime: "2030-01-30T12:00:00", visitDay: { ...NEXT_DAY, dayIndex: 30, daysCompleted: 30, daysRemaining: 0 } };
    });
    await renderScreen(<VisitFlow {...flowProps} />);
    await fireEvent.press(await screen.findByText("Complete visit"));
    await fireEvent.press(await screen.findByText("Yes, Clock out"));
    expect(await screen.findByText("You have successfully clocked out of your appointment")).toBeTruthy();
    expect(screen.queryByTestId("series-day-done")).toBeNull();
  });

  it("a stale-day 409 is read by its code and the screen stays", async () => {
    jest.spyOn(bookingService, "getBooking").mockResolvedValue(booking());
    jest.spyOn(bookingService, "act").mockRejectedValue(
      new ApiError(409, { detail: { code: "visit_day_not_current", message: "server sentence" } }, "x"),
    );
    await renderScreen(<VisitFlow {...flowProps} />);
    await fireEvent.press(await screen.findByText("I've arrived"));
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith("Couldn't tell the patient", "Today's visit has changed. We've refreshed it."),
    );
    expect(screen.getByText("Day 2 of 30")).toBeTruthy();
  });
});
