import { formatNaira } from "./format";

/**
 * What the patient screens know about a booking. `src/services/bookingMapper.ts` maps the api-client `BookingResponse`
 * to this shape (statuses and `dispatch_state` as the backend sends them), so the screens never read raw API fields.
 */
export type BookingStatus = "pending" | "accepted" | "en_route" | "in_progress" | "completed" | "cancelled" | "declined";
export type DispatchState = "dispatching" | "matched" | "unmatched";
export type PaymentState = "pending" | "paid" | "failed" | "refunded" | "partially_refunded";
export type BookingTab = "upcoming" | "completed" | "canceled";
export type RefundStatus = "under_review" | "processing" | "needs_bank_details" | "refunded" | "declined" | "contact_support";
export type FeeTier = "none" | "standard" | "late";

export interface Refund {
  status: RefundStatus;
  /** Naira, or null while the person approving still has to decide the amount. */
  amount: number | null;
}

export interface Booking {
  id: string;
  /** The booking code shown to the family (`booking_code`). */
  reference: string;
  service: string;
  bookingFor: string;
  scheduledAt: string;
  /** The length in minutes (the API stores minutes; a visit can be 90). */
  durationMinutes: number;
  address: string;
  amount: number;
  paymentStatus: PaymentState;
  status: BookingStatus;
  dispatchState: DispatchState | null;
  /**
   * Only the first name: that is what the family needs, and the API sends no caregiver phone number. `photoUrl` is the
   * caregiver's profile photo (null when none was uploaded) and `role` their specialization, both as the API sends them.
   */
  caregiver: { firstName: string; photoUrl: string | null; role: string | null } | null;
  /** The 4-digit code the patient reads out to the caregiver on arrival; only the detail carries it, only while accepted / en route. */
  visitCode: string | null;
  /** Naira charged for cancelling: `null` unless the booker cancelled (`null` is not `0`; `0` is a free cancel). */
  cancelFee: number | null;
  cancelFeeTier: FeeTier | null;
  refund: Refund | null;
  /** `chat_open`: false once the chat closed (24 h after the visit, or the booking was cancelled); null when the API sent none, which counts as open. */
  chatOpen: boolean | null;
  /** `chat_closes_at` as an explicit-UTC time: set once the visit is completed; null before that and for a cancelled booking. */
  chatClosesAt: string | null;
  /**
   * The patient's own reschedule numbers (`reschedule_count`, `can_reschedule`, `reschedules_left`): all three come together,
   * and are null when the API sent none. `canReschedule` ignores the price, so `reschedule-terms` still has the last word.
   */
  reschedule: { count: number; left: number; canReschedule: boolean } | null;
  /**
   * Set for a recurring booking (a series: one caregiver, many visit days). `dayIndex` is the CURRENT visit day (the one the
   * booking's own date describes). Null for an ordinary booking. The whole booking cannot be rescheduled or cancelled in the app;
   * one visit day can be moved at a time (`VisitDays`).
   */
  series: { dayIndex: number; daysTotal: number; daysCompleted: number } | null;
  /** True for a visit that belongs to a paid care package: its money sits on the package order, so the visit itself shows no amount. */
  inPackage: boolean;
}

export function tabForStatus(status: BookingStatus): BookingTab {
  if (status === "completed") return "completed";
  if (status === "cancelled" || status === "declined") return "canceled";
  return "upcoming";
}

/** Created but not paid yet (so no caregiver is being looked for): the "Pay now" case. */
export function needsPayment(booking: Pick<Booking, "status" | "paymentStatus">): boolean {
  return booking.status === "pending" && booking.paymentStatus === "pending";
}

/**
 * Paid, and the caregiver search ended with nobody (`dispatch_state` "unmatched"): the detail says the money is safe and offers
 * Contact support and Cancel for a full refund (SP-09, owner 2026-12-02; the server refunds every naira of such a cancel, test
 * `test_cancelling_a_paid_booking_nobody_was_found_for_refunds_every_naira`). Oakly may still find someone, so it is not final.
 */
export function noCaregiverFound(booking: Pick<Booking, "status" | "dispatchState" | "paymentStatus">): boolean {
  return booking.status === "pending" && booking.paymentStatus === "paid" && booking.dispatchState === "unmatched";
}

/** SP-09: the two sentences the detail shows for `noCaregiverFound` (owner's wording). */
export const NO_CAREGIVER_FOUND_TEXT = "We couldn't find a caregiver for this time. Your money is safe.";

