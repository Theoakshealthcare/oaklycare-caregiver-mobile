import { bookingErrorMessage, paymentMethodErrorMessage, pointsToSupport } from "../src/api/bookingErrors";
import { ApiError, FALLBACK_MESSAGE, NETWORK_MESSAGE } from "../src/api/errors";
import { isNetworkFailure } from "../src/api/networkFailure";
import { unwrap } from "../src/api/unwrap";
import { canChat, feeReason, paymentChip, type Booking, type CancelTerms } from "../src/domain/booking";
import { specialInstructions, toBookableServices, toBooking, toCancelTerms, toCreateBody } from "../src/services/bookingMapper";
import { bookingFee, conditionText, helpNeeded } from "../src/domain/booking";
import { offeredServices } from "../src/domain/bookingChoices";
import { PAYMENT_CHANNEL_LABELS, PAYMENT_CHANNELS } from "../src/domain/paymentMethods";
import { readPaymentCheck, termsFromChangedError } from "../src/services/booking.service";
import { firstNameOf } from "../src/domain/names";
import { EMPTY_DRAFT } from "../src/hooks/bookingDraft";
import { capture } from "../test-utils/captures";

const failing = (error: unknown) => unwrap(Promise.reject(error) as never);

describe("one place for 'Can't reach Oakly'", () => {
  it("recognises a request that never completed, whichever fetch reported it", () => {
    expect(isNetworkFailure(new TypeError("Network request failed"))).toBe(true); // React Native fetch
    expect(isNetworkFailure(new TypeError("Network request timed out"))).toBe(true);
    expect(isNetworkFailure(new Error("fetch failed: Could not connect to the server."))).toBe(true); // expo/fetch
    expect(isNetworkFailure(new TypeError("fetch failed"))).toBe(true); // undici
    expect(isNetworkFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailure(new TypeError("Load failed"))).toBe(true);
  });

  it("never blames the connection for our own mistakes", () => {
    expect(isNetworkFailure(new TypeError("undefined is not a function"))).toBe(false);
    expect(isNetworkFailure(new TypeError("Cannot read properties of undefined (reading 'full_name')"))).toBe(false);
    expect(isNetworkFailure(new Error("Unsupported FormDataPart implementation"))).toBe(false);
    expect(isNetworkFailure(new Error("fetch failed: The operation was aborted."))).toBe(false);
    expect(isNetworkFailure("Network request failed")).toBe(false);
  });

  it("unwrap turns a network failure into the network message and any other throw into the generic one", async () => {
    await expect(failing(new TypeError("Network request failed"))).rejects.toMatchObject({ status: 0, message: NETWORK_MESSAGE });
    await expect(failing(new TypeError("x is not a function"))).rejects.toMatchObject({ status: -1, message: FALLBACK_MESSAGE });
    await expect(failing(new ApiError(409, null, "kept"))).rejects.toMatchObject({ status: 409, message: "kept" });
  });
});

