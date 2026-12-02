import type { Schemas } from "@oakly/api-client";

import { utcIso } from "@/src/domain/dates";
import { formatKobo } from "@/src/domain/packages";
import { formatDay, newIdempotencyKey, type PackageOrder } from "@/src/domain/packageOrders";

/**
 * Renewal and cancel of a running care package, in the app's words. Everything here reads what the server sent
 * (`backend/docs/fe-integration-guide-patient-care-package-renewal.md` and `...-cancel.md`); nothing is worked out on the phone.
 */

export type Renewal = NonNullable<PackageOrder["renewal"]>;
export type RenewalOf = Schemas["RenewalOfOut"];
export type CancelPreview = Schemas["CancelPreviewOut"];
export type Cancellation = NonNullable<PackageOrder["cancellation"]>;

const LAGOS_OFFSET_MS = 60 * 60 * 1000;

/** Today in Lagos as "YYYY-MM-DD": the server's dates (`ends_on`, `renewal_opens_on`) are Lagos days. */
export const lagosToday = (now: number = Date.now()): string => new Date(now + LAGOS_OFFSET_MS).toISOString().slice(0, 10);

/** What the renewal card on My package shows. */
export type RenewalState =
  /** Nothing to show: not a running paid package, cancelled, or before the window. */
  | { kind: "none" }
  /** The server made a renewal (or the patient did) that can still be paid. */
  | { kind: "pay"; renewal: Renewal }
  /** The renewal is paid: the next term is booked. */
  | { kind: "renewed"; renewal: Renewal }
  /** The renewal ran out unpaid (or was replaced and closed) and the old term has not ended: the patient may renew again. */
  | { kind: "renew_again"; renewal: Renewal }
  /** Inside the window with no renewal: the plan is no longer sold, so a new package is the way on. */
  | { kind: "unavailable" };

/** The state table of the renewal guide (section 7). The clock matters for a pending renewal whose pay-by time has passed. */
export function renewalState(
  order: Pick<PackageOrder, "status" | "payment_status" | "cancellation" | "renewal" | "renewal_opens_on" | "ends_on">,
  now: number = Date.now(),
): RenewalState {
  if (order.status !== "active" || order.payment_status !== "paid" || order.cancellation) return { kind: "none" };
  const today = lagosToday(now);
  if (today > order.ends_on) return { kind: "none" };
  const renewal = order.renewal ?? null;
  if (!renewal) {
    if (order.renewal_opens_on && today >= order.renewal_opens_on) return { kind: "unavailable" };
    return { kind: "none" };
  }
  if (renewal.status === "active") return { kind: "renewed", renewal };
  if (renewal.status === "pending_payment" && new Date(utcIso(renewal.payment_expires_at)).getTime() > now) return { kind: "pay", renewal };
  return { kind: "renew_again", renewal };
}

/** "The monthly price has gone up by ₦10,000 since you last paid." / "... gone down by ..." / "The monthly price is the same as before." */
export function priceChangeSentence(of: Pick<RenewalOf, "monthly_change_kobo" | "price_changed">): string {
  if (!of.price_changed || of.monthly_change_kobo === 0) return "The monthly price is the same as before.";
  const amount = formatKobo(Math.abs(of.monthly_change_kobo));
  return of.monthly_change_kobo > 0
    ? `The monthly price has gone up by ${amount} since you last paid.`
    : `The monthly price has gone down by ${amount} since you last paid.`;
}

/** "31 Dec 2026, 11:00 PM" is midnight in Lagos: the pay-by moment is shown as the last DAY to pay, which is what the patient needs. */
export function payByDay(paymentExpiresAt: string): string {
  const lagos = new Date(new Date(utcIso(paymentExpiresAt)).getTime() + LAGOS_OFFSET_MS - 1);
  return formatDay(lagos.toISOString().slice(0, 10));
}

/**
 * The body that renews the package as it is (same tier, term, tasks, extras, picks and address) through the normal checkout, for a
 * renewal that ran out unpaid (`renew_again`). The server prices it at today's catalogue and answers with the new renewal, whose price
 * change the card shows BEFORE the patient pays. Null when the order lacks what a checkout needs (no map point): start a new package.
 */
export function renewAsIsBody(order: PackageOrder, key: string = newIdempotencyKey()): Schemas["OrderCreateIn"] | null {
  if (order.patient_latitude === null || order.patient_longitude === null || !order.patient_address) return null;
  const picks = order.specialist_choices.flatMap((c) => {
    const kinds = (c as { kinds?: unknown }).kinds;
    const kind = (c as { kind?: unknown }).kind;
    return Array.isArray(kinds) && typeof kind === "string" ? [{ kinds: kinds.map(String), kind }] : [];
  });
  return {
    idempotency_key: key,
    task_codes: order.task_codes,
    condition_codes: order.condition_codes,
    term_months: order.term_months,
    tier: order.tier as Schemas["OrderCreateIn"]["tier"],
    addon_codes: order.addons.map((a) => a.code),
    specialist_choices: picks,
    patient_address: order.patient_address,
    patient_latitude: order.patient_latitude,
    patient_longitude: order.patient_longitude,
    patient_city: order.patient_city,
    patient_state: order.patient_state,
    booking_for: order.booking_for,
    renews_order_id: order.id,
  };
}

/** The refund line under a cancelled package (cancel guide, section 4). Never "refunded" before the server says `succeeded`. */
export function refundStatusText(refund: Pick<NonNullable<Cancellation["refund"]>, "status" | "refunded_kobo">): string {
  switch (refund.status) {
    case "pending_approval":
      return "We are reviewing your refund.";
    case "approved":
    case "processing":
      return "Your refund is on its way. Your bank can take several days to show it.";
    case "needs_attention":
      return "We need your bank details to send your refund. Our team will contact you.";
    case "succeeded":
      return `Refunded ${formatKobo(refund.refunded_kobo)} to the card you paid with.`;
    case "rejected":
    case "closed":
    case "failed":
      return "Please contact Oakly support about your refund.";
    default:
      // `needs_review` or a status this app does not know yet: a person is looking at it.
      return "Oakly is checking your refund.";
  }
}
