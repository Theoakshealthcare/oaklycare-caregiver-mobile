import { ApiError } from "../src/api/errors";
import {
  addonsFor,
  canQuote,
  discountForTerm,
  EMPTY_PACKAGE_DRAFT,
  formatKobo,
  hoursLine,
  isStaleSelection,
  nextDiscount,
  PACKAGE_RELATIONS,
  packageErrorMessage,
  quoteBody,
  specialistNote,
  termChoices,
  termLabel,
  termNudge,
  termSavingText,
  toggleCode,
  visitKindsText,
  type PackageCatalogue,
  type PackageQuote,
} from "../src/domain/packages";
import { capture } from "../test-utils/captures";

const catalogue = capture("pk-001-catalogue").body as PackageCatalogue;
const planOf = (name: string) => catalogue.families.flatMap((f) => f.plans).find((p) => p.display_name === name)!;
const coded = (status: number, code: string, message: string) => new ApiError(status, { detail: { code, message } }, message);

describe("money", () => {
  it("shows kobo as naira with thousands commas", () => {
    expect(formatKobo(17_000_000)).toBe("₦170,000");
    expect(formatKobo(500_000)).toBe("₦5,000");
    expect(formatKobo(313_500_000)).toBe("₦3,135,000");
    expect(formatKobo(0)).toBe("₦0");
  });
});

describe("terms and the upfront discount (the real catalogue: 3 -> ₦5,000, 6 -> ₦10,000, 9 -> ₦15,000)", () => {
  const d = catalogue.term_discounts;
  it("takes the largest tier not above the term, at every boundary", () => {
    const got = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => discountForTerm(d, m));
    expect(got).toEqual([0, 0, 500_000, 500_000, 500_000, 1_000_000, 1_000_000, 1_000_000, 1_500_000, 1_500_000, 1_500_000, 1_500_000]);
  });
  it("names the saving only for a term that earns one", () => {
    expect(termSavingText(d, 1)).toBeNull();
    expect(termSavingText(d, 3)).toBe("Save ₦5,000");
    expect(termSavingText(d, 12)).toBe("Save ₦15,000");
  });
  it("nudges toward the next tier, and stops at the top", () => {
    expect(nextDiscount(d, 1)?.min_months).toBe(3);
    expect(termNudge(d, 1)).toBe("Pay 3 months upfront and save ₦5,000.");
    expect(termNudge(d, 4)).toBe("Pay 6 months upfront and save ₦10,000.");
    expect(termNudge(d, 9)).toBeNull();
  });
  it("offers 1, 3, 6, 9 and 12 months, never above the server's maximum", () => {
    expect(termChoices(catalogue.max_term_months)).toEqual([1, 3, 6, 9, 12]);
    expect(termChoices(6)).toEqual([1, 3, 6]);
    expect(termLabel(1)).toBe("1 month");
    expect(termLabel(6)).toBe("6 months");
  });
});

describe("add-ons", () => {
  it("offers the nurse visit to the Carers package only, and the doctor visit to every family", () => {
    expect(addonsFor(catalogue.addons, "carer").map((a) => a.code)).toEqual(["doctor_visit", "nurse_visit"]);
    expect(addonsFor(catalogue.addons, "nurse").map((a) => a.code)).toEqual(["doctor_visit"]);
    expect(addonsFor(catalogue.addons, "combo").map((a) => a.code)).toEqual(["doctor_visit"]);
  });
});

describe("what a plan says about its specialists and hours", () => {
  it("says nothing about specialists for a plan with none", () => {
    expect(specialistNote(planOf("Carers Basic"), catalogue)).toBeNull();
  });
  it("tells an either/or plan that the patient picks one at checkout, naming both with the PDF's merged label", () => {
    expect(specialistNote(planOf("Carers Gold"), catalogue)).toBe("You choose one specialist visit at checkout: Nutritionist / Dietitian or Physiotherapist. Oakly arranges the visit for you.");
  });
  it("does not offer a choice when every visit is included (Premium, and Combo Gold's single visit)", () => {
    expect(specialistNote(planOf("Carers Premium"), catalogue)).toBe("Oakly arranges your specialist visits for you.");
    expect(specialistNote(planOf("Combo Gold"), catalogue)).toBe("Oakly arranges your specialist visits for you.");
  });
  it("reads the hours from the plan and calls them provisional until the server confirms", () => {
    expect(hoursLine(planOf("Carers Basic"), false)).toBe("About 4 hours a weekday (to be confirmed)");
    expect(hoursLine(planOf("Carers Basic"), true)).toBe("4 hours a weekday");
    const daily = { ...planOf("Carers Basic"), providers: [{ kind: "carer", count: 2, visit_minutes: 90, visit_pattern: "daily", visit_days_per_month: 30 }] };
    expect(hoursLine(daily, true)).toBe("90 minutes a day");
    expect(hoursLine({ ...planOf("Carers Basic"), providers: [] }, true)).toBeNull();
  });
  it("labels visit kinds from the catalogue", () => {
    expect(visitKindsText(catalogue, ["nutritionist", "physiotherapist"])).toBe("Nutritionist / Dietitian or Physiotherapist");
    expect(visitKindsText(catalogue, ["doctor"])).toBe("Doctor");
  });
});

