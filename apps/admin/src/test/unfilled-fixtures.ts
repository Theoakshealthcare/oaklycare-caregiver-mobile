/**
 * Bodies captured live against the backend by `scripts/capture_care_package_unfilled.py`
 * (backend `docs/fe-captures/care-package-unfilled-slot/`, file named on each). Placeholder people; the passing of time was simulated
 * in that run (see the backend FE guide). `UNFILLED_EVERY_PLACE` is the patient read (014): the admin read returns the same body (guide 3.2).
 */

/** 005-admin-queue-overdue (GET /api/v1/admin/packages/staffing-queue?overdue=true, 200). */
export const QUEUE_OVERDUE = {
  "items": [
    {
      "slot_id": "90ff76eb-6602-47b7-bdbb-dca02c752a27",
      "status": "open",
      "month_index": 1,
      "months_total": 3,
      "provider_kind": "carer",
      "ordinal": 2,
      "required_skill": "caregiver",
      "provider_pay_kobo": 6800000,
      "order_id": "a7b3b849-af7b-46da-a6ae-5aa58f083695",
      "order_code": "PKG-DUBPS9OB",
      "patient": {
        "id": "f7ad879a-7246-4a91-a67d-d47be2632002",
        "full_name": "Placeholder Patient",
        "phone": "+2340000345001",
        "masked": false
      },
      "city": "Lagos",
      "state": "Lagos",
      "booking_id": "2fcf5f27-f134-4973-b74b-7a67e1ebced0",
      "booking_code": "WR2ATANM",
      "dispatch_state": "dispatching",
      "first_visit_at": "2026-11-12T08:00:00",
      "waiting_minutes": 0,
      "label": "PKG-DUBPS9OB: Carer 2, month 1 of 3",
      "unstaffed_days": 20,
      "overdue": true,
      "refund_option_open": true
    }
  ],
  "total": 1,
  "limit": 25,
  "offset": 0
} as const;

/** 006-admin-order-detail (GET /api/v1/admin/packages/orders/a7b3b849-af7b-46da-a6ae-5aa58f083695, 200). */
export const ORDER_EXTENDED = {
  "id": "a7b3b849-af7b-46da-a6ae-5aa58f083695",
  "order_code": "PKG-DUBPS9OB",
  "patient_id": "f7ad879a-7246-4a91-a67d-d47be2632002",
  "patient_name": "Placeholder Patient",
  "patient_masked": false,
  "family": "carer",
  "tier": "basic",
  "term_months": 3,
  "total_kobo": 50500000,
  "status": "active",
  "payment_status": "paid",
  "paid_at": "2026-12-02T10:20:10.828110",
  "refund_required": false,
  "created_at": "2026-12-02T10:20:10.798841",
  "ends_on": "2027-03-01",
  "renews_order_id": null,
  "staffed_months": [
    1
  ],
  "refund_needs_finance_review": true,
  "staffing": "partial",
  "slots": [
    {
      "id": "90ff76eb-6602-47b7-bdbb-dca02c752a27",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 2,
      "status": "open",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 22,
      "filled_at": null,
      "first_filled_at": null,
      "unstaffed_days": 20,
      "unstaffed_alerted_at": "2026-12-02T10:20:11.062652",
      "makeup_days": 0,
      "makeup_pay_kobo": 0,
      "position_cancelled_at": null,
      "booking_id": "2fcf5f27-f134-4973-b74b-7a67e1ebced0",
      "booking_code": "WR2ATANM",
      "dispatch_state": "dispatching",
      "caregiver_id": null,
      "caregiver_name": null
    },
    {
      "id": "4ed02ad5-eda6-44a1-ae72-47d5efecb6a1",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 1,
      "status": "filled",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 22,
      "filled_at": "2026-11-11T10:20:11.030644",
      "first_filled_at": "2026-11-11T10:20:11.030644",
      "unstaffed_days": 0,
      "unstaffed_alerted_at": null,
      "makeup_days": 0,
      "makeup_pay_kobo": 0,
      "position_cancelled_at": null,
      "booking_id": "492175e2-f1d0-43dc-bc2d-96d7f83277ed",
      "booking_code": "W6B5KSJG",
      "dispatch_state": "matched",
      "caregiver_id": "3280a3c2-78bb-4dcd-bac2-b6d281251538",
      "caregiver_name": "Placeholder Carer One"
    }
  ],
  "plan": {
    "display_name": "Carers Basic",
    "provider_slots": [
      {
        "kind": "carer",
        "count": 2
      }
    ],
    "monthly_visits": []
  },
  "starts_on": "2026-11-12",
  "price": {
    "monthly_package_kobo": 17000000,
    "monthly_addons_kobo": 0,
    "subtotal_kobo": 51000000,
    "discount_kobo": 500000,
    "total_kobo": 50500000
  },
  "addons": [],
  "task_codes": [
    "laundry"
  ],
  "specialist_choices": [],
  "address_visible": true,
  "patient_address": "12 Placeholder Street, Ikeja",
  "patient_city": "Lagos",
  "patient_state": "Lagos",
  "booking_for": "Myself",
  "paystack_reference": "PKG_DUBPS9OB_f7ad879a",
  "payment_expires_at": "2026-12-03T10:20:10.765980",
  "paid_kobo": 50500000,
  "paystack_fee_kobo": 25000,
  "payment_failure_reason": null,
  "refund_required_reason": null,
  "pay_terms": {
    "monthly": {
      "units": [
        {
          "kind": "carer",
          "unit": "slot",
          "weight": "1.000",
          "ordinal": 1,
          "provider_pay_kobo": 6800000
        },
        {
          "kind": "carer",
          "unit": "slot",
          "weight": "1.000",
          "ordinal": 2,
          "provider_pay_kobo": 6800000
        }
      ],
      "pool_kobo": 13600000,
      "package_kobo": 17000000,
      "platform_kobo": 3400000
    },
    "weights": {
      "carer": "1.000",
      "nurse": "1.000",
      "doctor": "1.000",
      "nutritionist": "1.000",
      "physiotherapist": "1.000"
    },
    "cut_percent": 20,
    "addon_visits": []
  },
  "idempotency_key": "b70cbbd71e3c4a9d8403d924b3a3c779",
  "cancellation": null,
  "refund_kobo": 0,
  "cancelled_by_admin_id": null,
  "extension_days": 20
} as const;