describe("booking error codes", () => {
  const coded = (status: number, code: string, message = "server words") => new ApiError(status, { detail: { code, message } }, message);

  it("reads detail.code from the object shape and ignores the string and list shapes", () => {
    expect(coded(409, "terms_changed").code).toBe("terms_changed");
    expect(new ApiError(403, { detail: "Access denied. Patient account required." }, "x").code).toBeNull();
    expect(new ApiError(422, { detail: [{ msg: "bad" }] }, "x").code).toBeNull();
  });

  it("gives every code in the guide a plain sentence of ours, and the generic wording for anything else", () => {
    const codes = [
      "terms_changed",
      "booking_in_progress",
      "booking_completed",
      "booking_already_cancelled",
      "booking_closed",
      "payment_under_review",
      "payment_check_unavailable",
      "not_your_booking",
      "booking_not_found",
    ];
    for (const code of codes) {
      const text = bookingErrorMessage(coded(409, code));
      expect(text).not.toBe("server words");
      expect(text).toMatch(/[a-z]/);
    }
    expect(bookingErrorMessage(coded(409, "something_new", "A new sentence"))).toBe("A new sentence");
    expect(bookingErrorMessage(coded(503, "payment_check_unavailable"))).toMatch(/nothing was cancelled/);
    expect(bookingErrorMessage(new ApiError(0, null, NETWORK_MESSAGE))).toBe(NETWORK_MESSAGE);
    expect(pointsToSupport(coded(409, "booking_in_progress"))).toBe(true);
    expect(pointsToSupport(coded(409, "booking_completed"))).toBe(false);
  });

  it("a coded 503 shows its own sentence instead of 'something went wrong on our side'", () => {
    const { body } = capture("059-p-u3-cancel-paystack-unreachable");
    expect(new ApiError(503, body, "").code).toBe("payment_check_unavailable");
  });

  it("reads the new terms out of a 409 terms_changed (capture 032)", () => {
    const { status, body } = capture("032-p-b2-cancel-terms-changed");
    expect(status).toBe(409);
    const terms = termsFromChangedError(new ApiError(409, body, "x"));
    expect(terms).toMatchObject({ feeTier: "standard", feePercent: 20, feeAmount: 10000, feeAmountKobo: 1000000, refundableAmount: 45000 });
    expect(termsFromChangedError(coded(409, "booking_completed"))).toBeNull();
  });
});