/**
 * One plain sentence for where a booking is. `status` comes first: `dispatch_state` is never cleared on a cancelled
 * booking (it can still read "dispatching"), so it only matters while the booking is `pending` and paid.
 */
export function statusLabel(booking: Pick<Booking, "status" | "dispatchState" | "paymentStatus">): string {
  switch (booking.status) {
    case "pending":
      if (booking.paymentStatus !== "paid") return "Payment pending";
      return booking.dispatchState === "unmatched" ? "No caregiver found yet" : "Looking for a caregiver";
    case "accepted":
      return "Caregiver assigned";
    case "en_route":
      return "Caregiver is on the way";
    case "in_progress":
      return "Visit in progress";
    case "completed":
      return "Completed";
    case "cancelled":
      return booking.paymentStatus === "failed" ? "Payment failed" : "Canceled";
    case "declined":
      return "Declined";
  }
}

/**
 * A booking that is still moving: the detail and the lists refresh while it is open. A visit under way counts: it is the last
 * step before "completed", and a screen that stops reading at "in progress" still says so long after the visit has ended.
 */
export function isActive(booking: Pick<Booking, "status">): boolean {
  return booking.status === "pending" || booking.status === "accepted" || booking.status === "en_route" || booking.status === "in_progress";
}

/** The visit code is only for the patient to read out, and only until the visit starts. */
export function showsVisitCode(booking: Pick<Booking, "status" | "visitCode">): boolean {
  return booking.visitCode !== null && (booking.status === "accepted" || booking.status === "en_route");
}

/**
 * The app offers cancel while the booking is looking for a caregiver, accepted or on the way (`cancel-terms` has the last word).
 * Never for a recurring booking: the server refuses it (409) and sends the person to support, so the button would only lead to a dead end.
 */
export function canCancel(booking: Pick<Booking, "status"> & { series?: Booking["series"] }): boolean {
  if (booking.series) return false;
  return booking.status === "pending" || booking.status === "accepted" || booking.status === "en_route";
}

/** The chat is for the visit: once a booking is cancelled there is nobody left to talk to about it. */
export function canChat(booking: Pick<Booking, "status"> & { caregiver: unknown | null }): boolean {
  return booking.caregiver !== null && booking.status !== "cancelled";
}

export type ChipTone = "primary" | "success" | "warning" | "error" | "neutral";

/**
 * The money chip on the booking detail. A cancelled booking is never "PAID": the chip says where the refund is, or just
 * "CANCELED" when nothing was charged, so it can never sit beside the status line and contradict it.
 */
export function paymentChip(booking: Pick<Booking, "status" | "paymentStatus" | "refund">): { label: string; tone: ChipTone } {
  if (booking.status === "cancelled") {
    const refund = booking.refund;
    if (refund?.status === "refunded") return { label: "REFUNDED", tone: "neutral" };
    if (refund?.status === "declined") return { label: "REFUND DECLINED", tone: "error" };
    if (refund) return { label: "REFUND PENDING", tone: "warning" };
    if (booking.paymentStatus === "refunded" || booking.paymentStatus === "partially_refunded") return { label: "REFUNDED", tone: "neutral" };
    if (booking.paymentStatus === "failed") return { label: "PAYMENT FAILED", tone: "error" };
    return { label: "CANCELED", tone: "neutral" };
  }
  switch (booking.paymentStatus) {
    case "paid":
      return { label: "PAID", tone: "success" };
    case "refunded":
    case "partially_refunded":
      return { label: "REFUNDED", tone: "neutral" };
    case "failed":
      return { label: "PAYMENT FAILED", tone: "error" };
    case "pending":
      return { label: "PAYMENT PENDING", tone: "warning" };
  }
}

export function canTrack(booking: Pick<Booking, "status">): boolean {
  return booking.status === "accepted" || booking.status === "en_route" || booking.status === "in_progress";
}

/** What the family is told about a refund (the backend's six simplified statuses; internal refund states are never shown). */
export function refundText(refund: Refund): string {
  switch (refund.status) {
    case "under_review":
      return "Your refund is being reviewed.";
    case "processing":
      return "Your refund has been approved and is on its way.";
    case "needs_bank_details":
      return "Our team will contact you for your bank details.";
    case "refunded":
      return "Your refund has been sent.";
    case "declined":
      return "This refund was not approved. Contact support.";
    case "contact_support":
      return "Please contact support about this refund.";
  }
}

