import { useIsFocused } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { CARE_TEAM_POLL_MS, careTeamPending } from "@/src/domain/careTeam";
import type { CreatedPackageOrder, PackageOrder } from "@/src/domain/packageOrders";
import { mayHaveUnfilledPlaces } from "@/src/domain/packageUnfilled";
import { packageOrdersService } from "@/src/services/packageOrders.service";

/** The patient's package orders, newest first. Read again each time the screen comes to the front: a payment can settle meanwhile. */
export function usePackageOrders() {
  const enabled = useSession((s) => s.status === "signedIn");
  const focused = useIsFocused();
  return useQuery({ queryKey: queryKeys.packageOrders, queryFn: packageOrdersService.list, enabled: enabled && focused, staleTime: 0 });
}

/**
 * One order. Stale at once, so opening it always shows what the server says now (paid, expired, under review). While the screen is
 * in front and the care team is still being found (or set up) it is read again every 45 seconds: the server pushes nothing.
 */
export function usePackageOrder(id: string) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: queryKeys.packageOrder(id),
    queryFn: () => packageOrdersService.get(id),
    enabled: focused,
    staleTime: 0,
    refetchInterval: (query) => (careTeamPending(query.state.data) ? CARE_TEAM_POLL_MS : false),
  });
}

/** Makes the order; the lists are read again afterwards. */
export function useCreatePackageOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: packageOrdersService.create,
    onSuccess: (order: CreatedPackageOrder) => {
      client.setQueryData(queryKeys.packageOrder(order.id), order);
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders, exact: true });
    },
  });
}

/** The cancel preview, read fresh each time the cancel screen opens (the months used change at a month's turn). */
export function useCancellationPreview(id: string) {
  return useQuery({ queryKey: [...queryKeys.packageOrder(id), "cancellation-preview"], queryFn: () => packageOrdersService.cancellationPreview(id), staleTime: 0 });
}

/** Cancels the order; the answer is the whole order, so the package screen shows the cancellation at once. */
export function useCancelPackageOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason: string | null) => packageOrdersService.cancel(id, reason),
    onSuccess: (result) => {
      client.setQueryData(queryKeys.packageOrder(id), result.order);
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders, exact: true });
    },
  });
}

/** Renews a running package as it is (`renews_order_id`); the package and its new renewal are read again afterwards. */
export function useRenewPackageOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: packageOrdersService.create,
    onSuccess: (order: CreatedPackageOrder) => {
      client.setQueryData(queryKeys.packageOrder(order.id), order);
      void client.invalidateQueries({ queryKey: queryKeys.packageOrder(id), exact: true });
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders, exact: true });
    },
  });
}

/**
 * The places of a running package nobody has taken (unfilled guide, 2.2), read when the order may have one: the term moved, or not
 * every place is taken. Read fresh each time the screen comes to the front; the server recounts twice an hour, so nothing to poll.
 */
export function useUnfilledSlots(order: PackageOrder | undefined) {
  const focused = useIsFocused();
  const id = order?.id ?? "";
  return useQuery({
    queryKey: queryKeys.packageUnfilled(id),
    queryFn: () => packageOrdersService.unfilled(id),
    enabled: focused && !!order && mayHaveUnfilledPlaces(order),
    staleTime: 0,
  });
}

/** Cancels one place nobody took. The answer carries the refreshed places; the order is read again (its end date can move back). */
export function useCancelPlace(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ slotId, reason }: { slotId: string; reason: string | null }) => packageOrdersService.cancelPlace(id, slotId, reason),
    onSuccess: (result) => {
      client.setQueryData(queryKeys.packageUnfilled(id), result.unfilled);
      void client.invalidateQueries({ queryKey: queryKeys.packageOrder(id), exact: true });
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders, exact: true });
    },
  });
}

/** Cancels the whole package because nobody came; the answer is the whole order, so My package shows the cancellation at once. */
export function useCancelUnfilledOrder(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason: string | null) => packageOrdersService.cancelUnfilled(id, reason),
    onSuccess: (result) => {
      client.setQueryData(queryKeys.packageOrder(id), result.order);
      void client.invalidateQueries({ queryKey: queryKeys.packageOrders, exact: true });
    },
  });
}
