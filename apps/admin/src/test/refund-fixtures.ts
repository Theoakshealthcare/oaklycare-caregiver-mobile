import type { Refund, RefundDetail } from "@/lib/refunds";

// Shapes copied from the backend's live captures (guide section 12.12: 307 list, 313 detail, 365 take-back preview,
// 373 failed, 352 needs attention, 392 needs review); ids, codes and names are placeholders.
export const REFUND_ID = "7903c1f2-5fbd-4628-aab9-b5ce9e83a600";
export const BOOKING_ID = "4ec47135-8b9b-46cc-83d5-92f12d18b440";

export function makeRefund(overrides: Partial<Refund> = {}): Refund {
  return {
    id: REFUND_ID,
    booking_id: BOOKING_ID,
    booking_code: "780212EB",
    status: "pending_approval",
    reason_code: "admin_cancelled",
    origin: "system",
    suggested_amount_naira: 12000.0,
    amount_naira: null,
    destination: null,
    take_back_from_caregiver: false,
    take_back_naira: 0.0,
    failure_reason: null,
    note: null,
    rejected_reason: null,
    requested_by: null,
    approved_by: null,
    review_flagged_at: null,
    review_reason: null,
    created_at: "2026-10-21T14:29:06.229633",
    approved_at: null,
    processed_at: null,
    max_approvable_naira: 50000.0,
    available_actions: ["approve", "reject"],
    ...overrides,
  };
}

export function makeDetail(overrides: Partial<RefundDetail> = {}): RefundDetail {
  return {
    ...makeRefund({ suggested_amount_naira: 55000.0 }),
    booking: {
      code: "780212EB",
      status: "cancelled",
      channel: "app",
      cancel_fee_tier: null,
      cancel_fee_naira: null,
      caregiver_assigned: false,
      caregiver_arrived: false,
      completed: false,
      total_naira: 55000.0,
      paystack_fee_naira: 825.0,
      refunded_naira: 0.0,
      refundable_naira: 55000.0,
    },
    suggestion_why: "Set by the admin who cancelled the booking.",
    attempts: [],
    take_back_reason: null,
    take_back_preview_naira: 0.0,
    take_back_debited_naira: null,
    take_back_owed_naira: null,
    needs_super_admin: true,
    limit_naira: 50000.0,
    ...overrides,
  };
}

export const ATTEMPT = {
  attempt: 1,
  status: "failed",
  failure_reason: "Paystack reported the refund as failed",
  paystack_refund_id: "1005",
  bank_code: null,
  account_last4: null,
  account_name: null,
  bank_details_submitted_at: null,
  created_at: "2026-10-21T14:29:17.801827",
};

/** Capture 373: a failed refund of a WhatsApp booker (no wallet to switch to). */
export const FAILED = makeDetail({
  status: "failed",
  amount_naira: 55000.0,
  destination: "original_method",
  failure_reason: "Paystack reported the refund as failed",
  attempts: [ATTEMPT],
  available_actions: ["retry", "close"],
  booking: { ...makeDetail().booking!, channel: "whatsapp", refunded_naira: 55000.0, refundable_naira: 0.0 },
});

/** Capture 365: a completed visit with the take-back preview. */
export const COMPLETED = makeDetail({
  suggested_amount_naira: 20000.0,
  max_approvable_naira: 50000.0,
  needs_super_admin: false,
  take_back_preview_naira: 14545.45,
  booking: { ...makeDetail().booking!, code: "A18FA979", status: "completed", caregiver_assigned: true, caregiver_arrived: true, completed: true },
});

/** Capture 352 / 358: waiting for the family's bank details; holder fields are null for roles without access. */
export const NEEDS_ATTENTION = makeDetail({
  status: "needs_attention",
  amount_naira: 20000.0,
  destination: "original_method",
  needs_super_admin: false,
  attempts: [{ ...ATTEMPT, status: "needs_attention", failure_reason: null, paystack_refund_id: "1001" }],
  available_actions: ["bank_details"],
});

/** Capture 392: Paystack processed 54,000.00 where Oakly asked for 55,000.00. */
export const NEEDS_REVIEW = makeDetail({
  status: "needs_review",
  amount_naira: 55000.0,
  destination: "original_method",
  failure_reason: "Paystack reported processed for 5400000 kobo, but this refund is 5500000 kobo.",
  review_flagged_at: "2026-10-21T14:29:21.705900",
  review_reason: "Paystack reported processed for 5400000 kobo, but this refund is 5500000 kobo.",
  available_actions: ["resolve"],
});

// Care package order refunds (backend #116), copied verbatim from the live captures in the backend repo
// (docs/fe-captures/patient-care-package-cancel/, cancel guide section 3.2). `booking_id`/`booking_code`/`booking` are
// null and `order_id`/`order_code`/`order` are set. Ids and codes are throwaway values from a local capture run.

