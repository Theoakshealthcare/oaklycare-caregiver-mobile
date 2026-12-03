import { ApiError, messageForError } from "../src/api/errors";
import { toVisitView } from "../src/home/homeModel";
import { homeOfferToOffer } from "../src/services/booking.service";
import {
  dayDoneCopy,
  dayLabel,
  progressLabel,
  seriesFinished,
  seriesCommitment,
  seriesOfferLine,
  seriesOfferOf,
  unbreakable,
  visitDayOf,
  visitDayParam,
} from "../src/visit/seriesModel";

const DAY = {
  day_index: 3,
  day_date: "2030-01-03",
  starts_at: "2030-01-03T08:00:00",
  ends_at: "2030-01-03T12:00:00",
  status: "scheduled",
  days_total: 30,
  days_completed: 2,
  days_missed: 0,
  days_cancelled: 0,
  days_remaining: 28,
};

describe("a recurring booking's visit_day", () => {
  it("reads the current day and the counts", () => {
    expect(visitDayOf({ visit_day: DAY })).toEqual({
      dayIndex: 3,
      startsAt: "2030-01-03T08:00:00",
      endsAt: "2030-01-03T12:00:00",
      status: "scheduled",
      daysTotal: 30,
      daysCompleted: 2,
      daysRemaining: 28,
      daysMissed: 0,
    });
  });

  it.each([[null], [undefined], [{}], [{ day_index: "3" }], ["day"]])("is null for an ordinary or malformed booking (%p)", (value) => {
    expect(visitDayOf({ visit_day: value })).toBeNull();
    expect(visitDayOf(null)).toBeNull();
  });

  it("labels the day and the progress", () => {
    const day = visitDayOf({ visit_day: DAY })!;
    expect(dayLabel(day)).toBe("Day 3 of 30");
    expect(progressLabel(day)).toBe("2 of 30 days done");
    expect(dayLabel({ ...day, daysTotal: 0 })).toBe("Day 3");
  });

  it("sends the day the app shows as a staleness guard, and nothing for an ordinary booking", () => {
    expect(visitDayParam({ visit_day: DAY })).toBe(3);
    expect(visitDayParam({ visit_day: null })).toBeUndefined();
    expect(visitDayParam({})).toBeUndefined();
  });

  it("knows the series is finished only when the booking came back completed", () => {
    expect(seriesFinished("completed")).toBe(true);
    expect(seriesFinished("accepted")).toBe(false);
    expect(seriesFinished(null)).toBe(false);
  });

  it("says that pay is credited once at the end, after a day that is not the last", () => {
    const copy = dayDoneCopy(visitDayOf({ visit_day: { ...DAY, day_index: 3, days_completed: 2 } })!);
    expect(copy.title).toBe("Day 2 of 30 done");
    expect(copy.body).toMatch(/credited once/);
  });
});

describe("an offer for a whole series", () => {
  const recurrence = { pattern: "daily", start_date: "2030-01-01", end_date: "2030-01-30", minutes_per_day: 240, visit_days: 30 };

  it("shows how many days and how long each, so the caregiver knows what accepting commits to", () => {
    const series = seriesOfferOf(recurrence)!;
    expect(series).toEqual({ visitDays: 30, minutesPerDay: 240, startDate: "2030-01-01", endDate: "2030-01-30" });
    expect(seriesOfferLine(series)).toBe("30 visit days, 4 h each");
    expect(seriesOfferLine({ ...series, visitDays: 1, minutesPerDay: 90 })).toBe("1 visit day, 1.5 h each");
    // CG-O: the offer says what accepting commits the carer to.
    expect(seriesCommitment(series)).toBe("Accepting commits you to all 30 visit days.");
    expect(seriesCommitment({ ...series, visitDays: 1 })).toBe("Accepting commits you to this visit day.");
  });

  it("is null for an ordinary offer, and the home offer carries it when the booking is a series", () => {
    expect(seriesOfferOf(null)).toBeNull();
    expect(seriesOfferOf({ visit_days: 0 })).toBeNull();
    const base = {
      booking_id: "b-1", service_type: "nurse", scheduled_date: "2030-01-01T08:00:00", scheduled_end_date: "2030-01-01T12:00:00",
      duration_minutes: 240, duration_hours: 4, area: "Lagos", state: "Lagos", offered_at: "2030-01-01T00:00:00",
    };
    expect(homeOfferToOffer({ ...base, recurrence }).series?.visitDays).toBe(30);
    expect(homeOfferToOffer({ ...base, recurrence: null })).not.toHaveProperty("series");  // an ordinary offer is exactly what it was
  });
});

describe("the home visit card", () => {
  const visit = {
    id: "b-1", booking_code: "X", service_type: "nurse", status: "accepted", dispatch_state: "matched",
    scheduled_date: "2030-01-03T08:00:00", scheduled_end_date: "2030-01-03T12:00:00", duration_minutes: 240, duration_hours: 4,
    patient_name: "Placeholder Patient", patient_address: "1 Test Close", patient_city: "Lagos", patient_state: "Lagos",
  } as const;

  it("keeps \"Day 2 of 6\" on one line on a narrow phone: the home card joins its words with non-breaking spaces (L-3)", () => {
    expect(unbreakable("Day 2 of 6")).toBe("Day\u00A02\u00A0of\u00A06");
    expect(unbreakable("Day 2 of 6")).not.toContain(" ");
  });

  it("carries the day label for a series and null for an ordinary visit", () => {
    expect(toVisitView({ ...visit, recurrence: null, visit_day: DAY } as never).dayLabel).toBe("Day 3 of 30");
    expect(toVisitView({ ...visit, recurrence: null, visit_day: null } as never).dayLabel).toBeNull();
    expect(toVisitView(visit as never).dayLabel).toBeNull();
  });
});

describe("a recurring booking's refusals read as the guide's codes, never by sentence", () => {
  const coded = (code: string, message = "server wording that must not matter") =>
    messageForError(new ApiError(409, { detail: { code, message } }, "x"), "visit");

  it.each([
    ["visit_day_not_current", "Today's visit has changed. We've refreshed it."],
    ["visit_day_not_started_yet", "This visit day hasn't started yet. You can start it from an hour before."],
    ["visit_day_in_progress", "Finish today's visit first, or contact support if you can't continue."],
    ["visit_day_none_left", "This booking has no visit days left. We've refreshed it."],
    ["visit_day_not_in_progress", "This visit day isn't in progress, so it can't be completed yet."],
  ])("%s", (code, expected) => expect(coded(code)).toBe(expected));
});
