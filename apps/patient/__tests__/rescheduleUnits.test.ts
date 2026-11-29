import { ApiError } from "../src/api/errors";
import { isDefiniteRefusal, rescheduleCodeOutcome, rescheduleErrorMessage, rescheduleOutcome } from "../src/api/bookingErrors";
import { canReschedule, priceNote, reschedulesLeftText, waitsForVisit } from "../src/domain/booking";
import { newRequestId } from "../src/domain/requestId";
import { priceFromRescheduleError } from "../src/services/booking.service";
import { toBooking, toRescheduleResult, toRescheduleTerms } from "../src/services/bookingMapper";
import { capture } from "../test-utils/captures";

/**
 * Every body here is a capture of the running backend (`backend/docs/fe-captures/booking-reschedule`, copied to
 * `test-utils/captures/booking-reschedule`). Shapes the capture run could not produce are built below and labelled `SYNTHETIC`.
 */
const cap = (name: string) => capture(`booking-reschedule/${name}`);
const failure = (name: string) => {
  const { status, body } = cap(name);
  return new ApiError(status, body, "x");
};

describe("reschedule: the booking fields", () => {
  const detail = (over: object) => ({ ...capture("022-p-b2-detail-accepted").body, ...over });
  // Capture 023: each booking of the list carries the three fields at the top level.
  const [allowed, tooClose] = cap("023-p-bookings-list-fields").body as { reschedule_count: number; can_reschedule: boolean; reschedules_left: number }[];

  it("reads count, can_reschedule and reschedules_left together, and is null when the API sent none", () => {
    expect(toBooking(detail(allowed) as never).reschedule).toEqual({ count: allowed.reschedule_count, canReschedule: allowed.can_reschedule, left: allowed.reschedules_left });
    expect(toBooking(detail({}) as never).reschedule).toBeNull();
    expect(toBooking(detail({ reschedule_count: null, can_reschedule: null, reschedules_left: null }) as never).reschedule).toBeNull();
  });

  it("offers Reschedule only when the server said so AND the booking is paid and waiting for its visit", () => {
    const yes = toBooking(detail({ ...allowed, can_reschedule: true }) as never);
    expect(canReschedule(yes)).toBe(true);
    const no = toBooking(detail({ ...tooClose, can_reschedule: false }) as never);
    expect(canReschedule(no)).toBe(false);
    expect(waitsForVisit(no)).toBe(true); // the "ask support" note shows for this one
    for (const over of [{ status: "en_route" }, { status: "in_progress" }, { status: "completed" }, { status: "cancelled" }, { payment_status: "pending", status: "pending" }]) {
      const b = toBooking(detail({ can_reschedule: true, reschedule_count: 0, reschedules_left: 2, ...over }) as never);
      expect(canReschedule(b)).toBe(false);
    }
  });

  it("counts the free reschedules left in words", () => {
    expect(reschedulesLeftText(2)).toBe("2 free reschedules left");
    expect(reschedulesLeftText(1)).toBe("1 free reschedule left");
    expect(reschedulesLeftText(0)).toBe("No free reschedules left");
  });
});

