import type { Schemas } from "@oakly/api-client";

import { ApiError, FALLBACK_MESSAGE, messageForError } from "@/src/api/errors";
import { formatNaira } from "@/src/domain/format";

/**
 * Care packages: what the patient browses and prices before paying. Every number and every sentence about a package comes
 * from the backend (`GET /packages/catalogue`, `POST /packages/quote`); the app never works out a family or a price.
 * The types are the generated ones, so a renamed field breaks the build.
 */
export type PackageCatalogue = Schemas["CatalogueOut"];
export type PackageQuote = Schemas["QuoteOut"];
export type PackageOption = Schemas["QuoteOptionOut"];
export type PackagePlan = Schemas["PlanOut"];
export type PackagePrice = Schemas["app__schemas__care_package__PriceOut"];
export type PackageAddon = Schemas["AddonOut"];
export type TermDiscount = Schemas["TermDiscountOut"];
export type MonthlyVisit = Schemas["MonthlyVisitOut"];

export type Tier = "basic" | "gold" | "premium";

/** What the patient has chosen so far. It lives across the questionnaire and the plans screen, in memory only. */
export interface PackageDraft {
  /** "Who are you booking for?" (the PDF's list; sent as `booking_for` when the order is made). */
  forWhom: string;
  taskCodes: string[];
  conditionCodes: string[];
  tier: Tier | null;
  termMonths: number;
  addonCodes: string[];
}

export const EMPTY_PACKAGE_DRAFT: PackageDraft = { forWhom: "", taskCodes: [], conditionCodes: [], tier: null, termMonths: 1, addonCodes: [] };

/** "Who are you booking for?" exactly as the Care Services Document lists it (step 1 of its questionnaire). */
export const PACKAGE_RELATIONS: { value: string; label: string }[] = [
  "Myself",
  "Father",
  "Mother",
  "Grandfather",
  "Grandmother",
  "Uncle",
  "Husband",
  "Wife",
  "Son",
  "Daughter",
  "Father-in-law",
  "Mother-in-law",
  "A Male friend",
  "A female friend",
].map((label) => ({ value: label, label }));

/** The terms the app suggests (the backend takes any whole number from 1 to `max_term_months`). */
export const SUGGESTED_TERMS = [1, 3, 6, 9, 12];

export const termChoices = (maxTermMonths: number): number[] => SUGGESTED_TERMS.filter((m) => m <= maxTermMonths);

export const termLabel = (months: number): string => `${months} ${months === 1 ? "month" : "months"}`;

/** Kobo to "₦170,000". Kobo are whole numbers; the naira sign and thousands commas are the app's usual money text. */
export const formatKobo = (kobo: number): string => formatNaira(kobo / 100);

/** Ticks a code on or off, keeping the order the person ticked them in. */
export const toggleCode = (codes: readonly string[], code: string): string[] => (codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);

/** The upfront discount that applies to a term: the tier with the largest `min_months` not above it (none: 0). */
export function discountForTerm(discounts: readonly TermDiscount[], months: number): number {
  return discounts.filter((d) => d.min_months <= months).reduce((best, d) => Math.max(best, d.discount_kobo), 0);
}

/** The next discount the patient would reach by paying for more months, or null at the top. */
export function nextDiscount(discounts: readonly TermDiscount[], months: number): TermDiscount | null {
  const ahead = discounts.filter((d) => d.min_months > months).sort((a, b) => a.min_months - b.min_months);
  return ahead[0] ?? null;
}

/** "Save ₦5,000" for a term that earns a discount, else null. Read from the catalogue, never typed here. */
export function termSavingText(discounts: readonly TermDiscount[], months: number): string | null {
  const kobo = discountForTerm(discounts, months);
  return kobo > 0 ? `Save ${formatKobo(kobo)}` : null;
}

/** "Pay 3 months upfront and save ₦5,000" for the next step up, or null when the patient already has the biggest discount. */
export function termNudge(discounts: readonly TermDiscount[], months: number): string | null {
  const next = nextDiscount(discounts, months);
  return next ? `Pay ${termLabel(next.min_months)} upfront and save ${formatKobo(next.discount_kobo)}.` : null;
}

