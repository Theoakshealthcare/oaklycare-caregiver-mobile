import { ApiError } from "../src/api/errors";
import { EMPTY_PACKAGE_DRAFT, type MonthlyVisit } from "../src/domain/packages";
import {
  choiceKey,
  formatDay,
  kindSentence,
  labelsFor,
  newIdempotencyKey,
  orderBody,
  orderErrorMessage,
  orderKind,
  orderLinkMessage,
  orderLinkOutcome,
  payWithinText,
  priceChangedTotal,
  providersText,
  startDateChoices,
  visitLines,
  type CheckoutForm,
  type PackageOrder,
} from "../src/domain/packageOrders";
import { capture } from "../test-utils/captures";
import { order } from "../test-utils/packages";

const coded = (name: string) => new ApiError(capture(name).status, capture(name).body, "x");
const catalogue = capture("pk-001-catalogue").body;
const NOW = new Date("2026-12-01T10:00:00Z").getTime();
const open = (body: PackageOrder) => ({ ...body, payment_expires_at: "2026-12-01T20:00:00" });

describe("what an order is doing (the states of the backend guide)", () => {
  it("created and inside its window: waiting for payment", () => {
    expect(orderKind(open(order("po-001-create-carers-basic")), NOW)).toBe("payable");
  });
  it("the clock matters: pending past its window is expired even before the sweep says so", () => {
    const late = { ...order("po-001-create-carers-basic"), payment_expires_at: "2026-12-01T09:00:00" };
    expect(orderKind(late, NOW)).toBe("expired");
  });
  it("paid and active: paid", () => {
    expect(orderKind(order("po-021-get-order-paid"), NOW)).toBe("paid");
  });
  it("expired unpaid: expired", () => {
    expect(orderKind(order("po-029-get-order-expired"), NOW)).toBe("expired");
  });
  it("a charge that matched nothing: under review, whatever the status (and never payable)", () => {
    const body = order("po-018-get-order-after-wrong-amount");
    expect(body.status).toBe("pending_payment");
    expect(orderKind({ ...body, payment_expires_at: "2026-12-01T20:00:00" }, NOW)).toBe("unmatched");
  });
  it("money after expiry: late money, under review", () => {
    expect(orderKind(order("po-032-get-order-paid-after-expiry"), NOW)).toBe("late_money");
  });
  it("never promises a refund or staffing in its sentences", () => {
    for (const kind of ["payable", "paid", "expired", "unmatched", "late_money", "completed", "cancelled"] as const) {
      expect(kindSentence(kind)).not.toMatch(/refund|credited|matched with a (carer|nurse)|assigned/i);
    }
    expect(kindSentence("late_money")).toBe("We received your payment after this package expired. Oakly support will contact you.");
  });
});

describe("the order request", () => {
  const form: CheckoutForm = { state: "Lagos", city: " Ikeja ", address: " 12 Placeholder Street ", latitude: 6.6, longitude: 3.35, startsOn: "2026-12-02", channel: "bank_transfer", picks: {} };
  const draft = { ...EMPTY_PACKAGE_DRAFT, forWhom: "Mother", taskCodes: ["laundry"], tier: "gold" as const, termMonths: 6, addonCodes: ["doctor_visit"] };
  const either: MonthlyVisit = { kinds: ["nutritionist", "physiotherapist"], count: 1, choose_one: true };

  it("carries what was chosen and the expected total, and no price, patient or status field", () => {
    const body = orderBody("k".repeat(32), draft, { ...form, picks: { [choiceKey(either)]: "physiotherapist" } }, [either], 161_000_000)!;
    expect(body).toMatchObject({
      idempotency_key: "k".repeat(32),
      task_codes: ["laundry"],
      term_months: 6,
      tier: "gold",
      addon_codes: ["doctor_visit"],
      specialist_choices: [{ kinds: ["nutritionist", "physiotherapist"], kind: "physiotherapist" }],
      starts_on: "2026-12-02",
      expected_total_kobo: 161_000_000,
      patient_address: "12 Placeholder Street",
      patient_city: "Ikeja",
      patient_state: "Lagos",
      booking_for: "Mother",
      channels: ["bank_transfer"],
    });
    expect(Object.keys(body)).not.toEqual(expect.arrayContaining(["total_kobo", "price", "status", "patient_id", "plan_id"]));
  });
  it("is not made while a pick, a tier or the location is missing", () => {
    expect(orderBody("k".repeat(32), draft, form, [either], 1)).toBeNull();
    expect(orderBody("k".repeat(32), { ...draft, tier: null }, form, [], 1)).toBeNull();
    expect(orderBody("k".repeat(32), draft, { ...form, latitude: null }, [], 1)).toBeNull();
  });
  it("leaves `channels` out when no payment method was picked", () => {
    const body = orderBody("k".repeat(32), draft, { ...form, channel: undefined }, [], 1)!;
    expect(Object.keys(body)).not.toContain("channels");
  });
  it("makes a key the backend accepts (16 to 64 letters, digits, - or _), a new one each time", () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(newIdempotencyKey()).not.toBe(a);
  });
});

