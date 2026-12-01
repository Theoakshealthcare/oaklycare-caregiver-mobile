import { ApiError, messageForError } from "./errors";

/**
 * One plain sentence for each stable `detail.code` the booking routes answer with (see the patient bookings FE
 * guide, section 6). Anything else falls back to the generic wording, so the network message and the server message
 * stay what they are everywhere else.
 */
const CODE_MESSAGES: Record<string, string> = {
  terms_changed: "The cancellation fee has changed since you last looked. Please check the new amount.",
  booking_in_progress: "The visit has already started, so it can't be cancelled in the app. Please contact support.",
  booking_completed: "This visit is already completed, so it can't be cancelled.",
  booking_already_cancelled: "This booking has already been cancelled.",
  booking_closed: "This booking is closed, so it can't be cancelled.",
  payment_under_review:
    "We are checking your payment with our payment provider, so we can't cancel yet. Please contact support and we will sort it out.",
  payment_check_unavailable: "We couldn't check your payment with our payment provider, so nothing was cancelled. Please try again in a moment.",
  not_your_booking: "Only the person who made this booking can cancel it.",
  booking_not_found: "We couldn't find that booking.",
  // 503 on preview / create in an environment with no pricing yet (guide section 10.1).
  booking_settings_not_configured: "Booking isn't available right now. Please try again later.",
};

/**
 * "Pay now" after a restart (`POST /booking/{id}/payment-link`, guide section 10.3). Same codes as above can mean something
 * else here (a cancel and a payment link are different questions), so this map comes first.
 */
const PAYMENT_LINK_MESSAGES: Record<string, string> = {
  not_your_booking: "Only the person who made this booking can pay for it.",
  booking_not_found: "We couldn't find that booking.",
  booking_already_cancelled: "This booking has been cancelled, so it can no longer be paid. You can book again.",
  booking_not_payable: "This booking can't be paid for any more. We've refreshed it so you can see where it stands.",
  payment_window_expired: "The time to pay for this booking has run out. Please make a new booking.",
  payment_under_review:
    "We are checking your payment with our payment provider. Please contact support and we will sort it out.",
  // Still running after the app waited a little: not a failure, just not ready.
  payment_link_in_progress: "Your payment link is still being prepared. Please try again in a moment.",
  payment_check_unavailable:
    "We couldn't check your payment with our payment provider, so no payment link was prepared. Nothing was charged. Please try again in a moment.",
  payment_link_unavailable:
    "We couldn't prepare your payment link right now. Your booking is still waiting for payment and nothing was charged. Please try again in a moment, and contact support if it keeps happening.",
  booking_settings_not_configured: "Booking isn't available right now. Please try again later.",
};

export function paymentLinkErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code && PAYMENT_LINK_MESSAGES[error.code]) return PAYMENT_LINK_MESSAGES[error.code];
  return messageForError(error);
}

/**
 * What "Pay now" does with a refused payment link:
 * - `paid`: not an error. The booking was already paid (maybe a moment ago): confirm it.
 * - `wait`: another request for the same booking is still running: wait a second and ask again, no error shown.
 * - `closed`: the booking can no longer be paid (cancelled, expired, not payable, someone else's, gone): say why, no Pay now.
 * - `retry`: nothing changed; offer "Pay now" again.
 */
export type PaymentLinkOutcome = "paid" | "wait" | "closed" | "retry";

export function paymentLinkOutcome(error: unknown): PaymentLinkOutcome {
  if (!(error instanceof ApiError)) return "retry";
  switch (error.code) {
    case "booking_already_paid":
      return "paid";
    case "payment_link_in_progress":
      return "wait";
    case "booking_already_cancelled":
    case "booking_not_payable":
    case "payment_window_expired":
    case "payment_under_review":
    case "not_your_booking":
    case "booking_not_found":
    case "visit_day_not_found":
    case "visit_day_not_reschedulable":
    case "series_not_staffed":
    case "visit_under_way":
      return "closed";
    default:
      return "retry";
  }
}

export function bookingErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code && CODE_MESSAGES[error.code]) return CODE_MESSAGES[error.code];
  return messageForError(error);
}

/** Codes that hand the person over to support rather than "try again". */
export function pointsToSupport(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "booking_in_progress" || error.code === "payment_under_review");
}

/**
 * What "Make Payment" shows when creating the booking is refused. A `422` that names `channels` (a value the backend does not
 * allow) would otherwise show FastAPI's validation sentence; every other error reads as it does elsewhere, including a coded
 * `503 payment_link_unavailable`, whose own `message` is shown.
 */
export function paymentMethodErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 422) {
    const detail = (error.body as { detail?: unknown } | null)?.detail;
    const namesChannels = Array.isArray(detail) && detail.some((d) => Array.isArray((d as { loc?: unknown })?.loc) && (d as { loc: unknown[] }).loc.includes("channels"));
    if (namesChannels) return "That payment method can't be used right now. Please choose another one and try again.";
  }
  return bookingErrorMessage(error);
}

