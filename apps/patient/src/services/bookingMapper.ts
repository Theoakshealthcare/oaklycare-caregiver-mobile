import type { Schemas } from "@oakly/api-client";

import { conditionText, helpNeeded, type BookableService, type Booking, type BookingDraft, type BookingQuote, type CancelResult, type CancelTerms, type Refund, type ReschedulePrice, type RescheduleResult, type RescheduleTerms } from "@/src/domain/booking";
import { utcIso } from "@/src/domain/dates";
import { firstNameOf } from "@/src/domain/names";
import type { PaymentChannel } from "@/src/domain/paymentMethods";
import { toLocalDate } from "@/src/domain/slots";

type BookingResponse = Schemas["BookingResponse"];

const SERVICE_LABELS: Record<string, string> = {
  nurse: "Nurse visit",
  doctor: "Doctor visit",
  physiotherapist: "Physiotherapy visit",
  caregiver: "Caregiver visit",
  nutritionist: "Nutrition consult",
};

const refundOf = (refund: BookingResponse["refund"]): Refund | null =>
  refund ? { status: refund.status, amount: refund.amount ?? null } : null;

export function toBooking(b: BookingResponse): Booking {
  const place = [b.patient_address, b.patient_city, b.patient_state].filter((part): part is string => Boolean(part));
  return {
    id: b.id,
    reference: b.booking_code,
    service: SERVICE_LABELS[b.service_type] ?? b.service_type,
    bookingFor: b.booking_for,
    scheduledAt: b.scheduled_date.endsWith("Z") || /[+-]\d\d:\d\d$/.test(b.scheduled_date) ? b.scheduled_date : `${b.scheduled_date}Z`,
    // Older answers carry only hours; the API now sends minutes (a visit can be 90).
    durationMinutes: b.duration_minutes ?? Math.round(b.duration_hours * 60),
    address: place.join(", "),
    amount: b.total_amount,
    paymentStatus: b.payment_status,
    status: b.status,
    dispatchState: b.dispatch_state === "dispatching" || b.dispatch_state === "matched" || b.dispatch_state === "unmatched" ? b.dispatch_state : null,
    caregiver: b.caregiver_details?.full_name
      ? {
          firstName: firstNameOf(b.caregiver_details.full_name),
          photoUrl: b.caregiver_details.profile_image_url?.startsWith("https://") ? b.caregiver_details.profile_image_url : null,
          role: b.caregiver_details.specialization?.trim() || null,
        }
      : null,
    visitCode: b.visit_code ?? null,
    cancelFee: b.cancel_fee ?? null,
    cancelFeeTier: b.cancel_fee_tier ?? null,
    refund: refundOf(b.refund),
    chatOpen: b.chat_open ?? null,
    chatClosesAt: b.chat_closes_at ? utcIso(b.chat_closes_at) : null,
    reschedule:
      typeof b.reschedule_count === "number" && typeof b.reschedules_left === "number" && typeof b.can_reschedule === "boolean"
        ? { count: b.reschedule_count, left: b.reschedules_left, canReschedule: b.can_reschedule }
        : null,
  };
}

export function toBookableServices(body: Schemas["BookableServicesOut"]): BookableService[] {
  return body.services.map((s) => ({
    serviceType: s.service_type,
    displayName: s.display_name,
    minMinutes: s.min_minutes,
    stepMinutes: s.step_minutes,
    maxMinutes: s.max_minutes,
    liveInMinutes: s.live_in_minutes ?? null,
  }));
}

export function toQuote(p: Schemas["BookingPreviewResponse"]): BookingQuote {
  return {
    serviceFee: p.service_fee,
    platformFee: p.platform_fee,
    total: p.total_amount,
    surgeActive: p.surge_pricing_active,
    surgeMultiplier: p.surge_multiplier ?? null,
    discountActive: p.discount_active,
    discountPercent: p.discount_percent ?? null,
    peakHoursWarning: p.peak_hours_warning ?? null,
  };
}

/**
 * Language, gender preference and the contact details have no backend field, so they ride along inside the special
 * instructions text (the person's own notes first).
 */
export function specialInstructions(
  draft: Pick<BookingDraft, "instructions" | "genderPreference" | "languagePreference"> & Partial<Pick<BookingDraft, "phone" | "email">>,
): string | null {
  const lines = [draft.instructions.trim()];
  if (draft.genderPreference && draft.genderPreference !== "any") lines.push(`Preferred caregiver gender: ${draft.genderPreference}`);
  if (draft.languagePreference && draft.languagePreference !== "any") lines.push(`Preferred language: ${draft.languagePreference}`);
  if (draft.phone?.trim()) lines.push(`Contact phone: ${draft.phone.trim()}`);
  if (draft.email?.trim()) lines.push(`Contact email: ${draft.email.trim()}`);
  const text = lines.filter(Boolean).join("\n");
  return text || null;
}

