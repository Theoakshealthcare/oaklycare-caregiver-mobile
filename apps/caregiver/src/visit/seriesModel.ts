/**
 * Recurring visits ("a package slot": one booking, one caregiver, many visit days). Pure logic.
 *
 * The backend mirrors the CURRENT visit day onto the booking itself (status, scheduled_date, visit code, arrival stamps), so the
 * visit steps work unchanged; these helpers only read the extra `visit_day` and `recurrence` objects a recurring booking
 * carries (both are null for an ordinary booking, which then behaves exactly as before). Backend guide:
 * `fe-integration-guide-recurring-visits.md`.
 */

export interface VisitDayInfo {
  /** 1-based number of the current day (the last one when the series is finished). */
  dayIndex: number;
  startsAt: string;
  endsAt: string;
  status: string;
  daysTotal: number;
  daysCompleted: number;
  daysRemaining: number;
  daysMissed: number;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** The `visit_day` of a booking (or home visit), or null for an ordinary booking or a malformed value. */
export function visitDayOf(source: { visit_day?: unknown } | null | undefined): VisitDayInfo | null {
  const raw = source?.visit_day;
  if (!raw || typeof raw !== "object") return null;
  const day = raw as Record<string, unknown>;
  if (typeof day.day_index !== "number" || typeof day.starts_at !== "string" || typeof day.ends_at !== "string") return null;
  return {
    dayIndex: day.day_index,
    startsAt: day.starts_at,
    endsAt: day.ends_at,
    status: typeof day.status === "string" ? day.status : "scheduled",
    daysTotal: num(day.days_total),
    daysCompleted: num(day.days_completed),
    daysRemaining: num(day.days_remaining),
    daysMissed: num(day.days_missed),
  };
}

/** What an offer says about a series: how many visit days and how long each is. Null for an ordinary offer. */
export interface SeriesOffer {
  visitDays: number;
  minutesPerDay: number;
  startDate: string | null;
  endDate: string | null;
}

export function seriesOfferOf(recurrence: unknown): SeriesOffer | null {
  if (!recurrence || typeof recurrence !== "object") return null;
  const r = recurrence as Record<string, unknown>;
  const visitDays = num(r.visit_days);
  if (visitDays <= 0) return null;
  return {
    visitDays,
    minutesPerDay: num(r.minutes_per_day),
    startDate: typeof r.start_date === "string" ? r.start_date : null,
    endDate: typeof r.end_date === "string" ? r.end_date : null,
  };
}

/** "Day 3 of 30". */
export function dayLabel(day: VisitDayInfo): string {
  return day.daysTotal > 0 ? `Day ${day.dayIndex} of ${day.daysTotal}` : `Day ${day.dayIndex}`;
}

/** The same words with non-breaking spaces, so a narrow card never leaves "6" alone on a line after "Day 2 of" (L-3). */
export function unbreakable(text: string): string {
  return text.replace(/ /g, "\u00A0");
}

/** "2 of 30 days done". */
export function progressLabel(day: VisitDayInfo): string {
  return `${day.daysCompleted} of ${day.daysTotal} days done`;
}

/** "30 visit days, 4 h each": what the caregiver agrees to by accepting the whole series. */
export function seriesOfferLine(series: SeriesOffer): string {
  const hours = series.minutesPerDay / 60;
  const each = hours > 0 ? `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h each` : null;
  return [`${series.visitDays} visit day${series.visitDays === 1 ? "" : "s"}`, each].filter(Boolean).join(", ");
}

/** CG-O: what accepting a series offer commits the carer to (a package offer has its own line, `PACKAGE_COMMITMENT`). */
export function seriesCommitment(series: SeriesOffer): string {
  return series.visitDays === 1 ? "Accepting commits you to this visit day." : `Accepting commits you to all ${series.visitDays} visit days.`;
}

/**
 * The `visit_day` to send with an action: the day the app is showing. A staleness guard, never a way to pick another day:
 * if the series moved on, the server answers 409 `visit_day_not_current` and changes nothing. Undefined for an ordinary booking.
 */
export function visitDayParam(source: { visit_day?: unknown } | null | undefined): number | undefined {
  return visitDayOf(source)?.dayIndex;
}

/** True when the series has no day left after the one just completed (the booking came back `completed`). */
export function seriesFinished(status: string | null): boolean {
  return status === "completed";
}

/** The copy of the page shown after a day that is NOT the last: the pay is credited once, when the series closes. */
export function dayDoneCopy(day: VisitDayInfo): { title: string; body: string } {
  return {
    title: `Day ${day.daysCompleted} of ${day.daysTotal} done`,
    body: "Thank you. Your pay for this booking is credited once, when its last visit day is finished.",
  };
}
