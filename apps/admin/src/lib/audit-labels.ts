/**
 * Words for the keys the booking timeline and the application history carry (ADM-13, ADM-14).
 *
 * The API already sends the words (the timeline `title`, the history `action_label`). This map is the fallback for an
 * older API, or a key the API has no label for yet: a raw key ("booking.assign", "no_caregiver_found") is never shown
 * as it is.
 */

const ACTION_LABELS: Record<string, string> = {
  "booking.assign": "Offered to a caregiver",
  "booking.force_assign": "Assigned a caregiver",
  "booking.reassign": "Changed the caregiver",
  "booking.redispatch": "Sent out again",
  "booking.cancel": "Cancelled the booking",
  "booking.correct_status": "Corrected the status",
  "booking.confirm_address": "Confirmed the address",
  "booking.flag_no_show": "Flagged a no-show",
  "booking.clinical_view": "Viewed clinical details",
  "caregiver.view": "Viewed the application",
  "caregiver.approve": "Approved",
  "caregiver.reject": "Rejected",
  "caregiver.request_changes": "Asked for changes",
  "caregiver.reinstate": "Reinstated",
  "caregiver.suspend": "Suspended",
  "caregiver.auto_suspend": "Suspended automatically",
  "caregiver.skills_set": "Set the skills",
  "caregiver_document.verified": "Verified a document",
  "caregiver_document.rejected": "Rejected a document",
};

const EVENT_LABELS: Record<string, string> = {
  no_caregiver_found: "No caregiver found",
  payment_received: "Payment received",
  booking_cancelled_by_admin: "Cancelled by Oakly",
  booking_cancelled_by_caregiver: "Cancelled by the caregiver",
  caregiver_assigned: "Caregiver assigned",
  caregiver_reassigned: "Caregiver changed",
};

const RAW_KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;

/** "booking.flag_no_show" -> "Booking flag no show": readable even when no label is known. */
function words(key: string): string {
  const text = key.replace(/[._]/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** An audit action key as words. */
export function adminActionLabel(key: string, label?: string | null): string {
  if (label && !RAW_KEY.test(label)) return label;
  return ACTION_LABELS[key] ?? words(key);
}

/** A timeline title as words: the API's title, unless it is (or ends in) a raw key from an older API. */
export function timelineTitle(title: string): string {
  if (RAW_KEY.test(title)) return ACTION_LABELS[title] ?? EVENT_LABELS[title] ?? words(title);
  const old = /^(Event queued|Event delivered|Offer): ?([a-z0-9_]+)$/.exec(title) ?? /^(Offer) ([a-z0-9_]+)$/.exec(title);
  if (old) {
    const [, kind = "", key = ""] = old;
    const what = EVENT_LABELS[key] ?? words(key);
    if (kind === "Offer") return `Offer ${what.toLowerCase()}`;
    return `${kind === "Event queued" ? "Notice queued" : "Notice sent"}: ${what}`;
  }
  return title;
}
