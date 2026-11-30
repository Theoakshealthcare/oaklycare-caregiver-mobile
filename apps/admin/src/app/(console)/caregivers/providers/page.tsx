import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";

import { ProvidersView } from "./providers";

export const metadata: Metadata = { title: "Providers" };

export default function ProvidersPage() {
  return (
    <RequirePermission anyOf={["caregivers.read"]}>
      <ProvidersView />
    </RequirePermission>
  );
}