/**
 * Plain wording for the codes of `POST /booking/{id}/reschedule` (patient reschedule FE guide, section 5). The server's own
 * sentence is shown whenever it sent one, because it carries the live numbers (the 12 hours, the 2 reschedules, the 28 days are
 * admin settings and are never hard-coded here); these lines are only the fallback for a coded error that came without one, and
 * the override for the ones that are a bug of the app, not something the person can fix.
 */
const RESCHEDULE_FALLBACKS: Record<string, string> = {
  not_your_booking: "Only the person who made this booking can reschedule it.",
  booking_not_found: "We couldn't find that booking.",
  reschedule_window_closed: "It is too close to the visit to reschedule it in the app. Please contact support.",
  reschedule_limit_reached: "This booking has used all of its free reschedules. Please contact support to move it again.",
  booking_unpaid: "Pay for this booking first, or make a new booking.",
  booking_already_cancelled: "This booking has been cancelled, so it can't be rescheduled.",
  booking_not_reschedulable: "This booking can't be rescheduled any more.",
  price_increase_needs_support:
    "The price for this visit is now higher than what you paid, so we cannot move it in the app without charging you. Please contact support and we will arrange it with you.",
  price_changed: "The price changed since you last looked. Please check it again.",
  service_unavailable: "This service can't be booked for a new time right now. Please contact support.",
  same_time: "That is the time the visit already has. Please choose a different time.",
  new_time_too_soon: "Please choose a later time.",
  new_time_too_far: "Please choose an earlier time, or contact support to book further ahead.",
  booking_settings_not_configured: "Rescheduling isn't available right now. Please try again later.",
  // One visit day of a recurring booking
  new_time_outside_series: "Please choose a day inside the dates of this booking, or contact support to change the dates.",
  another_visit_that_day: "This booking already has a visit on that day. Please choose a day without a visit.",
  caregiver_unavailable: "Your caregiver cannot make that time. Please choose another time, or contact support.",
  series_not_staffed: "A caregiver has not been confirmed for this booking yet. You can move a visit once someone is on it.",
  visit_day_not_reschedulable: "This visit can't be rescheduled any more.",
  visit_under_way: "A visit of this booking is under way. Please try again when it has finished, or contact support.",
  visit_day_not_found: "We couldn't find that visit.",
};

/** Codes where the message is about the app, not the person: never show the server's sentence for these. */
const RESCHEDULE_CLIENT_BUGS = new Set(["request_id_reused", "request_id_too_long"]);

export function rescheduleErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return messageForError(error);
  if (error.code && RESCHEDULE_CLIENT_BUGS.has(error.code)) return "Something went wrong. Please try again.";
  const detail = (error.body as { detail?: { message?: unknown } } | null)?.detail;
  if (error.code && typeof detail?.message === "string" && detail.message) return detail.message;
  if (error.code && RESCHEDULE_FALLBACKS[error.code]) return RESCHEDULE_FALLBACKS[error.code];
  return messageForError(error);
}

/**
 * What the reschedule screen does with a refused confirm:
 * - `pick_again`: the time is the problem; keep the picker open with the message beside it.
 * - `price_changed`: not an error; show the new price (`detail.price`) and ask again.
 * - `support`: the app cannot do this; say why and offer Contact support.
 * - `closed`: the booking can no longer be rescheduled; say why, refresh it, no retry.
 * - `retry`: nothing changed (or the app was at fault); the person can confirm again.
 */
export type RescheduleOutcome = "pick_again" | "price_changed" | "support" | "closed" | "retry";

export function rescheduleOutcome(error: unknown): RescheduleOutcome {
  return error instanceof ApiError ? rescheduleCodeOutcome(error.code) : "retry";
}

/** The same decision for a `reason` code that came back inside a 200 `reschedule-terms` answer. */
export function rescheduleCodeOutcome(code: string | null): RescheduleOutcome {
  switch (code) {
    case "same_time":
    case "new_time_too_soon":
    case "new_time_too_far":
    case "new_time_outside_series":
    case "another_visit_that_day":
    case "caregiver_unavailable":
      return "pick_again";
    case "price_changed":
      return "price_changed";
    case "reschedule_window_closed":
    case "reschedule_limit_reached":
    case "price_increase_needs_support":
    case "service_unavailable":
      return "support";
    case "booking_unpaid":
    case "booking_already_cancelled":
    case "booking_not_reschedulable":
    case "not_your_booking":
    case "booking_not_found":
      return "closed";
    default:
      return "retry";
  }
}

/** True when the server definitely refused (a 4xx): a retry must then be a NEW attempt. After a network failure or a 5xx the same request id is reused, so a request that did land is not repeated. */
export function isDefiniteRefusal(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 400 && error.status < 500;
}