export const REFUND_DESTINATION_TEXT = "Refunds are reviewed and sent to your original payment method.";

/** What canceling would cost right now, from `GET /booking/{id}/cancel-terms`. Naira for display, kobo to echo back. */
export interface CancelTerms {
  bookingId: string;
  canCancel: boolean;
  /** `booking_in_progress`, `booking_completed`, `booking_already_cancelled`, `booking_closed`, or null when it can be canceled. */
  reason: string | null;
  /** A sentence that is safe to show, present when it cannot be canceled. */
  message: string | null;
  feeTier: FeeTier;
  feePercent: number;
  feeAmount: number;
  feeAmountKobo: number;
  paidAmount: number;
  refundableAmount: number;
  refundWillBeQueued: boolean;
  caregiverAssigned: boolean;
  /** The admin-editable policy the fee came from; null when it cannot be canceled. */
  policy: { freeHours: number; lateHours: number; feePercent: number; lateFeePercent: number } | null;
}

/** The answer to a cancel: what was charged and what the refund request is. */
export interface CancelResult {
  bookingId: string;
  alreadyCancelled: boolean;
  feeTier: FeeTier;
  feeAmount: number;
  paidAmount: number;
  refundableAmount: number;
  /** `refund_queued`: read this, not "was it unpaid": an unpaid booking whose payment was a moment ahead of its webhook gets a refund. */
  refundQueued: boolean;
  refund: Refund | null;
}

/** Why the fee is what it is, built from the policy numbers in the response (they are admin-editable, never hard-coded). */
export function feeReason(terms: CancelTerms): string {
  const { policy } = terms;
  if (terms.feeTier === "none") {
    if (terms.paidAmount === 0) return "You have not paid yet, so cancelling is free.";
    if (!terms.caregiverAssigned) return "No caregiver is assigned yet, so cancelling is free.";
    return `The visit is more than ${policy?.freeHours} hours away, so cancelling is free.`;
  }
  if (terms.feeTier === "standard") {
    return `The visit is less than ${policy?.freeHours} hours away, so Oakly keeps ${terms.feePercent}% of the service fee.`;
  }
  return `The visit is less than ${policy?.lateHours} hours away or your caregiver is already on the way, so Oakly keeps ${terms.feePercent}% of the service fee.`;
}

export interface BookingDraft {
  /** The chosen relation ("My Mother"): the backend stores it as `booking_for`. */
  forWhom: string;
  /** `service_type` of the chosen service ("nurse"), and its name from the catalogue ("Nurse visit"). */
  serviceType: string;
  serviceLabel: string;
  /** The ticked choices (in the list's order); "Other" opens `assistanceOther`. The text sent is `helpNeeded(draft)`. */
  assistance: string[];
  assistanceOther: string;
  /** Optional: no ticks, "None" alone, or the ticked choices (in the list's order), "Other" with `conditionOther`. */
  condition: string[];
  conditionOther: string;
  date: string;
  time: string;
  /** From the catalogue's allowed lengths; null until chosen. */
  durationMinutes: number | null;
  state: string;
  city: string;
  address: string;
  /** Contact details (prefilled from the account). The booking has no field for them, so they travel inside the special instructions. */
  phone: string;
  email: string;
  /**
   * Where the visit is; the API needs coordinates. They come from the phone's own position ("Use my current location", when the
   * person is at the visit address) or from the typed address looked up on the phone ("Find this address", for a visit at someone
   * else's home). Always set together with `locationSource`, `locationLabel` and `locationKey` (see `domain/visitLocation.ts`).
   */
  latitude: number | null;
  longitude: number | null;
  /** How the coordinates were found; null while there are none. */
  locationSource: "device" | "address" | null;
  /** The address text the phone's geocoder gave back for the coordinates (shown to the person); null when it gave none. */
  locationLabel: string | null;
  /** The typed address (`addressKey`) the coordinates were set against; an edit after that makes them stale. */
  locationKey: string;
  /** "any" or one of the gender / language choices; they travel inside the special instructions text. */
  genderPreference: string;
  languagePreference: string;
  instructions: string;
}

/** What `GET /booking/services` lists: a service that is on sale now, with the lengths it allows. */
export interface BookableService {
  serviceType: string;
  displayName: string;
  minMinutes: number;
  stepMinutes: number;
  maxMinutes: number;
  /** The length of the "Live-in" choice (a stay of that many minutes, valid even above `maxMinutes`), or null when the server has it off. */
  liveInMinutes: number | null;
}