describe("reschedule: terms and results", () => {
  it("maps the terms (001) with explicit-UTC bounds and no target checks", () => {
    const terms = toRescheduleTerms(cap("001-p-terms").body);
    expect(terms).toMatchObject({ canReschedule: true, reason: null, freeHours: 12, reschedulesLeft: 2, reschedulesAllowed: 2, caregiverAssigned: false, newTimeOk: null });
    expect(terms.earliestNewTime).toBe("2026-11-26T10:23:13.415599Z");
    expect(terms.latestNewTime).toBe("2026-12-23T22:23:13.415599Z");
    expect(terms.price).toMatchObject({ paidAmountKobo: 4400000, newAmountKobo: 4400000, handling: "none", creditKobo: 0 });
  });

  it("keeps can_reschedule true beside new_time_ok false (003): the confirm needs both", () => {
    const terms = toRescheduleTerms(cap("003-p-terms-target-too-far").body);
    expect(terms).toMatchObject({ canReschedule: true, newTimeOk: false, newTimeReason: "new_time_too_far" });
    expect(terms.newTimeMessage).toBe("The new time can be at most 28 days from now. Please contact support to book further ahead.");
  });

  it("maps the refusals inside a 200: window closed (011) and a higher price (019, no 'new' quote to confirm)", () => {
    expect(toRescheduleTerms(cap("011-p-terms-window-closed").body)).toMatchObject({ canReschedule: false, reason: "reschedule_window_closed" });
    const higher = toRescheduleTerms(cap("019-p-terms-higher-price").body);
    expect(higher).toMatchObject({ canReschedule: false, reason: "price_increase_needs_support" });
    expect(higher.price).toMatchObject({ paidAmountKobo: 3300000, newAmountKobo: 4400000, handling: "none" });
  });

  it("maps a lower price (016) as credit_due", () => {
    const { price } = toRescheduleTerms(cap("016-p-terms-lower-price").body);
    expect(price).toMatchObject({ paidAmount: 50000, newAmount: 44000, handling: "credit_due", creditAmount: 6000, creditKobo: 600000 });
  });

  it("maps the results: plain (004), caregiver released (006), replay (005), lower price (018)", () => {
    expect(toRescheduleResult(cap("004-p-reschedule-unassigned").body)).toMatchObject({ alreadyRescheduled: false, reschedulesLeft: 1, caregiverReleased: false, dispatchState: "dispatching" });
    expect(toRescheduleResult(cap("006-p-reschedule-caregiver-released").body).caregiverReleased).toBe(true);
    expect(toRescheduleResult(cap("005-p-reschedule-replay").body).alreadyRescheduled).toBe(true);
    const lower = toRescheduleResult(cap("018-p-reschedule-lower-price-credit").body);
    expect(lower.scheduledAt).toBe("2026-11-28T22:23:13.085780Z");
    expect(lower.price.handling).toBe("credit_due");
    expect(toRescheduleResult(cap("009-p-reschedule-second-free-one").body).reschedulesLeft).toBe(0);
  });
});

describe("reschedule: what the family is told about the price", () => {
  it("says nothing special when the price is the same", () => {
    expect(priceNote(toRescheduleTerms(cap("001-p-terms").body).price!)).toEqual({ headline: "Your price stays the same", detail: null });
  });

  it("says the difference is refunded AFTER the visit, with no date promised (016)", () => {
    const note = priceNote(toRescheduleTerms(cap("016-p-terms-lower-price").body).price!);
    expect(note.headline).toBe("Your price for the new time is lower");
    expect(note.detail).toBe("You paid ₦50,000; the price now is ₦44,000. We will refund the ₦6,000 difference after your visit.");
    expect(note.detail).not.toMatch(/within|days|hours|by /i);
  });
});

