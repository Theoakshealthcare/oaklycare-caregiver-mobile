import { describe, expect, it } from "vitest";

import { adminActionLabel, timelineTitle } from "./audit-labels";

describe("timelineTitle (ADM-13)", () => {
  it("keeps the API's words", () => {
    expect(timelineTitle("Notice queued: No caregiver found")).toBe("Notice queued: No caregiver found");
    expect(timelineTitle("Offered to a caregiver")).toBe("Offered to a caregiver");
  });

  it("never shows a raw key from an older API", () => {
    expect(timelineTitle("booking.assign")).toBe("Offered to a caregiver");
    expect(timelineTitle("Event queued: no_caregiver_found")).toBe("Notice queued: No caregiver found");
    expect(timelineTitle("Event delivered: payment_received")).toBe("Notice sent: Payment received");
    expect(timelineTitle("Offer booking_cancelled")).toBe("Offer booking cancelled");
    expect(timelineTitle("booking.something_new")).toBe("Booking something new");
  });
});

describe("adminActionLabel (ADM-14)", () => {
  it("prefers the API's label and falls back to the map, then to words", () => {
    expect(adminActionLabel("caregiver.view", "Viewed the application")).toBe("Viewed the application");
    expect(adminActionLabel("caregiver.view")).toBe("Viewed the application");
    expect(adminActionLabel("caregiver.view", "caregiver.view")).toBe("Viewed the application");
    expect(adminActionLabel("payout.retry", null)).toBe("Payout retry");
  });
});