/** 007-admin-unfilled-slots (GET /api/v1/admin/packages/orders/a7b3b849-af7b-46da-a6ae-5aa58f083695/unfilled-slots, 200). */
export const UNFILLED_ONE_OPEN = {
  "order_id": "a7b3b849-af7b-46da-a6ae-5aa58f083695",
  "ends_on": "2027-03-01",
  "sold_ends_on": "2027-02-09",
  "extension_days": 20,
  "grace_days": 3,
  "refund_after_days": 14,
  "positions": [
    {
      "slot_id": "4ed02ad5-eda6-44a1-ae72-47d5efecb6a1",
      "provider_kind": "carer",
      "ordinal": 1,
      "status": "filled",
      "never_filled": false,
      "first_visit_on": "2026-11-12",
      "unstaffed_days": 0,
      "alerted_at": null,
      "cancel_opens_on": "2026-11-26",
      "position_cancelled_at": null,
      "can_cancel": false,
      "blocked_code": "slot_filled",
      "refund_kobo": null
    },
    {
      "slot_id": "90ff76eb-6602-47b7-bdbb-dca02c752a27",
      "provider_kind": "carer",
      "ordinal": 2,
      "status": "open",
      "never_filled": true,
      "first_visit_on": "2026-11-12",
      "unstaffed_days": 20,
      "alerted_at": "2026-12-02T10:20:11.062652",
      "cancel_opens_on": "2026-11-26",
      "position_cancelled_at": null,
      "can_cancel": true,
      "blocked_code": null,
      "refund_kobo": 25500000
    }
  ],
  "whole_order": {
    "can_cancel": false,
    "blocked_code": "slot_filled",
    "months_used": null,
    "effective_on": null,
    "monthly_list_kobo": null,
    "already_refunded_kobo": null,
    "refund_kobo": null
  }
} as const;