describe("the quote request", () => {
  it("never carries a provider category, and leaves the tier out until one is picked", () => {
    const body = quoteBody({ ...EMPTY_PACKAGE_DRAFT, forWhom: "Myself", taskCodes: ["laundry"], conditionCodes: ["stroke"] });
    expect(body).toEqual({ task_codes: ["laundry"], condition_codes: ["stroke"], term_months: 1, addon_codes: [] });
    expect(Object.keys(body)).not.toContain("tier");
    expect(JSON.stringify(body)).not.toMatch(/categor|provider/);
  });
  it("sends the tier, term and add-ons once chosen", () => {
    const body = quoteBody({ ...EMPTY_PACKAGE_DRAFT, taskCodes: ["laundry"], tier: "premium", termMonths: 6, addonCodes: ["doctor_visit", "nurse_visit"] });
    expect(body).toEqual({ task_codes: ["laundry"], condition_codes: [], term_months: 6, addon_codes: ["doctor_visit", "nurse_visit"], tier: "premium" });
  });
  it("needs someone to care for and at least one task before it can ask", () => {
    expect(canQuote(EMPTY_PACKAGE_DRAFT)).toBe(false);
    expect(canQuote({ ...EMPTY_PACKAGE_DRAFT, forWhom: "Myself" })).toBe(false);
    expect(canQuote({ ...EMPTY_PACKAGE_DRAFT, taskCodes: ["laundry"] })).toBe(false);
    expect(canQuote({ ...EMPTY_PACKAGE_DRAFT, forWhom: "Myself", taskCodes: ["laundry"] })).toBe(true);
  });
  it("ticks codes on and off", () => {
    expect(toggleCode(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleCode(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("the PDF's list of who the care is for", () => {
  it("is the Care Services Document's list, in its order", () => {
    expect(PACKAGE_RELATIONS.map((r) => r.label)).toEqual([
      "Myself", "Father", "Mother", "Grandfather", "Grandmother", "Uncle", "Husband", "Wife", "Son", "Daughter", "Father-in-law", "Mother-in-law", "A Male friend", "A female friend",
    ]);
  });
});

describe("error sentences", () => {
  it("shows the server's own plain sentence for an ordinary refusal", () => {
    const { body } = capture("pk-018-error-term-13");
    expect(packageErrorMessage(new ApiError(422, body, "x"))).toBe("term_months must be a whole number from 1 to 12");
    const nurse = capture("pk-015-error-nurse-addon-on-nurse-family").body;
    expect(packageErrorMessage(new ApiError(422, nurse, "x"))).toBe("Monthly nurse visit is not available with this package.");
  });
  it("sends the person back when a list the app holds is out of date", () => {
    const unknown = capture("pk-013-error-unknown-task").body;
    const err = new ApiError(422, unknown, "Unknown task: wizardry");
    expect(isStaleSelection(err)).toBe(true);
    expect(packageErrorMessage(err)).toBe("Something you chose is no longer on offer. Please go back and choose again.");
    for (const code of ["unknown_condition", "unknown_addon", "tier_unavailable"]) expect(isStaleSelection(coded(422, code, "m"))).toBe(true);
    expect(isStaleSelection(coded(422, "invalid_term", "m"))).toBe(false);
  });
  it("hides FastAPI's list-shaped validation text, which means nothing to a patient", () => {
    const { body } = capture("pk-020-error-body-validation");
    expect(packageErrorMessage(new ApiError(422, body, "x"))).toBe("Something went wrong. Please try again.");
  });
  it("says it cannot reach Oakly for a network failure", () => {
    expect(packageErrorMessage(new ApiError(0, null, "x"))).toMatch(/Can't reach Oakly/);
  });
});

describe("the captured quotes agree with the types the screens read", () => {
  it("a no-tier quote has options and a null selected", () => {
    const q = capture("pk-003-quote-carer-only").body as PackageQuote;
    expect(q.selected).toBeNull();
    expect(q.options.map((o) => o.plan.tier)).toEqual(["basic", "gold", "premium"]);
    expect(q.final_price_at_checkout).toBe(false);
  });
  it("the combo flags its price as final at checkout", () => {
    const q = capture("pk-005-quote-combo-special-condition").body as PackageQuote;
    expect(q.family).toBe("combo");
    expect(q.final_price_at_checkout).toBe(true);
  });
});
