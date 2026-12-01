import { useIsFocused } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/src/api/keys";
import { useSession } from "@/src/auth";
import type { CreatedPackageOrder } from "@/src/domain/packageOrders";
import { packageOrdersService } from "@/src/services/packageOrders.service";

/** The patient's package orders, newest first. Read again each time the screen comes to the front: a payment can settle meanwhile. */
export function usePackageOrders() {
  const enabled = useSession((s) => s.status === "signedIn");
  const focused = useIsFocused();
  return useQuery({ queryKey: queryKeys.packageOrders, queryFn: packageOrdersService.list, enabled: enabled && focused, staleTime: 0 });
}

/** One order. Stale at once, so opening it always shows what the server says now (paid, expired, under review). */
export function usePackageOrder(id: string) {
  const focused = useIsFocused();
  return useQuery({ queryKey: queryKeys.packageOrder(id), queryFn: () => packageOrdersService.get(id), enabled: focused, staleTime: 0 });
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