/** 014-patient-unfilled-every-place (GET /api/v1/packages/orders/ec0ed8fa-6488-4aae-81f3-ae13a8c1dc60/unfilled-slots, 200). */
export const UNFILLED_EVERY_PLACE = {
  "order_id": "ec0ed8fa-6488-4aae-81f3-ae13a8c1dc60",
  "ends_on": "2027-01-01",
  "sold_ends_on": "2026-12-12",
  "extension_days": 20,
  "grace_days": 3,
  "refund_after_days": 14,
  "positions": [
    {
      "slot_id": "307b9031-afec-46cc-b25c-ffb1e5f8e672",
      "provider_kind": "carer",
      "ordinal": 1,
      "status": "open",
      "never_filled": true,
      "first_visit_on": "2026-11-12",
      "unstaffed_days": 20,
      "alerted_at": "2026-12-02T10:20:11.491311",
      "cancel_opens_on": "2026-11-26",
      "position_cancelled_at": null,
      "can_cancel": true,
      "blocked_code": null,
      "refund_kobo": 8500000
    },
    {
      "slot_id": "bc2a3cc7-ee71-4cd4-a915-9b1f29df23a6",
      "provider_kind": "carer",
      "ordinal": 2,
      "status": "open",
      "never_filled": true,
      "first_visit_on": "2026-11-12",
      "unstaffed_days": 20,
      "alerted_at": "2026-12-02T10:20:11.491311",
      "cancel_opens_on": "2026-11-26",
      "position_cancelled_at": null,
      "can_cancel": true,
      "blocked_code": null,
      "refund_kobo": 8500000
    }
  ],
  "whole_order": {
    "can_cancel": true,
    "blocked_code": null,
    "months_used": 1,
    "effective_on": "2026-12-02",
    "monthly_list_kobo": 0,
    "already_refunded_kobo": 0,
    "refund_kobo": 17000000
  }
} as const;

/** 021-admin-order-detail-makeup (GET /api/v1/admin/packages/orders/98a0fcd3-878b-4308-82d6-701b498362cd, 200). */
export const ORDER_MAKEUP = {
  "id": "98a0fcd3-878b-4308-82d6-701b498362cd",
  "order_code": "PKG-ZO7XIVR1",
  "patient_id": "f7ad879a-7246-4a91-a67d-d47be2632002",
  "patient_name": "Placeholder Patient",
  "patient_masked": false,
  "family": "carer",
  "tier": "basic",
  "term_months": 1,
  "total_kobo": 17000000,
  "status": "active",
  "payment_status": "paid",
  "paid_at": "2026-12-02T10:20:11.725351",
  "refund_required": false,
  "created_at": "2026-12-02T10:20:11.681541",
  "ends_on": "2027-01-01",
  "renews_order_id": null,
  "staffed_months": [],
  "refund_needs_finance_review": false,
  "staffing": "unstaffed",
  "slots": [
    {
      "id": "9e2ec7c9-329c-4ddb-a96e-4cd3156a205f",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 1,
      "status": "open",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 26,
      "filled_at": null,
      "first_filled_at": null,
      "unstaffed_days": 6,
      "unstaffed_alerted_at": "2026-12-02T10:20:11.777312",
      "makeup_days": 6,
      "makeup_pay_kobo": 0,
      "position_cancelled_at": null,
      "booking_id": "5c89e727-c4ac-4ef6-b88a-4c8eb4efa07d",
      "booking_code": "OJYFSPL7",
      "dispatch_state": "dispatching",
      "caregiver_id": null,
      "caregiver_name": null
    },
    {
      "id": "d4a448ef-cd4e-43de-851f-207fbca81171",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 2,
      "status": "open",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 26,
      "filled_at": null,
      "first_filled_at": null,
      "unstaffed_days": 6,
      "unstaffed_alerted_at": "2026-12-02T10:20:11.777312",
      "makeup_days": 6,
      "makeup_pay_kobo": 0,
      "position_cancelled_at": null,
      "booking_id": "6299df48-ff0c-4920-90f7-43e665a537ce",
      "booking_code": "7PDBRUJU",
      "dispatch_state": "dispatching",
      "caregiver_id": null,
      "caregiver_name": null
    }
  ],
  "plan": {
    "display_name": "Carers Basic",
    "provider_slots": [
      {
        "kind": "carer",
        "count": 2
      }
    ],
    "monthly_visits": []
  },
  "starts_on": "2026-11-26",
  "price": {
    "monthly_package_kobo": 17000000,
    "monthly_addons_kobo": 0,
    "subtotal_kobo": 17000000,
    "discount_kobo": 0,
    "total_kobo": 17000000
  },
  "addons": [],
  "task_codes": [
    "laundry"
  ],
  "specialist_choices": [],
  "address_visible": true,
  "patient_address": "12 Placeholder Street, Ikeja",
  "patient_city": "Lagos",
  "patient_state": "Lagos",
  "booking_for": "Myself",
  "paystack_reference": "PKG_ZO7XIVR1_f7ad879a",
  "payment_expires_at": "2026-12-03T10:20:11.674665",
  "paid_kobo": 17000000,
  "paystack_fee_kobo": 25000,
  "payment_failure_reason": null,
  "refund_required_reason": null,
  "pay_terms": {
    "monthly": {
      "units": [
        {
          "kind": "carer",
          "unit": "slot",
          "weight": "1.000",
          "ordinal": 1,
          "provider_pay_kobo": 6800000
        },
        {
          "kind": "carer",
          "unit": "slot",
          "weight": "1.000",
          "ordinal": 2,
          "provider_pay_kobo": 6800000
        }
      ],
      "pool_kobo": 13600000,
      "package_kobo": 17000000,
      "platform_kobo": 3400000
    },
    "weights": {
      "carer": "1.000",
      "nurse": "1.000",
      "doctor": "1.000",
      "nutritionist": "1.000",
      "physiotherapist": "1.000"
    },
    "cut_percent": 20,
    "addon_visits": []
  },
  "idempotency_key": "bfb3cbe1665043a19dcd92f61539dcbb",
  "cancellation": null,
  "refund_kobo": 0,
  "cancelled_by_admin_id": null,
  "extension_days": 6
} as const;