describe("mapping the real responses", () => {
  it("maps a captured booking detail (visit code, caregiver first name, UTC time)", () => {
    const b = toBooking(capture("022-p-b2-detail-accepted").body);
    expect(b).toMatchObject({
      reference: "D96F7B66",
      status: "accepted",
      paymentStatus: "paid",
      dispatchState: "matched",
      visitCode: "9893",
      caregiver: { firstName: "Placeholder" },
      cancelFee: null,
      cancelFeeTier: null,
      refund: null,
    });
    expect(b.scheduledAt.endsWith("Z")).toBe(true); // the backend sends UTC without a Z
    expect(b.address).toBe("12 Placeholder Street, Lekki, Lagos, Lagos");
  });

  it("keeps cancel_fee null (not cancelled by the booker) apart from 0 (a free cancel), and carries the refund", () => {
    const after = toBooking(capture("016-p-b1-detail-after-cancel").body);
    expect(after).toMatchObject({ status: "cancelled", cancelFee: 0, cancelFeeTier: "none", refund: { status: "under_review", amount: 55000 }, visitCode: null });
    expect(toBooking(capture("020-p-b1-detail-refund-approved").body).refund).toEqual({ status: "processing", amount: 55000 });
  });

  it("maps cancel terms from a capture, kobo included", () => {
    const t = toCancelTerms(capture("024-p-b2-cancel-terms-standard").body);
    expect(t).toMatchObject({ canCancel: true, feeTier: "standard", feeAmountKobo: 1000000, refundableAmount: 45000, refundWillBeQueued: true });
    expect(t.policy).toEqual({ freeHours: 12, lateHours: 2, feePercent: 20, lateFeePercent: 50 });
    const blocked = toCancelTerms(capture("045-p-b3-cancel-terms-in-progress").body);
    expect(blocked).toMatchObject({ canCancel: false, reason: "booking_in_progress", policy: null });
  });

  it("builds the reason for a fee from the policy numbers in the response, never from constants", () => {
    const base = toCancelTerms(capture("024-p-b2-cancel-terms-standard").body);
    const edited = (changes: Partial<CancelTerms>): CancelTerms => ({ ...base, ...changes });
    expect(feeReason(base)).toMatch(/less than 12 hours.*20%/);
    expect(feeReason(edited({ policy: { ...base.policy!, freeHours: 24 } }))).toMatch(/less than 24 hours/);
    expect(feeReason(edited({ feeTier: "late", feePercent: 50 }))).toMatch(/less than 2 hours.*on the way.*50%/);
    expect(feeReason(edited({ feeTier: "none", feePercent: 0, paidAmount: 0 }))).toMatch(/not paid yet/);
    expect(feeReason(edited({ feeTier: "none", feePercent: 0, caregiverAssigned: false }))).toMatch(/No caregiver is assigned/);
  });

  it("first names skip titles", () => {
    expect(firstNameOf("Dr. John Smith")).toBe("John");
    expect(firstNameOf("Cora Placeholder")).toBe("Cora");
    expect(firstNameOf("Cora")).toBe("Cora");
  });

  it("puts gender and language preference into the special instructions text, nothing when there are none", () => {
    expect(specialInstructions({ instructions: "", genderPreference: "any", languagePreference: "any" })).toBeNull();
    expect(specialInstructions({ instructions: "Gate code 4", genderPreference: "female", languagePreference: "Yoruba" })).toBe(
      "Gate code 4\nPreferred caregiver gender: female\nPreferred language: Yoruba",
    );
  });

  it("builds the create body from the form: nurse only, ISO time, the phone's coordinates", () => {
    const body = toCreateBody({
      ...EMPTY_DRAFT,
      forWhom: " My Mother ",
      serviceType: "nurse",
      serviceLabel: "Nurse visit",
      assistance: ["Wound dressing"],
      date: "2026-12-01",
      time: "14:00",
      durationMinutes: 90,
      state: "Lagos",
      city: "Ikeja",
      address: "12 Sample Street",
      latitude: 6.4474,
      longitude: 3.4723,
    });
    expect(body).toMatchObject({
      service_type: "nurse",
      assistance_type: "Wound dressing",
      condition: null,
      duration_minutes: 90,
      patient_latitude: 6.4474,
      patient_longitude: 3.4723,
      patient_city: "Ikeja",
      patient_state: "Lagos",
      booking_for: "My Mother",
      special_instructions: null,
    });
    expect(new Date(body.scheduled_date).getHours()).toBe(14);
    expect(() => toCreateBody({ ...EMPTY_DRAFT })).toThrow();
    expect(() => toCreateBody({ ...EMPTY_DRAFT, latitude: 6.4, longitude: 3.4, durationMinutes: null })).toThrow();
  });

  it("sends the payment method as a one-item channels list, and leaves the field out when none was picked", () => {
    const draft = { ...EMPTY_DRAFT, serviceType: "nurse", durationMinutes: 60, date: "2026-12-01", time: "14:00", latitude: 6.4, longitude: 3.4 };
    expect(toCreateBody(draft, "card").channels).toEqual(["card"]);
    expect(toCreateBody(draft, "bank_transfer").channels).toEqual(["bank_transfer"]);
    expect("channels" in toCreateBody(draft)).toBe(false);
    expect("channels" in toCreateBody(draft, undefined)).toBe(false);
  });

  it("allows exactly Card and Bank Transfer (no wallet), each with its Figma label", () => {
    expect([...PAYMENT_CHANNELS]).toEqual(["card", "bank_transfer"]);
    expect(PAYMENT_CHANNELS.map((c) => PAYMENT_CHANNEL_LABELS[c])).toEqual(["Card Payment", "Bank Transfer"]);
  });

  it("reads a 422 about channels as a plain sentence, and any other error as the booking messages do", () => {
    const channels = new ApiError(422, { detail: [{ type: "literal_error", loc: ["body", "channels", 0], msg: "Input should be 'card' or 'bank_transfer'" }] }, "x");
    expect(paymentMethodErrorMessage(channels)).toBe("That payment method can't be used right now. Please choose another one and try again.");
    const other = new ApiError(422, { detail: [{ type: "missing", loc: ["body", "patient_city"], msg: "Field required" }] }, "x");
    expect(paymentMethodErrorMessage(other)).toBe(bookingErrorMessage(other));
    const unavailable = new ApiError(503, { detail: { code: "payment_link_unavailable", message: "Try again in a moment." } }, "x");
    expect(paymentMethodErrorMessage(unavailable)).toBe("Try again in a moment.");
  });

  it("sends the typed text for 'Other' and nothing for a condition of 'None'", () => {
    expect(helpNeeded({ assistance: ["Other"], assistanceOther: " Help with a bath " })).toBe("Help with a bath");
    expect(helpNeeded({ assistance: ["Elderly care"], assistanceOther: "ignored" })).toBe("Elderly care");
    expect(conditionText({ condition: [], conditionOther: "" })).toBeNull();
    expect(conditionText({ condition: ["None"], conditionOther: "" })).toBeNull();
    expect(conditionText({ condition: ["Diabetes"], conditionOther: "" })).toBe("Diabetes");
    expect(conditionText({ condition: ["Other"], conditionOther: "Asthma " })).toBe("Asthma");
    expect(conditionText({ condition: ["Other"], conditionOther: " " })).toBeNull();
  });

  it("joins several ticked choices with a comma and a space, 'Other' replaced by what was typed, in the order held", () => {
    expect(helpNeeded({ assistance: ["Walking assistance", "Wound dressing"], assistanceOther: "" })).toBe("Walking assistance, Wound dressing");
    expect(helpNeeded({ assistance: ["Personal care", "Other"], assistanceOther: " Help with a bath " })).toBe("Personal care, Help with a bath");
    // An untyped "Other" adds nothing (step 1 refuses to continue before this point).
    expect(helpNeeded({ assistance: ["Personal care", "Other"], assistanceOther: " " })).toBe("Personal care");
    expect(conditionText({ condition: ["Hypertension", "Diabetes"], conditionOther: "" })).toBe("Hypertension, Diabetes");
    expect(conditionText({ condition: ["Diabetes", "Other"], conditionOther: "Asthma" })).toBe("Diabetes, Asthma");
    // "None" never reaches the backend, even if it were ticked beside others.
    expect(conditionText({ condition: ["None", "Diabetes"], conditionOther: "" })).toBe("Diabetes");
  });

  it("sends the joined assistance and conditions in the create body", () => {
    const body = toCreateBody({
      ...EMPTY_DRAFT,
      forWhom: "My Mother",
      serviceType: "nurse",
      assistance: ["Walking assistance", "Wound dressing", "Other"],
      assistanceOther: "Bath",
      condition: ["Hypertension", "Diabetes"],
      date: "2026-12-01",
      time: "14:00",
      durationMinutes: 60,
      latitude: 6.4474,
      longitude: 3.4723,
    });
    expect(body).toMatchObject({ assistance_type: "Walking assistance, Wound dressing, Bath", condition: "Hypertension, Diabetes" });
  });

  it("shows the booking fee as the service fee and the platform fee together (the total is unchanged)", () => {
    expect(bookingFee({ serviceFee: 50000, platformFee: 5000 })).toBe(55000);
    expect(bookingFee({ serviceFee: 12345.67, platformFee: 0.1 })).toBe(12345.77);
  });

  it("puts the contact details inside the special instructions (the booking has no field for them)", () => {
    expect(specialInstructions({ instructions: "", genderPreference: "any", languagePreference: "any", phone: " +2348000000001 ", email: "cora.placeholder@example.com" })).toBe(
      "Contact phone: +2348000000001\nContact email: cora.placeholder@example.com",
    );
  });

  it("reads the service catalogue answer and offers only the services this app sells", () => {
    const services = toBookableServices(capture("201-p-services-nurse-only").body);
    expect(services).toEqual([{ serviceType: "nurse", displayName: "Nurse visit", minMinutes: 60, stepMinutes: 30, maxMinutes: 1440, liveInMinutes: null }]);
    const withDoctor = [...services, { serviceType: "doctor", displayName: "Doctor visit", minMinutes: 60, stepMinutes: 30, maxMinutes: 1440, liveInMinutes: null }];
    expect(offeredServices(withDoctor).map((s) => s.serviceType)).toEqual(["nurse"]);
  });

  it("reads the Live-in length of a service (null when the server sends none or has it off)", () => {
    const body = capture("201-p-services-nurse-only").body;
    expect(toBookableServices({ services: [{ ...body.services[0], live_in_minutes: 1440 }] })[0].liveInMinutes).toBe(1440);
    expect(toBookableServices({ services: [{ ...body.services[0], live_in_minutes: null }] })[0].liveInMinutes).toBeNull();
  });

  it("reads a booking's length in minutes, and from hours for an older answer", () => {
    const body = capture("022-p-b2-detail-accepted").body;
    expect(toBooking({ ...body, duration_minutes: 90, duration_hours: 1.5 }).durationMinutes).toBe(90);
    const { duration_minutes: _gone, ...older } = body;
    expect(toBooking({ ...older, duration_hours: 4 }).durationMinutes).toBe(240);
  });

  it("reads the verify-payment answer: only 'success' and 'paid' is paid", () => {
    expect(readPaymentCheck({ status: "success", payment_status: "paid", message: "Payment verified successfully" })).toEqual({ kind: "paid" });
    expect(readPaymentCheck({ status: "success", payment_status: "paid", refund_required: true })).toEqual({ kind: "paid_refund_required" });
    expect(readPaymentCheck({ status: "pending", message: "Payment not yet completed", payment_status: "abandoned" })).toEqual({
      kind: "not_paid",
      message: "Payment not yet completed",
      paystackStatus: "abandoned",
    });
    expect(readPaymentCheck({ status: "pending", message: "Payment not yet completed" })).toMatchObject({ paystackStatus: null });
    expect(readPaymentCheck({ status: "error", message: "Transaction reference not found" }).kind).toBe("not_paid");
    expect(readPaymentCheck(null).kind).toBe("not_paid");
  });
});

