"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { visibleNav } from "@/lib/nav";

/** Placeholder until the dashboard figures are built: a welcome and the way into the work the admin's roles cover. */
export function OverviewPlaceholder() {
  const { admin, can } = useAuth();
  const permissions = admin?.permissions ?? [];
  const first = admin?.full_name.split(" ")[0] ?? "";
  return (
    <div className="grid max-w-3xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome{first ? `, ${first}` : ""}</h1>
        <p className="text-sm text-muted-foreground">
          {visibleNav(permissions).some((group) => group.items.some((item) => item.href !== "/"))
            ? "Dashboard figures are not built yet. Start from a page in the menu."
            : "Dashboard figures are not built yet, and your role does not open any other page. Ask a Super Admin if you need access."}
        </p>
      </div>
      {can("caregivers.read") ? (
        <div className="flex items-center justify-between rounded-lg border bg-card p-4">
          <div>
            <h2 className="font-medium">Caregiver applications</h2>
            <p className="text-sm text-muted-foreground">Review documents, checks and skills, then approve.</p>
          </div>
          <Button asChild variant="outline">
            <Link href="/caregivers/applications">
              Open queue <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
