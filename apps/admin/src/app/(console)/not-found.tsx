import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Shown inside the console frame (side nav kept) for an address no console page answers yet. */
export default function ConsoleNotFound() {
  return (
    <div className="grid max-w-3xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold">This page is not available yet</h1>
        <p className="text-sm text-muted-foreground">
          There is nothing at this address in the console. The page may not be built yet, or the link may be wrong. Pick a
          page from the menu, or go back to Overview.
        </p>
      </div>
      <div>
        <Button asChild variant="outline">
          <Link href="/">
            <ArrowLeft aria-hidden /> Back to Overview
          </Link>
        </Button>
      </div>
    </div>
  );
}
