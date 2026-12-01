import { useIsFocused } from "@react-navigation/native";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { isActive, type Booking, type BookingDraft, type CancelResult, type RescheduleResult, type VisitDayRescheduleResult } from "@/src/domain/booking";
import type { PaymentChannel } from "@/src/domain/paymentMethods";
import { bookingService, type CreatedBooking } from "@/src/services/booking.service";

import { usePaymentLinks } from "./paymentLinks";

/** How often the open detail of an active booking is read again (the visit code and the status live there). */
export const detailRefresh = { intervalMs: 20_000 };

/** How often the lists are read again while one is in front and a booking in them is still moving. */
export const listRefresh = { intervalMs: 20_000 };

/**
 * The patient's bookings, newest first (`GET /booking/patient/bookings`). The list never carries the visit code.
 *
 * A screen of tabs stays mounted, so "the app came back to the foreground" is not the only moment it can be out of date:
 * showing the screen again reads the list if it has gone stale (a caregiver may have accepted, or the visit ended, while the
 * patient was elsewhere in the app), and while a booking is still moving the screen in front keeps reading it.
 */
export function useBookings() {
  const focused = useIsFocused();
  const query = useQuery({
    queryKey: queryKeys.bookings,
    queryFn: bookingService.list,
    refetchInterval: (q) => (focused && q.state.data?.some(isActive) ? listRefresh.intervalMs : false),
  });
  const { isStale, isFetching, refetch } = query;
  useEffect(() => {
    if (focused && isStale && !isFetching) void refetch();
    // Only the moment the screen comes to the front matters here; a read already running is left alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);
  return query;
}

/**
 * One booking from `GET /booking/booking/{id}`: the only response that carries the visit code. While the screen is
 * focused and the booking is still active (looking for a caregiver, accepted, on the way, in progress) it is read again every 20 s;
 * a booking that is over, or a screen that is not in front, never polls.
 */
export function useBooking(id: string) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: queryKeys.booking(id),
    queryFn: () => bookingService.get(id),
    refetchInterval: (query) => (focused && query.state.data && isActive(query.state.data) ? detailRefresh.intervalMs : false),
  });
}

/** The services on sale and the visit lengths each allows (`GET /booking/services`). Asked every time the form opens: an admin can change them. */
export function useBookableServices() {
  const enabled = useSession((s) => s.status === "signedIn");
  return useQuery({ queryKey: queryKeys.services, queryFn: bookingService.services, enabled, staleTime: 0 });
}

/** The price from the backend preview. Never computed on the device. */
export function useBookingQuote(draft: BookingDraft) {
  const { serviceType, durationMinutes } = draft;
  return useQuery({
    queryKey: queryKeys.quote(serviceType, durationMinutes ?? 0, draft.latitude, draft.longitude),
    queryFn: () => bookingService.preview({ serviceType, durationMinutes: durationMinutes ?? 0, latitude: draft.latitude, longitude: draft.longitude }),
    enabled: serviceType !== "" && durationMinutes !== null,
  });
}

/**
 * Creates the booking. The checkout URL is kept (in memory) so "Pay now" can open it again. `channel` is the method picked
 * on "Payment Details" (left out when none was picked).
 */
export function useCreateBooking() {
  const client = useQueryClient();
  const remember = usePaymentLinks((s) => s.remember);
  return useMutation({
    mutationFn: ({ draft, channel }: { draft: BookingDraft; channel?: PaymentChannel }): Promise<CreatedBooking> => bookingService.create(draft, channel),
    onSuccess: ({ booking, paymentUrl }) => {
      if (paymentUrl) remember(booking.id, paymentUrl);
      client.setQueryData<Booking>(queryKeys.booking(booking.id), booking);
      void client.invalidateQueries({ queryKey: queryKeys.bookings });
    },
  });
}

/** What canceling costs right now. Never reused from the cache: the fee changes as the visit gets closer. */
export function useCancelTerms(id: string) {
  return useQuery({
    queryKey: queryKeys.cancelTerms(id),
    queryFn: () => bookingService.cancelTerms(id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/** Cancels, sending the fee the person saw. The booking is read again afterwards: its refund summary is the truth. */
export function useCancelBooking(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { acceptedFeeKobo: number; reason?: string }): Promise<CancelResult> => bookingService.cancel(id, input),
    onSuccess: (result) => {
      client.setQueryData<Booking>(queryKeys.booking(id), (booking) =>
        booking
          ? { ...booking, status: "cancelled", visitCode: null, cancelFee: result.feeAmount, cancelFeeTier: result.feeTier, refund: result.refund }
          : booking,
      );
      void client.invalidateQueries({ queryKey: queryKeys.booking(id) });
      void client.invalidateQueries({ queryKey: queryKeys.bookings });
    },
  });
}

/**
 * What rescheduling allows right now, and (with `newTime`) whether that time works. Never reused from the cache: the window, the
 * price and the reschedules left all move. The previous answer stays on screen while the next one loads, so picking a time does
 * not blank the screen.
 */
export function useRescheduleTerms(id: string, newTime: string | null) {
  return useQuery({
    queryKey: queryKeys.rescheduleTerms(id, newTime),
    queryFn: () => bookingService.rescheduleTerms(id, newTime ?? undefined),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

/** Reschedules, sending the id of this attempt and the price the person saw. The booking and the list are read again afterwards. */
export function useRescheduleBooking(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { newTime: string; requestId: string; acceptedTotalKobo: number }): Promise<RescheduleResult> => bookingService.reschedule(id, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.booking(id) });
      void client.invalidateQueries({ queryKey: queryKeys.bookings });
    },
  });
}

/** The days of a recurring booking and which can be moved. Read again every time the sheet opens: the numbers move. */
export function useVisitDays(id: string) {
  return useQuery({ queryKey: queryKeys.visitDays(id), queryFn: () => bookingService.visitDays(id), staleTime: 0, gcTime: 0, retry: false });
}

/** One day's terms, and (with `newTime`) whether that time works. Same behaviour as `useRescheduleTerms`. */
export function useVisitDayTerms(id: string, dayId: string, newTime: string | null) {
  return useQuery({
    queryKey: queryKeys.visitDayTerms(id, dayId, newTime),
    queryFn: () => bookingService.visitDayTerms(id, dayId, newTime ?? undefined),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

/** Moves one visit day. The days, the booking and the list are read again afterwards (the days are renumbered when one jumps over another). */
export function useRescheduleVisitDay(id: string, dayId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { newTime: string; requestId: string; acceptedTotalKobo: number }): Promise<VisitDayRescheduleResult> => bookingService.rescheduleVisitDay(id, dayId, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.visitDays(id) });
      void client.invalidateQueries({ queryKey: queryKeys.booking(id) });
      void client.invalidateQueries({ queryKey: queryKeys.bookings });
    },
  });
}
