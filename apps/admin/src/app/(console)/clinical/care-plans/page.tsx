import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { CARE_PLANS_READ } from "@/lib/care-plans";

import { CarePlansList } from "./care-plans-list";

export const metadata: Metadata = { title: "Care plans" };

export default function Page() {
  return (
    <RequirePermission anyOf={[CARE_PLANS_READ]}>
      <CarePlansList />
    </RequirePermission>
  );
}
