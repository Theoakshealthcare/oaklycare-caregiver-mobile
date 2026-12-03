import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PACKAGES_PRICING_READ } from "@/lib/packages";

import { CatalogueView } from "./catalogue";

export const metadata: Metadata = { title: "Package catalogue" };

export default function Page() {
  return (
    <RequirePermission anyOf={PACKAGES_PRICING_READ}>
      <CatalogueView />
    </RequirePermission>
  );
}
