import { useIsFocused } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import { CARE_TEAM_POLL_MS, careTeamPending } from "@/src/domain/careTeam";
import type { CreatedPackageOrder } from "@/src/domain/packageOrders";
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