/** Capture 016: the package refund as a row of `GET /admin/refunds`. */
export const PACKAGE_REFUND: Refund = {
  "id": "d3cfb56e-99a5-47b7-90b6-0859d554a1c9",
  "booking_id": null,
  "order_id": "118f435d-7611-48e6-95f6-297abf156906",
  "order_code": "PKG-NENTBD7G",
  "booking_code": null,
  "status": "pending_approval",
  "reason_code": "cancelled_by_booker",
  "origin": "system",
  "suggested_amount_naira": 215000.0,
  "amount_naira": null,
  "destination": null,
  "take_back_from_caregiver": false,
  "take_back_naira": 0.0,
  "failure_reason": null,
  "note": "Package PKG-NENTBD7G cancelled; 2 of 3 months used. Unused 1 x 22000000 = 22000000 kobo, discount clawed back 500000, suggested 21500000 kobo (capped by what is left to refund).",
  "rejected_reason": null,
  "requested_by": null,
  "approved_by": null,
  "review_flagged_at": null,
  "review_reason": null,
  "created_at": "2026-12-01T23:12:30.809289",
  "approved_at": null,
  "processed_at": null,
  "max_approvable_naira": 655000.0,
  "available_actions": [
    "approve",
    "reject"
  ]
};

/** Capture 017: `GET /admin/refunds/{id}` of that refund. */
export const PACKAGE_DETAIL: RefundDetail = {
  "id": "d3cfb56e-99a5-47b7-90b6-0859d554a1c9",
  "booking_id": null,
  "order_id": "118f435d-7611-48e6-95f6-297abf156906",
  "order_code": "PKG-NENTBD7G",
  "booking_code": null,
  "status": "pending_approval",
  "reason_code": "cancelled_by_booker",
  "origin": "system",
  "suggested_amount_naira": 215000.0,
  "amount_naira": null,
  "destination": null,
  "take_back_from_caregiver": false,
  "take_back_naira": 0.0,
  "failure_reason": null,
  "note": "Package PKG-NENTBD7G cancelled; 2 of 3 months used. Unused 1 x 22000000 = 22000000 kobo, discount clawed back 500000, suggested 21500000 kobo (capped by what is left to refund).",
  "rejected_reason": null,
  "requested_by": null,
  "approved_by": null,
  "review_flagged_at": null,
  "review_reason": null,
  "created_at": "2026-12-01T23:12:30.809289",
  "approved_at": null,
  "processed_at": null,
  "max_approvable_naira": 655000.0,
  "available_actions": [
    "approve",
    "reject"
  ],
  "booking": null,
  "order": {
    "code": "PKG-NENTBD7G",
    "plan": "Carers Gold",
    "status": "cancelled",
    "term_months": 3,
    "months_used": 2,
    "cancel_effective_on": "2026-12-06",
    "cancelled_by": "patient",
    "cancel_reason": "Moving abroad",
    "total_naira": 655000.0,
    "paystack_fee_naira": 250.0,
    "refunded_naira": 0.0,
    "refundable_naira": 655000.0,
    "staffed_months": [
      1,
      2
    ]
  },
  "suggestion_why": "The unused months of the cancelled package at the monthly price, less the upfront term discount that no longer applies; months that had started are not refunded. The note has the working.",
  "attempts": [],
  "take_back_reason": null,
  "take_back_preview_naira": null,
  "take_back_debited_naira": null,
  "take_back_owed_naira": null,
  "needs_super_admin": false,
  "limit_naira": 50000.0
};

/** Capture 018: `POST /admin/refunds/{id}/approve` answered 200 with the approved refund. */
export const PACKAGE_APPROVED: RefundDetail = {
  "id": "d3cfb56e-99a5-47b7-90b6-0859d554a1c9",
  "booking_id": null,
  "order_id": "118f435d-7611-48e6-95f6-297abf156906",
  "order_code": "PKG-NENTBD7G",
  "booking_code": null,
  "status": "approved",
  "reason_code": "cancelled_by_booker",
  "origin": "system",
  "suggested_amount_naira": 215000.0,
  "amount_naira": 215000.0,
  "destination": "original_method",
  "take_back_from_caregiver": false,
  "take_back_naira": 0.0,
  "failure_reason": null,
  "note": "Package PKG-NENTBD7G cancelled; 2 of 3 months used. Unused 1 x 22000000 = 22000000 kobo, discount clawed back 500000, suggested 21500000 kobo (capped by what is left to refund).",
  "rejected_reason": null,
  "requested_by": null,
  "approved_by": "f69292aa-310e-46ae-8e62-95e7e27df427",
  "review_flagged_at": null,
  "review_reason": null,
  "created_at": "2026-12-01T23:12:30.809289",
  "approved_at": "2026-12-01T23:12:30.881139",
  "processed_at": null,
  "max_approvable_naira": 655000.0,
  "available_actions": [],
  "booking": null,
  "order": {
    "code": "PKG-NENTBD7G",
    "plan": "Carers Gold",
    "status": "cancelled",
    "term_months": 3,
    "months_used": 2,
    "cancel_effective_on": "2026-12-06",
    "cancelled_by": "patient",
    "cancel_reason": "Moving abroad",
    "total_naira": 655000.0,
    "paystack_fee_naira": 250.0,
    "refunded_naira": 215000.0,
    "refundable_naira": 440000.0,
    "staffed_months": [
      1,
      2
    ]
  },
  "suggestion_why": "The unused months of the cancelled package at the monthly price, less the upfront term discount that no longer applies; months that had started are not refunded. The note has the working.",
  "attempts": [],
  "take_back_reason": null,
  "take_back_preview_naira": null,
  "take_back_debited_naira": null,
  "take_back_owed_naira": null,
  "needs_super_admin": false,
  "limit_naira": 50000.0
};

/** Capture 028: the 403 when the admin who raised a package refund approves it. */
export const PACKAGE_APPROVE_OWN_REQUEST = {
  "detail": "You raised this refund, so someone else must approve it."
};

