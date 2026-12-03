import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { authService } from "@/src/services/auth.service";
import { homePollInterval } from "@/src/home/homeModel";
import { bookingService, type Booking, type BookingAction, type VisitAction } from "@/src/services/booking.service";
import { chatsService, type ChatCursor } from "@/src/services/chats.service";
import { clientsService } from "@/src/services/clients.service";
import { caregiverService } from "@/src/services/caregiver.service";
import { notificationService } from "@/src/services/notification.service";
import type { EntryMeta } from "@/src/services/carePlans.service";
import { vitalsService, type NewVital } from "@/src/services/vitals.service";
import { walletService, type BankAccountInput } from "@/src/services/wallet.service";
import { historyStart } from "@/src/vitals/vitalsModel";
import { earningMonthFor, findEarningRow } from "@/src/wallet/bookingEarning";
import { locationService } from "@/src/supply/locationService";

function useSignedIn(): boolean {
  return useSession((s) => s.status === "signedIn");
}

export function useMe() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: queryKeys.me, queryFn: authService.getMe, enabled });
}

export function useVerificationStatus(enabled = true, refetchInterval?: number) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.verificationStatus,
    queryFn: caregiverService.getVerificationStatus,
    enabled: signedIn && enabled,
    refetchInterval,
  });
}

export function useFormOptions() {
  return useQuery({ queryKey: queryKeys.formOptions, queryFn: caregiverService.getFormOptions, staleTime: Infinity });
}

/** The caregiver's own uploads and, per role they apply as, the licence asked for and where it stands. */
export function useMyDocuments(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.myDocuments,
    queryFn: caregiverService.getMyDocuments,
    enabled: signedIn && enabled,
  });
}

/** The three lists on the bookings screen. */
export type BookingsTab = "new_requests" | "upcoming" | "completed";

export function useBookingsTab(tab: BookingsTab) {
  return useQuery({
    queryKey: queryKeys.bookings(tab),
    queryFn: () =>
      tab === "upcoming"
        ? bookingService.listActive()
        : bookingService.listCaregiverBookings(tab === "completed" ? "completed" : "new_requests"),
  });
}

export function useBooking(bookingId: string, enabled = true, refetchInterval?: number) {
  return useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => bookingService.getBooking(bookingId),
    enabled,
    refetchInterval,
  });
}

/**
 * GET /caregiver/home: the whole home screen in one call. Polled per the guide (section 13):
 * every 20 s while available or on a visit, every 60 s otherwise; also refetched when the app comes
 * to the foreground (`src/api/focus.ts`) and when the screen regains focus.
 */
export function useCaregiverHome() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: queryKeys.home,
    queryFn: locationService.getHome,
    enabled,
    refetchInterval: (query) => homePollInterval(query.state.data),
    staleTime: 10_000,
  });
}

/**
 * accept / decline / on_my_way / start / complete. Always refetches the lists and home afterwards,
 * also on failure (a 409 means what is on screen is stale).
 */
export function useBookingAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: { bookingId: string; action: BookingAction | VisitAction; visitCode?: string; visitDay?: number }) =>
      // The fourth argument only travels for a recurring booking, so an ordinary booking's call is exactly what it always was.
      vars.visitDay === undefined
        ? bookingService.act(vars.bookingId, vars.action, vars.visitCode)
        : bookingService.act(vars.bookingId, vars.action, vars.visitCode, vars.visitDay),
    onSettled: (_data, _error, vars) => {
      void client.invalidateQueries({ queryKey: queryKeys.allBookings });
      void client.invalidateQueries({ queryKey: queryKeys.booking(vars.bookingId) });
      void client.invalidateQueries({ queryKey: queryKeys.home });
      // The offer rows in Notifications carry the carer's answer ("You declined", "Accepted"), so they refetch too (CG-AD).
      void client.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useChatMessages(bookingId: string) {
  return useQuery({
    queryKey: queryKeys.chat(bookingId),
    queryFn: () => bookingService.listChatMessages(bookingId),
    refetchInterval: 5_000,
  });
}

/** How often the Chats tab refreshes while it is showing (the chat itself polls every 5 s). */
export const CHATS_POLL_MS = 20_000;

/**
 * The Chats tab: the caregiver's conversations, paged by the server's cursor. Fetches and polls only while the tab is
 * showing (`active`); the pager keeps every tab mounted.
 */
export function useChatList(active = true) {
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: queryKeys.chats,
    queryFn: ({ pageParam }) => chatsService.listChats(pageParam),
    initialPageParam: undefined as ChatCursor | undefined,
    getNextPageParam: (last): ChatCursor | undefined =>
      last.next_before && last.next_before_id ? { before: last.next_before, before_id: last.next_before_id } : undefined,
    enabled: signedIn && active,
    refetchInterval: active ? CHATS_POLL_MS : false,
  });
}