/** The add-ons the family may buy (the nurse visit is for the Carers package only). */
export const addonsFor = (addons: readonly PackageAddon[], family: string): PackageAddon[] => addons.filter((a) => a.families.includes(family));

/** "Nutritionist / Dietitian": the label of a visit kind, else the code made readable. */
export function visitKindLabel(catalogue: Pick<PackageCatalogue, "visit_kinds">, kind: string): string {
  return catalogue.visit_kinds.find((k) => k.kind === kind)?.label ?? kind.replace(/_/g, " ");
}

/** "Nutritionist / Dietitian or Physiotherapist". */
export function visitKindsText(catalogue: Pick<PackageCatalogue, "visit_kinds">, kinds: readonly string[]): string {
  return kinds.map((k) => visitKindLabel(catalogue, k)).join(" or ");
}

/**
 * The sentence about specialist visits under a plan: nothing for a plan with none; for an either/or visit (Gold) it says the
 * patient picks one at checkout, never both; otherwise that Oakly arranges them (there is no calendar to book in).
 */
export function specialistNote(plan: PackagePlan, catalogue: Pick<PackageCatalogue, "visit_kinds">): string | null {
  if (plan.monthly_visits.length === 0) return null;
  const either = plan.monthly_visits.find((v) => v.choose_one);
  if (either) return `You choose one specialist visit at checkout: ${visitKindsText(catalogue, either.kinds)}. Oakly arranges the visit for you.`;
  return "Oakly arranges your specialist visits for you.";
}

const hoursText = (minutes: number): string => {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} ${hours === 1 ? "hour" : "hours"}` : `${minutes} minutes`;
};

/**
 * "About 4 hours a weekday (to be confirmed)": what one carer or nurse does each day. The hours and the pattern are the
 * backend's (`visit_minutes`, `visit_pattern`); while `schedule_confirmed` is false they are the owner's provisional figure and
 * are said to be so. Null when the plan has no provider slots. The price is monthly, so no hourly rate is ever shown.
 */
export function hoursLine(plan: PackagePlan, scheduleConfirmed: boolean): string | null {
  const texts = Array.from(new Set(plan.providers.map((p) => `${hoursText(p.visit_minutes)} ${p.visit_pattern === "daily" ? "a day" : "a weekday"}`)));
  if (texts.length === 0) return null;
  return scheduleConfirmed ? `${texts.join(" and ")}` : `About ${texts.join(" and ")} (to be confirmed)`;
}

/** The body of `POST /packages/quote` for what the patient has chosen. `tier` is left out until one is picked. */
export function quoteBody(draft: PackageDraft): Schemas["QuoteIn"] {
  return {
    task_codes: draft.taskCodes,
    condition_codes: draft.conditionCodes,
    term_months: draft.termMonths,
    addon_codes: draft.addonCodes,
    ...(draft.tier ? { tier: draft.tier } : {}),
  };
}

/** The questionnaire is complete enough to price: someone to care for, and at least one task. */
export const canQuote = (draft: PackageDraft): boolean => draft.forWhom !== "" && draft.taskCodes.length > 0;

/** "2 tasks", "1 task". */
export const countText = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The codes a quote refuses because the app's lists have gone out of date: the person must start the questionnaire again. */
const STALE_CODES = ["unknown_task", "unknown_condition", "unknown_addon", "tier_unavailable"];

export const isStaleSelection = (error: unknown): boolean => error instanceof ApiError && error.code !== null && STALE_CODES.includes(error.code);

/**
 * The sentence for a failed quote. The backend's own `message` is plain English and is shown as it is; the two cases where it
 * would not help are rewritten: a list the app holds that is no longer on sale, and a malformed request (a bug in the app,
 * whose FastAPI text means nothing to a patient).
 */
export function packageErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (isStaleSelection(error)) return "Something you chose is no longer on offer. Please go back and choose again.";
    const detail = error.body && typeof error.body === "object" ? (error.body as { detail?: unknown }).detail : undefined;
    if (Array.isArray(detail)) return FALLBACK_MESSAGE;
  }
  return messageForError(error);
}
