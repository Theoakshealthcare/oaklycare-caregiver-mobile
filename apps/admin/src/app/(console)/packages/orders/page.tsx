import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PACKAGES_READ } from "@/lib/packages";

import { OrdersList } from "./orders-list";

export const metadata: Metadata = { title: "Package orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={PACKAGES_READ}>
      <OrdersList />
    </RequirePermission>
  );
}