describe("start dates", () => {
  it("starts tomorrow (the backend's own default) and offers 14 days, within its 60-day limit", () => {
    const days = startDateChoices(new Date(2026, 11, 1, 23, 30));
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ value: "2026-12-02", label: "Tomorrow" });
    expect(days[1]).toEqual({ value: "2026-12-03", label: "Thu 3 Dec" });
    expect(days[13].value).toBe("2026-12-15");
  });
  it("rolls over a month and a year", () => {
    const days = startDateChoices(new Date(2026, 11, 30));
    expect(days.map((d) => d.value).slice(0, 3)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("reads a backend date as that calendar day", () => {
    expect(formatDay("2026-12-07")).toBe("7 Dec 2026");
    expect(formatDay("2027-06-06")).toBe("6 Jun 2027");
  });
});

describe("what was bought, from the order's own snapshot (capture 005: Carers Gold, 6 months, doctor add-on, physiotherapist picked)", () => {
  const gold = order("po-005-create-gold-six-months-addon") as PackageOrder;
  it("names the people and the specialist visit with the patient's pick", () => {
    expect(providersText(gold.plan)).toBe("2 carers");
    expect(visitLines(gold, catalogue)).toEqual(["1 Physiotherapist visit a month"]);
  });
  it("shows the either/or visit as either/or when no pick is on the order", () => {
    expect(visitLines({ ...gold, specialist_choices: [] }, catalogue)).toEqual(["1 Nutritionist / Dietitian or Physiotherapist visit a month"]);
  });
  it("falls back to the code made readable when the catalogue is not at hand", () => {
    expect(visitLines({ ...gold, specialist_choices: [] }, undefined)).toEqual(["1 nutritionist or physiotherapist visit a month"]);
    expect(labelsFor(["laundry", "gone_task"], [...catalogue.tasks.carer])).toEqual(["Laundry services", "gone task"]);
  });
  it("reads the combo's two kinds of provider", () => {
    expect(providersText({ provider_slots: [{ kind: "nurse", count: 2 }, { kind: "carer", count: 2 }] })).toBe("2 nurses + 2 carers");
    expect(providersText({ provider_slots: [{ kind: "carer", count: 1 }] })).toBe("1 carer");
  });
});

describe("the payment window", () => {
  it("counts down in hours, then minutes, and is null once closed", () => {
    expect(payWithinText("2026-12-02T09:00:00", NOW)).toBe("Pay within 23 hours");
    expect(payWithinText("2026-12-01T10:40:00", NOW)).toBe("Pay within 40 minutes");
    expect(payWithinText("2026-12-01T10:01:00", NOW)).toBe("Pay within 1 minute");
    expect(payWithinText("2026-12-01T09:59:00", NOW)).toBeNull();
  });
});

describe("refusals", () => {
  it("shows the new total of a price change", () => {
    expect(priceChangedTotal(coded("po-004-error-price-changed"))).toBe(17_000_000);
    expect(priceChangedTotal(new ApiError(409, { detail: { code: "idempotency_key_reused" } }, "x"))).toBeNull();
    expect(priceChangedTotal(new Error("x"))).toBeNull();
  });
  it("shows the server's plain sentence, and hides FastAPI's list-shaped text", () => {
    expect(orderErrorMessage(coded("po-006-error-choice-required"))).toBe("Choose one of: nutritionist or physiotherapist.");
    expect(orderErrorMessage(coded("po-009-error-extra-field"))).toBe("Something went wrong. Please try again.");
    expect(orderErrorMessage(new ApiError(409, { detail: { code: "idempotency_key_reused", message: "That idempotency key..." } }, "x"))).toBe("Something went wrong. Please try again.");
    expect(orderErrorMessage(new ApiError(503, { detail: { code: "pay_terms_unavailable", message: "internal" } }, "x"))).toBe("We can't take new package orders right now. Please try again later.");
  });
  it("sorts Pay-now refusals by their code", () => {
    expect(orderLinkOutcome(coded("po-025-error-payment-link-already-paid"))).toBe("paid");
    expect(orderLinkOutcome(coded("po-027-error-payment-link-window-expired"))).toBe("closed");
    expect(orderLinkOutcome(coded("po-030-error-payment-link-expired"))).toBe("closed");
    expect(orderLinkOutcome(coded("po-035-error-payment-link-unavailable"))).toBe("retry");
    expect(orderLinkOutcome(new ApiError(409, { detail: { code: "payment_under_review" } }, "x"))).toBe("review");
    expect(orderLinkOutcome(new ApiError(409, { detail: { code: "payment_link_in_progress" } }, "x"))).toBe("wait");
    expect(orderLinkOutcome(new ApiError(0, null, "x"))).toBe("retry");
    expect(orderLinkOutcome(new Error("x"))).toBe("retry");
  });
  it("says 'support will contact you' for a payment under review", () => {
    expect(orderLinkMessage(new ApiError(409, { detail: { code: "payment_under_review" } }, "x"))).toBe(kindSentence("unmatched"));
    expect(orderLinkMessage(coded("po-027-error-payment-link-window-expired"))).toBe("The time to pay for this order has run out. Please make a new order.");
  });
});