describe("booking payment chip and chat (P1-08)", () => {
  type Money = Pick<Booking, "status" | "paymentStatus" | "refund">;
  const base: Money = { status: "cancelled", paymentStatus: "paid", refund: null };
  const chip = (over: Partial<Money> = {}) => paymentChip({ ...base, ...over }).label;

  it("never says PAID on a cancelled booking: the refund state if there is one, else Canceled", () => {
    expect(chip({ refund: { status: "under_review", amount: 100 } })).toBe("REFUND PENDING");
    expect(chip({ refund: { status: "processing", amount: 100 } })).toBe("REFUND PENDING");
    expect(chip({ refund: { status: "needs_bank_details", amount: null } })).toBe("REFUND PENDING");
    expect(chip({ refund: { status: "contact_support", amount: null } })).toBe("REFUND PENDING");
    expect(chip({ refund: { status: "refunded", amount: 100 } })).toBe("REFUNDED");
    expect(chip({ refund: { status: "declined", amount: null } })).toBe("REFUND DECLINED");
    expect(chip({ paymentStatus: "pending" })).toBe("CANCELED");
    expect(chip()).toBe("CANCELED");
    expect(chip({ paymentStatus: "refunded" })).toBe("REFUNDED");
    expect(chip({ paymentStatus: "failed" })).toBe("PAYMENT FAILED");
  });

  it("keeps the money chips for a booking that is not cancelled", () => {
    expect(chip({ status: "accepted" })).toBe("PAID");
    expect(chip({ status: "pending", paymentStatus: "pending" })).toBe("PAYMENT PENDING");
    expect(chip({ status: "completed", paymentStatus: "partially_refunded" })).toBe("REFUNDED");
    expect(chip({ status: "pending", paymentStatus: "failed" })).toBe("PAYMENT FAILED");
  });

  it("offers the chat only with a caregiver and not once cancelled", () => {
    expect(canChat({ status: "accepted", caregiver: { firstName: "Grace" } })).toBe(true);
    expect(canChat({ status: "completed", caregiver: { firstName: "Grace" } })).toBe(true);
    expect(canChat({ status: "cancelled", caregiver: { firstName: "Grace" } })).toBe(false);
    expect(canChat({ status: "pending", caregiver: null })).toBe(false);
  });
});
