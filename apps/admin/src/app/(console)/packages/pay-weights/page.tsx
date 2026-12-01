import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PACKAGES_READ } from "@/lib/packages";

import { PayWeightsView } from "./pay-weights";

export const metadata: Metadata = { title: "Provider pay weights" };

export default function Page() {
  return (
    <RequirePermission anyOf={PACKAGES_READ}>
      <PayWeightsView />
    </RequirePermission>
  );
}
