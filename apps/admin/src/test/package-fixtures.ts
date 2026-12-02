/** Real response bodies captured from the running API (backend docs/fe-captures and the staffing capture run); trimmed, placeholder data only. */
export const CATALOGUE = {
  "plans": [
    {
      "version": "157637c205f97f65",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "416b5d50-ce52-4f76-9788-3c94dd158767",
      "family": "carer",
      "tier": "basic",
      "display_name": "Carers Basic",
      "description": null,
      "monthly_price_kobo": 17000000,
      "enabled": true,
      "sort_order": 1,
      "summary": "2 carers"
    },
    {
      "version": "b3e9b4ad49769a77",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "31c860cf-4162-4fc5-b6b8-9f8ab7b0a53c",
      "family": "carer",
      "tier": "gold",
      "display_name": "Carers Gold",
      "description": null,
      "monthly_price_kobo": 22000000,
      "enabled": true,
      "sort_order": 2,
      "summary": "2 carers + 1 nutritionist/dietitian or physiotherapist visit a month"
    },
    {
      "version": "6f2145745d1e244c",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "48007d57-89e5-48d6-9df7-93a3d91f2334",
      "family": "carer",
      "tier": "premium",
      "display_name": "Carers Premium",
      "description": null,
      "monthly_price_kobo": 27000000,
      "enabled": true,
      "sort_order": 3,
      "summary": "2 carers + 1 nutritionist/dietitian visit + 1 physiotherapist visit a month"
    },
    {
      "version": "39a7b809934911dd",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "bab7d209-9728-4af5-a386-7324f69239b7",
      "family": "nurse",
      "tier": "basic",
      "display_name": "Nurses Basic",
      "description": null,
      "monthly_price_kobo": 27000000,
      "enabled": true,
      "sort_order": 4,
      "summary": "2 nurses"
    },
    {
      "version": "8fac1b7d81fa6e7d",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "1a920a55-125f-4a0d-8300-930ecae3b396",
      "family": "nurse",
      "tier": "gold",
      "display_name": "Nurses Gold",
      "description": null,
      "monthly_price_kobo": 29000000,
      "enabled": true,
      "sort_order": 5,
      "summary": "2 nurses + 1 nutritionist/dietitian or physiotherapist visit a month"
    },
    {
      "version": "8a3a27853e89de7c",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "3cb8ecc4-2a27-4973-b39b-0f0f903cd39a",
      "family": "nurse",
      "tier": "premium",
      "display_name": "Nurses Premium",
      "description": null,
      "monthly_price_kobo": 37600000,
      "enabled": true,
      "sort_order": 6,
      "summary": "2 nurses + 1 nutritionist/dietitian visit + 1 physiotherapist visit a month"
    },
    {
      "version": "d76d8073e5cf78bc",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "a6bd9b48-ea8c-4f1c-9df7-4c60597fcdc1",
      "family": "combo",
      "tier": "basic",
      "display_name": "Combo Basic",
      "description": null,
      "monthly_price_kobo": 39500000,
      "enabled": true,
      "sort_order": 7,
      "summary": "2 nurses + 2 carers"
    },
    {
      "version": "9597ed8b7ca299e3",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "07d1855d-22d7-49eb-b080-d96683f4e3e2",
      "family": "combo",
      "tier": "gold",
      "display_name": "Combo Gold",
      "description": null,
      "monthly_price_kobo": 43000000,
      "enabled": true,
      "sort_order": 8,
      "summary": "2 nurses + 2 carers + 1 nutritionist/dietitian visit a month"
    },
    {
      "version": "27244e21f5d49cac",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "id": "b5fbd646-8b2b-44b6-a9f2-86da37b1c811",
      "family": "combo",
      "tier": "premium",
      "display_name": "Combo Premium",
      "description": null,
      "monthly_price_kobo": 48500000,
      "enabled": true,
      "sort_order": 9,
      "summary": "2 nurses + 2 carers + 2 nutritionist/dietitian visits + 2 physiotherapist visits a month"
    }
  ],
  "addons": [
    {
      "version": "c8f7f00bf2aea2e1",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "doctor_visit",
      "display_name": "Monthly doctor visit",
      "description": null,
      "visit_kind": "doctor",
      "monthly_price_kobo": 5000000,
      "families": [
        "carer",
        "nurse",
        "combo"
      ],
      "enabled": true,
      "sort_order": 1
    },
    {
      "version": "f69a0caf8121e79b",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "nurse_visit",
      "display_name": "Monthly nurse visit",
      "description": null,
      "visit_kind": "nurse",
      "monthly_price_kobo": 3000000,
      "families": [
        "carer"
      ],
      "enabled": true,
      "sort_order": 2
    }
  ],
  "discounts": {
    "version": "81542a617d85090a",
    "tiers": [
      {
        "min_months": 3,
        "discount_kobo": 500000
      },
      {
        "min_months": 6,
        "discount_kobo": 1000000
      },
      {
        "min_months": 9,
        "discount_kobo": 1500000
      }
    ],
    "updated_at": "2026-12-01T17:53:12.964166",
    "updated_by_name": null,
    "max_term_months": 12
  },
  "tasks": [
    {
      "version": "5c27e8f66da9c559",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "bathing_grooming",
      "category": "carer",
      "label": "Bathing and grooming assistance",
      "enabled": true,
      "sort_order": 1
    },
    {
      "version": "aa516653d0ddc443",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "toileting",
      "category": "carer",
      "label": "Toileting",
      "enabled": true,
      "sort_order": 2
    },
    {
      "version": "2108c1bc47a80158",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "incontinence_care",
      "category": "carer",
      "label": "Incontinence care",
      "enabled": true,
      "sort_order": 3
    },
    {
      "version": "57fb5c5fa8852153",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "injections_iv",
      "category": "nurse",
      "label": "Administer injections and IV fluids",
      "enabled": true,
      "sort_order": 1
    },
    {
      "version": "9f1e28f8fbfcece3",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "medication_management",
      "category": "nurse",
      "label": "Medication management",
      "enabled": true,
      "sort_order": 2
    }
  ],
  "conditions": [
    {
      "version": "38a6e30f0c7b4fe7",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "stroke",
      "label": "Stroke",
      "triggers_combo": true,
      "enabled": true,
      "sort_order": 3
    },
    {
      "version": "e16456f49f84003d",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "diabetes",
      "label": "Diabetes",
      "triggers_combo": false,
      "enabled": true,
      "sort_order": 1
    },
    {
      "version": "7926210e16228913",
      "updated_at": "2026-12-01T17:53:12.964166",
      "updated_by_name": null,
      "code": "hypertension",
      "label": "Hypertension",
      "triggers_combo": false,
      "enabled": true,
      "sort_order": 2
    }
  ],
  "pay": {
    "version": "86173b81044b1e72",
    "weights": [
      {
        "kind": "carer",
        "label": "Carer",
        "weight": "1.000"
      },
      {
        "kind": "nurse",
        "label": "Nurse",
        "weight": "1.000"
      },
      {
        "kind": "nutritionist",
        "label": "Nutritionist / Dietitian",
        "weight": "1.000"
      },
      {
        "kind": "physiotherapist",
        "label": "Physiotherapist",
        "weight": "1.000"
      },
      {
        "kind": "doctor",
        "label": "Doctor",
        "weight": "1.000"
      }
    ],
    "cut_percent": 20,
    "plan_shares": [
      {
        "plan_id": "416b5d50-ce52-4f76-9788-3c94dd158767",
        "display_name": "Carers Basic",
        "monthly_price_kobo": 17000000,
        "choice": null,
        "pool_kobo": 13600000,
        "platform_kobo": 3400000,
        "shares": [
          {
            "kind": "carer",
            "label": "Carer",
            "count": 2,
            "each_kobo": 6800000
          }
        ]
      },
      {
        "plan_id": "31c860cf-4162-4fc5-b6b8-9f8ab7b0a53c",
        "display_name": "Carers Gold",
        "monthly_price_kobo": 22000000,
        "choice": "Nutritionist / Dietitian",
        "pool_kobo": 17600000,
        "platform_kobo": 4400002,
        "shares": [
          {
            "kind": "carer",
            "label": "Carer",
            "count": 2,
            "each_kobo": 5866666
          },
          {
            "kind": "nutritionist",
            "label": "Nutritionist / Dietitian",
            "count": 1,
            "each_kobo": 5866666
          }
        ]
      },
      {
        "plan_id": "31c860cf-4162-4fc5-b6b8-9f8ab7b0a53c",
        "display_name": "Carers Gold",
        "monthly_price_kobo": 22000000,
        "choice": "Physiotherapist",
        "pool_kobo": 17600000,
        "platform_kobo": 4400002,
        "shares": [
          {
            "kind": "carer",
            "label": "Carer",
            "count": 2,
            "each_kobo": 5866666
          },
          {
            "kind": "physiotherapist",
            "label": "Physiotherapist",
            "count": 1,
            "each_kobo": 5866666
          }
        ]
      }
    ],
    "updated_at": "2026-12-01T17:53:13.198024",
    "updated_by_name": null
  },
  "max_term_months": 12
} as const;

