import type { Metadata } from "next";

import { RequirePermission } from "@/components/permission-gate";
import { PACKAGES_READ } from "@/lib/packages";

import { OrderView } from "../order-detail";

export const metadata: Metadata = { title: "Package order" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={PACKAGES_READ}>
      <OrderView id={id} />
    </RequirePermission>
  );
}
