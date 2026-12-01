import { render, screen } from "@testing-library/react-native";
import React from "react";

import { notificationView } from "../src/account/notificationModel";
import { sessionLine } from "../src/booking/bookingCardModel";
import { packageOf, PACKAGE_BADGE } from "../src/booking/packageModel";
import AssignedCard from "../src/components/booking/AssignedCard";
import OfferCard from "../src/components/booking/OfferCard";
import { JobRequestCard } from "../src/components/home/HomeBlocks";
import { mapHome } from "../src/home/homeModel";
import { toOffer } from "../src/services/booking.service";

// Bodies the backend's own live run returned (backend docs/fe-captures/patient-care-package-staffing 007, 027, 028; placeholder data).
const cap = (name: string) => require(`../test-utils/captures/package-slot/${name}.json`).response.body;
const listed = cap("pk-007-new-requests")[0];
const home = cap("pk-027-home-open-offers");
const accepted = cap("pk-028-accepted-booking");
const notification = cap("pk-006-notifications")[0];
const noop = () => undefined;

describe("packageOf", () => {
  it("reads the captured marker as the backend sent it", () => {
    expect(packageOf(listed)).toEqual({
      kind: "carer",
      slotLabel: "Carer slot, month 1 of 1 (2 carers needed)",
      monthIndex: 1,
      termMonths: 1,
      termLabel: "1 month",
      slotsNeeded: 2,
    });
  });

  it("is null for an ordinary booking and for a malformed marker, so nothing is badged by guess", () => {
    expect(packageOf({ package: null })).toBeNull();
    expect(packageOf({})).toBeNull();
    expect(packageOf({ package: "yes" })).toBeNull();
    expect(packageOf({ package: { kind: "doctor", slot_label: "x" } })).toBeNull();
    expect(packageOf({ package: { kind: "carer", slot_label: "  " } })).toBeNull();
  });

  it("falls back to a term label built from the months when the label is missing", () => {
    expect(packageOf({ package: { kind: "nurse", slot_label: "Nurse slot", term_months: 6 } })?.termLabel).toBe("6 months");
  });
});

describe("a package offer", () => {
  it("keeps the marker on the offer, and an ordinary offer has none", async () => {
    expect(toOffer(listed).package?.termLabel).toBe("1 month");
    expect(toOffer({ ...listed, package: null }).package).toBeUndefined();
    expect("package" in toOffer({ ...listed, package: null })).toBe(false);
  });

  it("reads as a package slot on the Bookings card: badge, term, the backend's sentence and the visit days", async () => {
    await render(<OfferCard offer={toOffer(listed)} onView={noop} onAccept={noop} onDecline={noop} />);
    expect(screen.getByText(PACKAGE_BADGE)).toBeTruthy();
    expect(screen.getByTestId("package-term")).toHaveTextContent("1 month");
    expect(screen.getByTestId("offer-package")).toHaveTextContent("Carer slot, month 1 of 1 (2 carers needed)");
    expect(screen.getByTestId("offer-series")).toHaveTextContent("22 visit days, 4 h each");
  });

  it("shows nothing package-like on an ordinary offer", async () => {
    await render(<OfferCard offer={toOffer({ ...listed, package: null })} onView={noop} onAccept={noop} onDecline={noop} />);
    expect(screen.queryByText(PACKAGE_BADGE)).toBeNull();
    expect(screen.queryByTestId("offer-package")).toBeNull();
  });

  it("carries the badge on the Home offer too", async () => {
    const view = mapHome(home, Date.now());
    const offer = view.offers[0];
    expect(offer.package?.slotLabel).toBe("Carer slot, month 1 of 1 (2 carers needed)");
    await render(<JobRequestCard offer={offer} busy={false} onView={noop} onAccept={noop} onDecline={noop} />);
    expect(screen.getByText(PACKAGE_BADGE)).toBeTruthy();
    expect(screen.getByTestId("offer-package")).toHaveTextContent("Carer slot, month 1 of 1 (2 carers needed)");
  });
});

describe("an accepted package job", () => {
  it("has the same badge and the sentence on its Bookings card, and the pay is the month's, not a session", async () => {
    await render(<AssignedCard booking={accepted} onView={noop} onStart={noop} />);
    expect(screen.getByText(PACKAGE_BADGE)).toBeTruthy();
    expect(screen.getByTestId("booking-package")).toHaveTextContent("Carer slot, month 1 of 1 (2 carers needed)");
    expect(screen.getByTestId("booking-price")).toHaveTextContent("₦68,000.00 for this month's visits");
    expect(screen.queryByText(/min session/)).toBeNull();
  });

  it("an ordinary booking keeps the session wording", async () => {
    expect(sessionLine({ caregiver_earning: 16000, duration_minutes: 90 })).toBe("₦16,000.00 (90 min session)");
    expect(sessionLine({ caregiver_earning: 16000, duration_minutes: 90, package: null })).toBe("₦16,000.00 (90 min session)");
  });

  it("Home's upcoming visit carries the badge when the backend marks it", () => {
    const view = mapHome(home, Date.now());
    const marked = [...view.upcomingVisits, ...view.todayVisits].filter((v) => v.package);
    expect(marked.length).toBeGreaterThan(0);
    expect(marked[0].package?.termLabel).toBe("1 month");
  });
});

describe("the notification list", () => {
  it("names a package offer as one, with the backend's sentence, and keeps an ordinary offer's title", () => {
    const view = notificationView(notification);
    expect(view.title).toBe("Care package slot request");
    expect(view.detail.startsWith("Carer slot, month 1 of 1 (2 carers needed) • ")).toBe(true);
    expect(view.state).toBe("open");
    const plain = notificationView({ ...notification, booking: { ...notification.booking, package: null } });
    expect(plain.title).toBe("Caregiver visit request");
    expect(plain.detail).not.toContain("Carer slot");
  });
});
