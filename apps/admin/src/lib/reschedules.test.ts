import { describe, expect, it } from "vitest";

import { RESCHEDULE_ROW, TWO_RESCHEDULES } from "@/test/booking-fixtures";

import { creditSummary, rowCreditText, rowPriceText, type RescheduleRow } from "./reschedules";

describe("reschedule wording", () => {
  it("prices a lower quote against what was paid (backend capture 024)", () => {
    expect(rowPriceText(RESCHEDULE_ROW)).toBe("₦44,000 (paid ₦50,000, ₦6,000 less)");
    expect(rowCreditText(RESCHEDULE_ROW)).toBe("₦6,000");
  });

  it("a same-price row has no credit", () => {
    const same: RescheduleRow = { ...RESCHEDULE_ROW, new_total_kobo: 5000000, price_difference_kobo: 0, price_handling: "none" as const };
    expect(rowPriceText(same)).toBe("₦50,000 (same as paid)");
    expect(rowCreditText(same)).toBe("None");
  });

  it("an older row's credit is shown as replaced (SYNTHETIC rows)", () => {
    expect(rowCreditText(TWO_RESCHEDULES[0]!)).toBe("₦2,000, replaced by a later reschedule");
    expect(rowCreditText(TWO_RESCHEDULES[1]!)).toBe("₦1,000");
  });

  it("says nothing when nothing is owed, a promise before completion, and a pending refund after it", () => {
    expect(creditSummary(0, false, null)).toBeNull();
    expect(creditSummary(600000, false, null)).toMatch(/will be owed .* queued as a pending refund when the visit is completed/);
    expect(creditSummary(600000, true, "reschedule_price_difference")).toMatch(/is in the refund queue as a pending refund/);
    // A refund flagged for another reason (a cancel, a payment after expiry) is not the reschedule one.
    expect(creditSummary(600000, true, "admin_cancelled_full")).toMatch(/will be owed/);
  });
});