export function useSendChatMessage(bookingId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => bookingService.sendChatMessage(bookingId, message),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.chats });
      return client.invalidateQueries({ queryKey: queryKeys.chat(bookingId) });
    },
  });
}

export function useNotes(bookingId: string) {
  return useQuery({ queryKey: queryKeys.notes(bookingId), queryFn: () => bookingService.listNotes(bookingId) });
}

export function useNotifications() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: queryKeys.notifications, queryFn: notificationService.list, enabled });
}

export function useCaregiverProfile() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: queryKeys.caregiverProfile, queryFn: caregiverService.getProfile, enabled });
}

export function useWallet() {
  const enabled = useSignedIn();
  // "always": back in the app, the balance and a Finance decision on the payout account show at once, however fresh the copy (I-1).
  return useQuery({ queryKey: queryKeys.wallet, queryFn: walletService.getWallet, enabled, refetchOnWindowFocus: "always" });
}

export function useWalletTransactions(month: string) {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: queryKeys.walletTransactions(month),
    queryFn: () => walletService.getTransactions(month),
    enabled,
  });
}

/**
 * The wallet row of a completed visit's earning, so Job Details can say "Under review" for a held
 * (short-visit) earning. Fetches nothing before the visit is completed; reuses the wallet's month query.
 */
export function useBookingEarningRow(booking: Booking | undefined) {
  const enabled = useSignedIn();
  const month = booking ? earningMonthFor(booking) : null;
  const rows = useQuery({
    queryKey: queryKeys.walletTransactions(month ?? ""),
    queryFn: () => walletService.getTransactions(month ?? undefined),
    enabled: enabled && month !== null,
  });
  return booking ? findEarningRow(rows.data, booking.id) : undefined;
}

/** `null` data means no account is saved yet (404), not an error. */
export function useBankAccount() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: queryKeys.bankAccount, queryFn: walletService.getBankAccount, enabled, refetchOnWindowFocus: "always" });
}

/** The bank list changes rarely (the backend caches it for a day), so keep it for the session. */
export function useBanks(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.banks,
    queryFn: walletService.getBanks,
    enabled: signedIn && enabled,
    staleTime: 24 * 60 * 60 * 1000,
  });
}

export function useResolveBankAccount() {
  return useMutation({ mutationFn: (input: BankAccountInput) => walletService.resolveBankAccount(input) });
}

/** Saving can pause payouts for 24 h, so the wallet is refetched too (it carries `payouts_blocked_until`). */
export function useSaveBankAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BankAccountInput) => walletService.updateBankAccount(input),
    onSuccess: (account) => {
      client.setQueryData(queryKeys.bankAccount, account);
      void client.invalidateQueries({ queryKey: queryKeys.wallet });
    },
  });
}

/**
 * The last 30 days of a patient's vitals (newest first): the grid, the charts and the history all
 * read this one call. In memory only (`gcTime` short, cleared on sign-out); a 403 is not retried.
 */
export function useVitals(patientId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: queryKeys.vitals(patientId ?? ""),
    queryFn: () => vitalsService.list(patientId as string, historyStart()),
    enabled: enabled && !!patientId,
    gcTime: 2 * 60_000,
  });
}

/** Every reading the patient has on record (the "View all history" list), fetched only while that screen is open. */
export function useVitalHistory(patientId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.vitalsAll(patientId ?? ""),
    queryFn: () => vitalsService.list(patientId as string),
    enabled: !!patientId,
    gcTime: 2 * 60_000,
  });
}

export function useCreateVital() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vital: NewVital & { entry?: EntryMeta }) => vitalsService.create(vital, vital.entry),
    onSuccess: (_data, vital) => client.invalidateQueries({ queryKey: queryKeys.vitals(vital.patientId) }),
  });
}

/** The client of a live visit. Short-lived in memory; a 404 (the visit is no longer live) is not retried. */
export function useClientProfile(bookingId: string, wanted = true) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.clientProfile(bookingId),
    queryFn: () => clientsService.getClientProfile(bookingId),
    enabled: signedIn && wanted,
    gcTime: 2 * 60_000,
  });
}