export const ORDER_DETAIL = {
  "id": "3df2d7f9-d4e1-4406-b223-928e90ffc224",
  "order_code": "PKG-34T0M5GU",
  "patient_id": "fe3f0674-a126-49d5-aa97-6ed952973491",
  "patient_name": "Placeholder P.",
  "patient_masked": true,
  "family": "carer",
  "tier": "basic",
  "term_months": 1,
  "total_kobo": 17000000,
  "status": "active",
  "payment_status": "paid",
  "paid_at": "2026-12-01T18:08:57.944633",
  "refund_required": false,
  "created_at": "2026-12-01T18:08:57.934722",
  "staffed_months": [],
  "refund_needs_finance_review": false,
  "staffing": "unstaffed",
  "slots": [
    {
      "id": "a2e7e417-f96e-4301-bebd-3073284f209c",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 1,
      "status": "unfilled",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 22,
      "filled_at": null,
      "booking_id": "55596025-c606-4543-aaf3-d88cd080521b",
      "booking_code": "TAUSZ96S",
      "dispatch_state": "unmatched",
      "caregiver_id": null,
      "caregiver_name": null
    },
    {
      "id": "9a4c8da5-9adb-4bd2-873c-f3d1001107f4",
      "month_index": 1,
      "provider_kind": "carer",
      "ordinal": 2,
      "status": "unfilled",
      "provider_pay_kobo": 6800000,
      "visit_minutes": 240,
      "visit_days": 22,
      "filled_at": null,
      "booking_id": "15f09b4d-6b64-4042-a437-46596138db9d",
      "booking_code": "9U9H7JDX",
      "dispatch_state": "unmatched",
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
  "starts_on": "2026-12-02",
  "ends_on": "2027-01-01",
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
  "address_visible": false,
  "patient_address": null,
  "patient_city": "Lagos",
  "patient_state": "Lagos",
  "booking_for": "Myself",
  "paystack_reference": "PKG_34T0M5GU_fe3f0674",
  "payment_expires_at": "2026-12-02T18:08:57.927435",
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
  "idempotency_key": "bf24cfe17825469e870315728aed4a45"
} as const;

export const STAFFING = {
  "items": [
    {
      "slot_id": "0c638f37-6f98-4858-b83f-5bd86a3aa8c2",
      "status": "unfilled",
      "month_index": 1,
      "months_total": 1,
      "provider_kind": "carer",
      "ordinal": 2,
      "required_skill": "caregiver",
      "provider_pay_kobo": 6800000,
      "order_id": "d9b65207-90fc-4035-96d2-46042a20bce9",
      "order_code": "PKG-50T6DFB6",
      "patient": {
        "id": "fe3f0674-a126-49d5-aa97-6ed952973491",
        "full_name": "Placeholder P.",
        "phone": "+234****2001",
        "masked": true
      },
      "city": "Lagos",
      "state": "Lagos",
      "booking_id": "d5271ccf-c072-4163-bdb7-ee9996f4760d",
      "booking_code": "IRZHDOL9",
      "dispatch_state": "unmatched",
      "first_visit_at": "2026-12-02T08:00:00",
      "waiting_minutes": 0,
      "label": "PKG-50T6DFB6: Carer 2, month 1 of 1"
    },
    {
      "slot_id": "9a4c8da5-9adb-4bd2-873c-f3d1001107f4",
      "status": "unfilled",
      "month_index": 1,
      "months_total": 1,
      "provider_kind": "carer",
      "ordinal": 2,
      "required_skill": "caregiver",
      "provider_pay_kobo": 6800000,
      "order_id": "3df2d7f9-d4e1-4406-b223-928e90ffc224",
      "order_code": "PKG-34T0M5GU",
      "patient": {
        "id": "fe3f0674-a126-49d5-aa97-6ed952973491",
        "full_name": "Placeholder P.",
        "phone": "+234****2001",
        "masked": true
      },
      "city": "Lagos",
      "state": "Lagos",
      "booking_id": "15f09b4d-6b64-4042-a437-46596138db9d",
      "booking_code": "9U9H7JDX",
      "dispatch_state": "unmatched",
      "first_visit_at": "2026-12-02T08:00:00",
      "waiting_minutes": 0,
      "label": "PKG-34T0M5GU: Carer 2, month 1 of 1"
    },
    {
      "slot_id": "a2e7e417-f96e-4301-bebd-3073284f209c",
      "status": "unfilled",
      "month_index": 1,
      "months_total": 1,
      "provider_kind": "carer",
      "ordinal": 1,
      "required_skill": "caregiver",
      "provider_pay_kobo": 6800000,
      "order_id": "3df2d7f9-d4e1-4406-b223-928e90ffc224",
      "order_code": "PKG-34T0M5GU",
      "patient": {
        "id": "fe3f0674-a126-49d5-aa97-6ed952973491",
        "full_name": "Placeholder P.",
        "phone": "+234****2001",
        "masked": true
      },
      "city": "Lagos",
      "state": "Lagos",
      "booking_id": "55596025-c606-4543-aaf3-d88cd080521b",
      "booking_code": "TAUSZ96S",
      "dispatch_state": "unmatched",
      "first_visit_at": "2026-12-02T08:00:00",
      "waiting_minutes": 0,
      "label": "PKG-34T0M5GU: Carer 1, month 1 of 1"
    }
  ],
  "total": 3,
  "limit": 25,
  "offset": 0
} as const;

/** Capture 027 (backend docs/fe-captures/patient-care-package-cancel/, cancel guide 3.1), verbatim: the admin order detail's `cancellation`, `refund_kobo` and `cancelled_by_admin_id` after a cancel. */
export const ORDER_CANCELLED_FIELDS = {
  "status": "cancelled",
  "cancellation": {
    "cancelled_at": "2026-12-01T23:12:31.312569",
    "effective_on": "2026-12-02",
    "months_used": 0,
    "reason": "Patient phoned to cancel",
    "cancelled_by": "admin",
    "refund": {
      "status": "pending_approval",
      "suggested_kobo": 65500000,
      "approved_kobo": null,
      "refunded_kobo": 0,
      "requested_at": "2026-12-01T23:12:31.338391",
      "processed_at": null
    }
  },
  "refund_kobo": 0,
  "cancelled_by_admin_id": "f69292aa-310e-46ae-8e62-95e7e27df427"
};
