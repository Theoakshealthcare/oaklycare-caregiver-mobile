import type { Schemas } from "@oakly/api-client";
import { formatWat } from "@/lib/format";

export type PendingOffer = Schemas["PendingOfferOut"];

/** "Offered to Ada O. by Placeholder Admin, 2 Dec 2026 10:15 WAT. Waiting for their answer." */
export function pendingOfferText(offer: PendingOffer): string {
  return `Offered to ${offer.caregiver_name} by ${offer.offered_by}, ${formatWat(offer.offered_at)}. Waiting for their answer.`;
}

/**
 * The offer an admin made by hand that the caregiver has not answered (ADM-12, `pending_offer` on the staffing queue, the order
 * slots and the unmatched queue). Shown in place of "Dispatch found nobody", so a second admin does not offer the same slot again.
 */
export function PendingOfferNote({ offer }: { offer: PendingOffer }) {
  return (
    <p className="mt-1 max-w-[16rem] text-xs font-medium text-amber-800" data-testid="pending-offer">
      {pendingOfferText(offer)}
    </p>
  );
}