/**
 * The body of `POST /booking/create`. `channel` is the method the person picked on "Payment Details": it goes out as the
 * one-item `channels` list. With no pick the field is left out (Paystack then shows its own channels), never sent empty.
 */
export function toCreateBody(draft: BookingDraft, channel?: PaymentChannel): Schemas["BookingCreate"] {
  if (draft.latitude === null || draft.longitude === null) throw new Error("The booking has no location.");
  if (draft.durationMinutes === null) throw new Error("The booking has no length.");
  return {
    service_type: draft.serviceType as Schemas["BookingCreate"]["service_type"],
    assistance_type: helpNeeded(draft),
    condition: conditionText(draft),
    duration_minutes: draft.durationMinutes,
    scheduled_date: toLocalDate(draft.date, draft.time).toISOString(),
    patient_address: draft.address.trim(),
    patient_latitude: draft.latitude,
    patient_longitude: draft.longitude,
    patient_city: draft.city.trim(),
    patient_state: draft.state.trim(),
    special_instructions: specialInstructions(draft),
    booking_for: draft.forWhom.trim(),
    ...(channel ? { channels: [channel] } : {}),
  };
}

export function toCancelTerms(t: Schemas["CancelTermsResponse"]): CancelTerms {
  return {
    bookingId: t.booking_id,
    canCancel: t.can_cancel,
    reason: t.reason ?? null,
    message: t.message ?? null,
    feeTier: t.fee_tier,
    feePercent: t.fee_percent,
    feeAmount: t.fee_amount,
    feeAmountKobo: t.fee_amount_kobo,
    paidAmount: t.paid_amount,
    refundableAmount: t.refundable_amount,
    refundWillBeQueued: t.refund_will_be_queued,
    caregiverAssigned: t.caregiver_assigned,
    policy: t.policy
      ? {
          freeHours: t.policy.free_hours,
          lateHours: t.policy.late_hours,
          feePercent: t.policy.fee_percent,
          lateFeePercent: t.policy.late_fee_percent,
        }
      : null,
  };
}

export function toCancelResult(r: Schemas["CancelBookingResponse"]): CancelResult {
  return {
    bookingId: r.booking_id,
    alreadyCancelled: r.already_cancelled,
    feeTier: r.fee_tier,
    feeAmount: r.fee_amount,
    paidAmount: r.paid_amount,
    refundableAmount: r.refundable_amount,
    refundQueued: r.refund_queued,
    refund: refundOf(r.refund),
  };
}

export function toReschedulePrice(p: Schemas["_Price"]): ReschedulePrice {
  return {
    paidAmount: p.paid_amount,
    paidAmountKobo: p.paid_amount_kobo,
    newAmount: p.new_amount,
    newAmountKobo: p.new_amount_kobo,
    handling: p.handling === "credit_due" ? "credit_due" : "none",
    creditAmount: p.credit_amount,
    creditKobo: p.credit_kobo,
  };
}

export function toRescheduleTerms(t: Schemas["RescheduleTermsResponse"]): RescheduleTerms {
  return {
    bookingId: t.booking_id,
    canReschedule: t.can_reschedule,
    reason: t.reason ?? null,
    message: t.message ?? null,
    currentScheduledAt: utcIso(t.current_scheduled_date),
    freeHours: t.free_hours,
    reschedulesUsed: t.reschedules_used,
    reschedulesAllowed: t.reschedules_allowed,
    reschedulesLeft: t.reschedules_left,
    earliestNewTime: utcIso(t.earliest_new_time),
    latestNewTime: utcIso(t.latest_new_time),
    caregiverAssigned: t.caregiver_assigned,
    price: t.price ? toReschedulePrice(t.price) : null,
    newTimeOk: t.new_time_ok ?? null,
    newTimeReason: t.new_time_reason ?? null,
    newTimeMessage: t.new_time_message ?? null,
  };
}

export function toRescheduleResult(r: Schemas["RescheduleResponse"]): RescheduleResult {
  return {
    bookingId: r.booking_id,
    alreadyRescheduled: r.already_rescheduled,
    previousScheduledAt: utcIso(r.previous_scheduled_date),
    scheduledAt: utcIso(r.scheduled_date),
    reschedulesUsed: r.reschedules_used,
    reschedulesLeft: r.reschedules_left,
    caregiverReleased: r.caregiver_released,
    dispatchState: r.dispatch_state === "dispatching" || r.dispatch_state === "matched" || r.dispatch_state === "unmatched" ? r.dispatch_state : null,
    price: toReschedulePrice(r.price),
  };
}