/** The backend takes the ticked choices as one free-text value: they are joined with this. */
export const CHOICE_SEPARATOR = ", ";

/** "Other" is replaced by what was typed (and dropped when nothing was typed); the rest keep their order. */
function choiceTexts(choices: readonly string[], other: string): string[] {
  return choices.map((c) => (c === "Other" ? other.trim() : c)).filter(Boolean);
}

/** The assistance as one text for the backend and the summary: "Walking assistance, Wound dressing" ("Other" is replaced by what was typed). */
export function helpNeeded(draft: Pick<BookingDraft, "assistance" | "assistanceOther">): string {
  return choiceTexts(draft.assistance, draft.assistanceOther).join(CHOICE_SEPARATOR);
}

/** The conditions as one text, or null when none was named ("None" means nothing to send). */
export function conditionText(draft: Pick<BookingDraft, "condition" | "conditionOther">): string | null {
  const text = choiceTexts(
    draft.condition.filter((c) => c !== "None"),
    draft.conditionOther,
  ).join(CHOICE_SEPARATOR);
  return text || null;
}

/** The price the backend preview gave (`POST /booking/preview`). Nothing here is computed on the device. */
export interface BookingQuote {
  serviceFee: number;
  platformFee: number;
  total: number;
  surgeActive: boolean;
  surgeMultiplier: number | null;
  discountActive: boolean;
  discountPercent: number | null;
  peakHoursWarning: string | null;
}

/**
 * What the family sees as the "Booking fee": the service fee and the platform fee as one amount (the patient is not shown
 * the split). Presentation only: the backend's `total` is still service + platform, and that is what is charged.
 */
export function bookingFee(quote: Pick<BookingQuote, "serviceFee" | "platformFee">): number {
  return Math.round((quote.serviceFee + quote.platformFee) * 100) / 100;
}

/** One chat message. `senderId` is the sender's USER id: the patient's own messages carry the `id` of `GET /auth/me`. */
export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  /** An ISO instant (the API's zone-less UTC time, made explicit). */
  sentAt: string;
}


// ---- Reschedule (backend guide: fe-integration-guide-patient-booking-reschedule.md) ----

/** What the visit costs at the new time against what was paid. Naira for display, kobo to echo back. */
export interface ReschedulePrice {
  paidAmount: number;
  paidAmountKobo: number;
  newAmount: number;
  newAmountKobo: number;
  /** `credit_due`: the family paid more than the price now and the difference is refunded after the visit. */
  handling: "none" | "credit_due";
  creditAmount: number;
  creditKobo: number;
}

/** `GET /booking/{id}/reschedule-terms`: the answer to "can it move, and what do the limits and the price say". */
export interface RescheduleTerms {
  bookingId: string;
  canReschedule: boolean;
  /** `reschedule_window_closed`, `reschedule_limit_reached`, `price_increase_needs_support`, `booking_unpaid`, ... or null. */
  reason: string | null;
  message: string | null;
  currentScheduledAt: string;
  freeHours: number;
  reschedulesUsed: number;
  reschedulesAllowed: number;
  reschedulesLeft: number;
  /** The picker bounds: strictly after `earliestNewTime`, up to and including `latestNewTime` (both explicit UTC instants). */
  earliestNewTime: string;
  latestNewTime: string;
  caregiverAssigned: boolean;
  /** Null when the booking cannot be rescheduled. */
  price: ReschedulePrice | null;
  /** The checks of the time asked about: all null when no target time was sent. `newTimeOk` can be false while `canReschedule` is true. */
  newTimeOk: boolean | null;
  newTimeReason: string | null;
  newTimeMessage: string | null;
}

/** `POST /booking/{id}/reschedule` when it worked (`alreadyRescheduled`: a replay of the same request, also a success). */
export interface RescheduleResult {
  bookingId: string;
  alreadyRescheduled: boolean;
  previousScheduledAt: string;
  scheduledAt: string;
  reschedulesUsed: number;
  reschedulesLeft: number;
  caregiverReleased: boolean;
  dispatchState: DispatchState | null;
  price: ReschedulePrice;
}

/** The booking is still waiting for its visit, so "who do I ask" is a real question when the Reschedule button is not offered. */
export function waitsForVisit(booking: Pick<Booking, "status" | "paymentStatus">): boolean {
  return booking.paymentStatus === "paid" && (booking.status === "pending" || booking.status === "accepted");
}

