import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { CARE_PLANS_READ } from "@/lib/care-plans";

import { CarePlanView } from "../care-plan-detail";

export const metadata: Metadata = { title: "Care plan" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={[CARE_PLANS_READ]}>
      <CarePlanView id={id} />
    </RequirePermission>
  );
}
