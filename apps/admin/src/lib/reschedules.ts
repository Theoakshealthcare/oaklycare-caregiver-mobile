/**
 * Words for a booking's reschedule history (backend `reschedules` on the booking detail, patient reschedule FE guide section 7).
 * Money is kobo on the wire; formatted only here. Every row is priced against the amount ORIGINALLY paid, so the rows are never
 * added up: `reschedule_credit_due_kobo` on the booking is the amount owed (the newest row's credit) and every older row is
 * `superseded`.
 */
import type { BookingDetail } from "@/lib/bookings";
import { formatNaira } from "@/lib/format";

export type RescheduleRow = BookingDetail["reschedules"][number];

/** What one row says about money: the quote, and what it meant against what was paid. */
export function rowPriceText(row: RescheduleRow): string {
  const quote = formatNaira(row.new_total_kobo);
  if (row.price_handling === "credit_due") {
    return `${quote} (paid ${formatNaira(row.old_total_kobo)}, ${formatNaira(-row.price_difference_kobo)} less)`;
  }
  return `${quote} (same as paid)`;
}

/** The credit of one row: what it would owe on its own, and whether it still counts. */
export function rowCreditText(row: RescheduleRow): string {
  if (row.price_handling !== "credit_due") return "None";
  const credit = formatNaira(-row.price_difference_kobo);
  return row.superseded ? `${credit}, replaced by a later reschedule` : credit;
}

/**
 * The sentence above the table. `refundRequired` is the booking's own flag: once the visit was completed the owed amount is a
 * pending refund in the refund queue; before that it is only a promise the family was told about.
 */
export function creditSummary(creditDueKobo: number, refundRequired: boolean, reason: string | null | undefined): string | null {
  if (creditDueKobo <= 0) return null;
  const owed = formatNaira(creditDueKobo);
  if (refundRequired && reason === "reschedule_price_difference") {
    return `${owed} is owed to the family for the lower price at the new time. It is in the refund queue as a pending refund: a person approves it, nothing is paid by itself.`;
  }
  return `${owed} will be owed to the family for the lower price at the new time (the newest reschedule only). It is queued as a pending refund when the visit is completed; a cancellation instead already includes it.`;
}