/** The Reschedule button: only when the server said so on the booking itself. */
export function canReschedule(booking: Pick<Booking, "reschedule" | "status" | "paymentStatus">): boolean {
  return booking.reschedule?.canReschedule === true && waitsForVisit(booking);
}

/** "1 free reschedule left" / "2 free reschedules left" / "No free reschedules left". */
export function reschedulesLeftText(left: number): string {
  if (left <= 0) return "No free reschedules left";
  return `${left} free ${left === 1 ? "reschedule" : "reschedules"} left`;
}

/**
 * What the family is told about the price at the new time, before and after they confirm. The paid amount never changes; a lower
 * price is refunded AFTER the visit (no date is promised: Finance sends it once the visit is over).
 */
export function priceNote(price: ReschedulePrice): { headline: string; detail: string | null } {
  if (price.handling === "credit_due" && price.creditAmount > 0) {
    return {
      headline: "Your price for the new time is lower",
      detail: `You paid ${formatNaira(price.paidAmount)}; the price now is ${formatNaira(price.newAmount)}. We will refund the ${formatNaira(price.creditAmount)} difference after your visit.`,
    };
  }
  return { headline: "Your price stays the same", detail: null };
}


// ---- Reschedule one visit day of a recurring booking (backend guide: fe-integration-guide-patient-series-reschedule.md) ----

export type VisitDayStatus = "scheduled" | "in_progress" | "completed" | "missed" | "cancelled";

/** One visit day of a series, with whether it can be moved right now. Identify it by `id`: `dayIndex` is renumbered when a day jumps over another. */
export interface VisitDay {
  id: string;
  dayIndex: number;
  startsAt: string;
  endsAt: string;
  status: VisitDayStatus;
  canReschedule: boolean;
  /** `reschedule_window_closed`, `reschedule_limit_reached`, `visit_day_not_reschedulable`, `series_not_staffed`, ... or null. */
  reason: string | null;
  message: string | null;
  reschedulesUsed: number;
  reschedulesLeft: number;
}

/** `GET /booking/{id}/visit-days`: every day of the series, oldest first. */
export interface VisitDays {
  bookingId: string;
  reference: string;
  freeHours: number;
  reschedulesAllowedPerDay: number;
  caregiverAssigned: boolean;
  days: VisitDay[];
}

/** `GET /booking/{id}/visit-days/{day}/reschedule-terms`. The preview never checks the caregiver's own visits: that is answered at confirm. */
export interface VisitDayTerms {
  bookingId: string;
  day: { id: string; dayIndex: number; startsAt: string; endsAt: string; status: VisitDayStatus };
  canReschedule: boolean;
  reason: string | null;
  message: string | null;
  freeHours: number;
  reschedulesUsed: number;
  reschedulesAllowed: number;
  reschedulesLeft: number;
  /** The picker bounds: strictly after `earliestNewTime`, up to and including `latestNewTime` (explicit UTC instants), already narrowed to the booking's dates. */
  earliestNewTime: string;
  latestNewTime: string;
  caregiverAssigned: boolean;
  /** Always unchanged for a series. Null when the day cannot be moved. */
  price: ReschedulePrice | null;
  newTimeOk: boolean | null;
  newTimeReason: string | null;
  newTimeMessage: string | null;
}

/** `POST /booking/{id}/visit-days/{day}/reschedule` when it worked. */
export interface VisitDayRescheduleResult {
  bookingId: string;
  alreadyRescheduled: boolean;
  day: { id: string; dayIndex: number; startsAt: string; endsAt: string };
  previousStartsAt: string;
  reschedulesUsed: number;
  reschedulesLeft: number;
  price: ReschedulePrice;
}

/** "Visit 2 of 5" for the current day of a series. */
export function seriesProgressText(series: NonNullable<Booking["series"]>): string {
  return `Visit ${Math.min(series.dayIndex, series.daysTotal)} of ${series.daysTotal}`;
}

/** Plain label for a visit day's status chip. */
export function visitDayStatusLabel(status: VisitDayStatus): { label: string; tone: "primary" | "success" | "warning" | "error" | "neutral" } {
  switch (status) {
    case "completed":
      return { label: "Completed", tone: "success" };
    case "in_progress":
      return { label: "In progress", tone: "primary" };
    case "missed":
      return { label: "Missed", tone: "warning" };
    case "cancelled":
      return { label: "Cancelled", tone: "neutral" };
    default:
      return { label: "Scheduled", tone: "primary" };
  }
}
