import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PACKAGES_READ } from "@/lib/packages";

import { StaffingQueue } from "./staffing-queue";

export const metadata: Metadata = { title: "Package staffing" };

export default function Page() {
  return (
    <RequirePermission anyOf={PACKAGES_READ}>
      <StaffingQueue />
    </RequirePermission>
  );
}