/** 023-admin-cancel-place-without-permission (POST /api/v1/admin/packages/orders/50676c8c-f1da-4c35-bed9-b018a6e7d1b9/slots/7d31e2a6-9fdc-4587-b6a2-6ac5621e7c13/cancel, 403). */
export const CANCEL_PLACE_FORBIDDEN = {
  "detail": "Access denied. Missing permission: bookings.cancel"
} as const;

/** 025-admin-cancel-place (POST /api/v1/admin/packages/orders/50676c8c-f1da-4c35-bed9-b018a6e7d1b9/slots/7d31e2a6-9fdc-4587-b6a2-6ac5621e7c13/cancel, 200). */
export const CANCEL_PLACE = {
  "outcome": "cancelled",
  "refund_id": "c19ea27f-e0c5-43ac-ae87-2a34ad29ae53",
  "suggested_refund_kobo": 25500000,
  "unfilled": {
    "order_id": "50676c8c-f1da-4c35-bed9-b018a6e7d1b9",
    "ends_on": "2027-03-01",
    "extension_days": 20,
    "sold_ends_on": "2027-02-09",
    "grace_days": 3,
    "refund_after_days": 14,
    "positions": [
      {
        "slot_id": "7d31e2a6-9fdc-4587-b6a2-6ac5621e7c13",
        "provider_kind": "carer",
        "ordinal": 1,
        "status": "void",
        "never_filled": true,
        "first_visit_on": "2026-11-12",
        "unstaffed_days": 20,
        "alerted_at": "2026-12-02T10:20:11.930482",
        "cancel_opens_on": "2026-11-26",
        "position_cancelled_at": "2026-12-02T10:20:12.016577",
        "can_cancel": false,
        "blocked_code": "already_cancelled",
        "refund_kobo": null
      },
      {
        "slot_id": "9f903294-7c54-4184-b789-153daff3e9f2",
        "provider_kind": "carer",
        "ordinal": 2,
        "status": "open",
        "never_filled": true,
        "first_visit_on": "2026-11-12",
        "unstaffed_days": 20,
        "alerted_at": "2026-12-02T10:20:11.930482",
        "cancel_opens_on": "2026-11-26",
        "position_cancelled_at": null,
        "can_cancel": false,
        "blocked_code": "last_position",
        "refund_kobo": null
      }
    ],
    "whole_order": {
      "can_cancel": false,
      "blocked_code": "refund_in_progress"
    }
  }
} as const;