describe("reschedule: every error shape", () => {
  const cases: [string, string, "pick_again" | "price_changed" | "support" | "closed" | "retry"][] = [
    ["010-p-reschedule-limit-reached", "This booking has used its 2 free reschedules. Please contact support to move it again.", "support"],
    ["012-p-reschedule-window-closed", "A visit can only be rescheduled more than 12 hours before it starts. You can cancel instead (the cancellation fee may apply).", "support"],
    ["013-p-reschedule-too-far", "The new time can be at most 28 days from now. Please contact support to book further ahead.", "pick_again"],
    ["014-p-reschedule-same-time", "That is the time the visit already has. Please choose a different time.", "pick_again"],
    ["015-p-reschedule-too-soon", "The new time must be more than 12 hours from now.", "pick_again"],
    ["017-p-reschedule-price-changed", "The price changed since you last looked. Please check it again.", "price_changed"],
    ["020-p-reschedule-price-increase-refused", "The price for this visit is now higher than what you paid, so we cannot move it in the app without charging you. Please contact support and we will arrange it with you.", "support"],
    ["021-p-reschedule-unpaid", "Pay for this booking first, or make a new booking.", "closed"],
    ["022-p-reschedule-not-your-booking", "Only the person who made this booking can reschedule it.", "closed"],
  ];

  it.each(cases)("%s: shows the server's own sentence and picks the right next step", (name, message, outcome) => {
    const error = failure(name);
    expect(rescheduleErrorMessage(error)).toBe(message);
    expect(rescheduleOutcome(error)).toBe(outcome);
    expect(rescheduleCodeOutcome(error.code)).toBe(outcome);
  });

  // SYNTHETIC: no capture exists for these codes (backend guide section 8); built as `{ detail: { code, message } }` like the captured ones.
  const synthetic = (status: number, code: string, message?: string) => new ApiError(status, { detail: { code, ...(message ? { message } : {}) } }, "x");

  it("uses the app's own plain words when a coded error came without a sentence (SYNTHETIC)", () => {
    expect(rescheduleErrorMessage(synthetic(409, "booking_already_cancelled"))).toBe("This booking has been cancelled, so it can't be rescheduled.");
    expect(rescheduleErrorMessage(synthetic(409, "booking_not_reschedulable"))).toBe("This booking can't be rescheduled any more.");
    expect(rescheduleErrorMessage(synthetic(409, "service_unavailable", "This service is switched off."))).toBe("This service is switched off.");
    expect(rescheduleErrorMessage(synthetic(503, "booking_settings_not_configured"))).toBe("Rescheduling isn't available right now. Please try again later.");
    expect(rescheduleOutcome(synthetic(409, "service_unavailable"))).toBe("support");
    expect(rescheduleOutcome(synthetic(409, "booking_not_reschedulable"))).toBe("closed");
  });

  it("never shows a client-bug code's sentence, and treats it as a retry (SYNTHETIC)", () => {
    for (const code of ["request_id_reused", "request_id_too_long"]) {
      const error = synthetic(code === "request_id_reused" ? 409 : 422, code, "request_id was used for another time");
      expect(rescheduleErrorMessage(error)).toBe("Something went wrong. Please try again.");
      expect(rescheduleOutcome(error)).toBe("retry");
    }
  });

  it("a FastAPI validation list and a network failure read as the ordinary messages and are retries", () => {
    const validation = new ApiError(422, { detail: [{ msg: "Field required", loc: ["body", "new_scheduled_date"] }] }, "x");
    expect(rescheduleErrorMessage(validation)).toBe("Field required");
    expect(rescheduleOutcome(validation)).toBe("retry");
    const offline = new ApiError(0, null, "Can't reach Oakly. Check your internet connection and try again.");
    expect(rescheduleErrorMessage(offline)).toBe("Can't reach Oakly. Check your internet connection and try again.");
    expect(rescheduleOutcome(offline)).toBe("retry");
  });

  it("reads the price out of price_changed (017) and price_increase_needs_support (020), and nothing out of the others", () => {
    expect(priceFromRescheduleError(failure("017-p-reschedule-price-changed"))).toMatchObject({ paidAmountKobo: 5000000, newAmountKobo: 4400000, handling: "credit_due", creditKobo: 600000 });
    expect(priceFromRescheduleError(failure("020-p-reschedule-price-increase-refused"))).toMatchObject({ newAmountKobo: 4400000, creditKobo: 0 });
    expect(priceFromRescheduleError(failure("014-p-reschedule-same-time"))).toBeNull();
    expect(priceFromRescheduleError(new Error("x"))).toBeNull();
  });

  it("only a 4xx is a definite refusal (a retry after anything else reuses the request id)", () => {
    expect(isDefiniteRefusal(failure("014-p-reschedule-same-time"))).toBe(true);
    expect(isDefiniteRefusal(new ApiError(0, null, "offline"))).toBe(false);
    expect(isDefiniteRefusal(new ApiError(503, null, "down"))).toBe(false);
  });
});

describe("reschedule: the request id", () => {
  it("is a v4-shaped id and differs every time", () => {
    const ids = new Set(Array.from({ length: 50 }, newRequestId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newRequestId().length).toBeLessThanOrEqual(64);
  });
});
