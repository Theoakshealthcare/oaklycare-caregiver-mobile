import type { Schemas } from "@oakly/api-client";

import { ApiError, FALLBACK_MESSAGE, messageForError } from "@/src/api/errors";
import { utcIso } from "@/src/domain/dates";
import { formatKobo, termLabel, visitKindLabel, type PackageCatalogue, type PackageDraft, type MonthlyVisit } from "@/src/domain/packages";
import { newRequestId } from "@/src/domain/requestId";
import type { PaymentChannel } from "@/src/domain/paymentMethods";

/** A package order as the backend sends it (`GET /packages/orders/{id}`); the create answer is the same plus `payment_error`. */
export type PackageOrder = Schemas["OrderOut"];
export type CreatedPackageOrder = Schemas["OrderCreatedOut"];
export type OrderVerify = Schemas["OrderVerifyOut"];

/** One idempotency key per checkout screen: reused on every retry of that checkout, a new one for a new checkout (16 to 64 letters, digits, - or _). */
export const newIdempotencyKey = (): string => newRequestId();

/** What the checkout form holds besides the package choices. */
export interface CheckoutForm {
  state: string;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  /** "YYYY-MM-DD" */
  startsOn: string;
  channel: PaymentChannel | undefined;
  /** The either/or pick for each entry of the quote's `choices_required`, keyed by `choiceKey`. */
  picks: Record<string, string>;
}

/** The key of an either/or entry: its kinds, so the same entry always finds its pick. */
export const choiceKey = (visit: Pick<MonthlyVisit, "kinds">): string => visit.kinds.join("|");

/** The order body: what the patient chose and the expected total, never a price. Null while something the order needs is missing. */
export function orderBody(
  key: string,
  draft: PackageDraft,
  form: CheckoutForm,
  choices: readonly MonthlyVisit[],
  expectedTotalKobo: number,
): Schemas["OrderCreateIn"] | null {
  if (!draft.tier || form.latitude === null || form.longitude === null) return null;
  const picks = choices.map((c) => ({ kinds: c.kinds, kind: form.picks[choiceKey(c)] }));
  if (picks.some((p) => !p.kind)) return null;
  return {
    idempotency_key: key,
    task_codes: draft.taskCodes,
    condition_codes: draft.conditionCodes,
    term_months: draft.termMonths,
    tier: draft.tier,
    addon_codes: draft.addonCodes,
    specialist_choices: picks,
    starts_on: form.startsOn,
    expected_total_kobo: expectedTotalKobo,
    patient_address: form.address.trim(),
    patient_latitude: form.latitude,
    patient_longitude: form.longitude,
    patient_city: form.city.trim(),
    patient_state: form.state.trim(),
    booking_for: draft.forWhom,
    ...(form.channel ? { channels: [form.channel] } : {}),
  };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The start dates offered: tomorrow (the backend's own default) and the 13 days after it, "Tomorrow", then "Thu 3 Dec" and so on. */
export function startDateChoices(today: Date = new Date()): { value: string; label: string }[] {
  return Array.from({ length: 14 }, (_, i) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i + 1);
    return { value: isoOf(day), label: i === 0 ? "Tomorrow" : `${WEEKDAYS[day.getDay()]} ${day.getDate()} ${MONTHS[day.getMonth()]}` };
  });
}

/** What the order is doing, in the words the app uses for it. */
export type OrderKind =
  /** Created and waiting for the payment, still inside its window. */
  | "payable"
  /** Paid and running. */
  | "paid"
  /** The window closed unpaid. */
  | "expired"
  /** A charge arrived that matched nothing (wrong amount or currency): support must act, no pay button. */
  | "unmatched"
  /** Money arrived after the order expired: support must act, no pay button. */
  | "late_money"
  | "completed"
  | "cancelled";

/** The state table of the backend guide (section 1). The clock matters: for a few minutes after `payment_expires_at` the status can still read pending. */
export function orderKind(order: Pick<PackageOrder, "status" | "payment_status" | "refund_required" | "payment_expires_at">, now: number = Date.now()): OrderKind {
  if (order.refund_required) return order.payment_status === "paid" ? "late_money" : "unmatched";
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "completed") return "completed";
  if (order.status === "active" && order.payment_status === "paid") return "paid";
  if (order.status === "expired") return "expired";
  if (order.status === "pending_payment") return new Date(utcIso(order.payment_expires_at)).getTime() <= now ? "expired" : "payable";
  return "expired";
}

