import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PRICES_READ } from "@/lib/prices";

import { PricesView } from "./prices";

export const metadata: Metadata = { title: "Prices" };

export default function Page() {
  return (
    <RequirePermission anyOf={PRICES_READ}>
      <PricesView />
    </RequirePermission>
  );
}