export const KIND_LABEL: Record<OrderKind, string> = {
  payable: "Waiting for payment",
  paid: "Paid",
  expired: "Expired",
  unmatched: "Payment under review",
  late_money: "Payment under review",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const KIND_TONE: Record<OrderKind, "primary" | "success" | "warning" | "error" | "neutral"> = {
  payable: "warning",
  paid: "success",
  expired: "neutral",
  unmatched: "error",
  late_money: "error",
  completed: "neutral",
  cancelled: "neutral",
};

/** The sentence under the status. Never promises a refund (a person decides) or a start time (the first visit time is not confirmed). */
export function kindSentence(kind: OrderKind): string {
  switch (kind) {
    case "payable":
      return "Your package starts once you have paid.";
    case "paid":
      return "Your package is confirmed and paid. Your care team is shown below.";
    case "expired":
      return "The time to pay for this package ran out. You can start a new one.";
    case "unmatched":
      return "We received a payment we could not match to this package. Oakly support will contact you.";
    case "late_money":
      return "We received your payment after this package expired. Oakly support will contact you.";
    case "completed":
      return "This package has ended.";
    case "cancelled":
      return "This package was cancelled.";
  }
}

/** "Pay within 23 hours", "Pay within 40 minutes", or null once the window has closed. */
export function payWithinText(expiresAt: string, now: number = Date.now()): string | null {
  const minutes = Math.floor((new Date(utcIso(expiresAt)).getTime() - now) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `Pay within ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.floor(minutes / 60);
  return `Pay within ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** "2 carers", "2 nurses + 2 carers": the people the plan puts on the job, from the order's own snapshot. */
export function providersText(plan: Pick<PackageOrder["plan"], "provider_slots">): string {
  const plural = (kind: string, count: number) => (count === 1 ? kind : `${kind}s`);
  return plan.provider_slots
    .map((slot) => {
      const count = Number(slot.count);
      const kind = String(slot.kind);
      return `${count} ${plural(kind, count)}`;
    })
    .join(" + ");
}

/** One line per monthly specialist visit of the plan, naming the patient's pick for an either/or entry. */
export function visitLines(order: Pick<PackageOrder, "plan" | "specialist_choices">, catalogue: Pick<PackageCatalogue, "visit_kinds"> | undefined): string[] {
  const label = (kind: string) => (catalogue ? visitKindLabel(catalogue, kind) : kind.replace(/_/g, " "));
  return order.plan.monthly_visits.map((visit) => {
    const kinds = (visit.kinds as string[]) ?? [];
    const count = Number(visit.count) || 1;
    const pick = kinds.length > 1 ? order.specialist_choices.find((c) => JSON.stringify(c.kinds) === JSON.stringify(kinds))?.kind : undefined;
    const names = pick ? label(String(pick)) : kinds.map(label).join(" or ");
    return `${count} ${names} ${count === 1 ? "visit" : "visits"} a month`;
  });
}

/** Task and condition codes as the catalogue labels them; a code the catalogue no longer lists is shown made readable. */
export function labelsFor(codes: readonly string[], known: readonly { code: string; label: string }[] | undefined): string[] {
  return codes.map((code) => known?.find((k) => k.code === code)?.label ?? code.replace(/_/g, " "));
}

export const orderTotalText = (order: Pick<PackageOrder, "price">): string => formatKobo(order.price.total_kobo);

export const orderTermText = (order: Pick<PackageOrder, "term_months">): string => termLabel(order.term_months);

/** `409 price_changed`: the total the server has now, to show before asking again. Null for any other error. */
export function priceChangedTotal(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.code !== "price_changed") return null;
  const detail = (error.body as { detail?: { current_total_kobo?: unknown } }).detail;
  return typeof detail?.current_total_kobo === "number" ? detail.current_total_kobo : null;
}

/** The sentence for a refused order. The server's own `message` is plain English; a malformed request is a bug and gets the generic one. */
export function orderErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const detail = error.body && typeof error.body === "object" ? (error.body as { detail?: unknown }).detail : undefined;
    if (Array.isArray(detail)) return FALLBACK_MESSAGE;
    if (error.code === "idempotency_key_reused") return FALLBACK_MESSAGE;
    if (error.status === 503 && error.code === "pay_terms_unavailable") return "We can't take new package orders right now. Please try again later.";
  }
  return messageForError(error);
}

/** What asking for a Pay-now link can come back as, from `detail.code`. */
export type LinkOutcome = "paid" | "closed" | "review" | "wait" | "retry";

export function orderLinkOutcome(error: unknown): LinkOutcome {
  if (!(error instanceof ApiError)) return "retry";
  switch (error.code) {
    case "order_already_paid":
      return "paid";
    case "payment_window_expired":
    case "order_not_payable":
    case "order_not_found":
      return "closed";
    case "payment_under_review":
      return "review";
    case "payment_link_in_progress":
      return "wait";
    default:
      return "retry";
  }
}

/** The sentence for a refused Pay-now link. */
export function orderLinkMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === "payment_under_review") return kindSentence("unmatched");
  return messageForError(error);
}

/** "7 Dec 2026" for a date the backend sends without a time ("2026-12-07"), read as that calendar day on any phone. */
export function formatDay(dateOnly: string): string {
  const [y, m, d] = dateOnly.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}
