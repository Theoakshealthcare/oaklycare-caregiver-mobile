import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { formatNaira } from "@/lib/format";
import { visibleNav } from "@/lib/nav";
import { koboToInput, mapCatalogueError, nairaTextToKobo, parseWeight, payTermsSplit, planName, readPayTerms } from "@/lib/packages";

describe("nairaTextToKobo", () => {
  it.each([
    ["180000", 18_000_000],
    ["₦180,000", 18_000_000],
    ["180000.5", 18_000_050],
    ["0.01", 1],
  ])("reads %s as %i kobo", (text, kobo) => expect(nairaTextToKobo(text)).toBe(kobo));

  it.each(["", "abc", "17000O", "-5", "1.234", "1e5", "0", "12 000.00x"])("refuses %j", (text) => {
    expect(nairaTextToKobo(text)).toBeNull();
  });

  it("allows zero only when asked (a discount of nothing)", () => {
    expect(nairaTextToKobo("0")).toBeNull();
    expect(nairaTextToKobo("0", true)).toBe(0);
  });

  it("shows kobo back as the naira an input holds", () => {
    expect(koboToInput(17_000_000)).toBe("170000");
    expect(koboToInput(17_000_050)).toBe("170000.5");
  });
});

describe("parseWeight", () => {
  it.each([["1", "1.000"], ["1.5", "1.500"], ["0.001", "0.001"], ["100", "100.000"], [" 2.25 ", "2.250"]])("reads %j as %s", (text, out) => {
    expect(parseWeight(text)).toBe(out);
  });
  it.each(["", "0", "0.0", "-1", "100.001", "1.2345", "abc", "1,5"])("refuses %j", (text) => expect(parseWeight(text)).toBeNull());
});

describe("mapCatalogueError", () => {
  const err = (status: number, body: unknown) => new ApiError("x", status, body);

  it("tells a stale version apart and says the page was reloaded", () => {
    const m = mapCatalogueError(err(409, { detail: { code: "stale_version", message: "Somebody changed this", current_version: "abc" } }));
    expect(m.kind).toBe("stale");
    expect(m.message).toMatch(/Someone else changed this/);
    expect(m.message).toMatch(/reloaded/);
  });

  it("shows a rule's own message as written", () => {
    const m = mapCatalogueError(err(422, { detail: { code: "price_order", message: "Carers Gold must cost more than Carers Basic (₦170,000 a month)." } }));
    expect(m).toEqual({ kind: "refused", message: "Carers Gold must cost more than Carers Basic (₦170,000 a month)." });
  });

  it("turns pydantic's list into a plain sentence, never its raw text", () => {
    const m = mapCatalogueError(err(422, { detail: [{ type: "int_type", loc: ["body", "monthly_price_kobo"], msg: "Input should be a valid integer" }] }));
    expect(m.kind).toBe("invalid");
    expect(m.message).not.toMatch(/int_type|Input should/);
  });

  it("explains a refused role, a missing item and an unknown failure", () => {
    expect(mapCatalogueError(err(403, { detail: "Access denied. Missing permission: pricing.write" })).kind).toBe("forbidden");
    expect(mapCatalogueError(err(404, { detail: { code: "not_found", message: "Plan not found." } })).kind).toBe("missing");
    expect(mapCatalogueError(new Error("boom")).kind).toBe("other");
    expect(mapCatalogueError(err(500, { detail: "oops" })).kind).toBe("other");
  });
});

describe("readPayTerms", () => {
  it("reads the snapshot an order carries and refuses anything else", () => {
    expect(readPayTerms({ cut_percent: 20, weights: {}, monthly: { package_kobo: 1, pool_kobo: 1, platform_kobo: 0, units: [] } })?.cut_percent).toBe(20);
    expect(readPayTerms({})).toBeNull();
    expect(readPayTerms(null)).toBeNull();
  });
});

describe("payTermsSplit", () => {
  it("states a ₦220,000 month so the providers' share and Oakly's keep add up to the price exactly", () => {
    // 20% cut: a ₦176,000 pool, but the three positions round down to ₦175,999.98 between them.
    const terms = readPayTerms({
      cut_percent: 20,
      weights: {},
      monthly: {
        package_kobo: 22_000_000,
        pool_kobo: 17_600_000,
        platform_kobo: 4_400_002,
        units: [
          { unit: "slot", kind: "nurse", ordinal: 1, weight: "1.000", provider_pay_kobo: 5_866_666 },
          { unit: "slot", kind: "nurse", ordinal: 2, weight: "1.000", provider_pay_kobo: 5_866_666 },
          { unit: "slot", kind: "carer", ordinal: 1, weight: "1.000", provider_pay_kobo: 5_866_666 },
        ],
      },
    });
    const split = payTermsSplit(terms!);
    expect(split).toEqual({ priceKobo: 22_000_000, providersKobo: 17_599_998, oaklyKobo: 4_400_002 });
    expect(split.providersKobo + split.oaklyKobo).toBe(split.priceKobo);
    expect([formatNaira(split.providersKobo), formatNaira(split.oaklyKobo), formatNaira(split.priceKobo)]).toEqual([
      "₦175,999.98",
      "₦44,000.02",
      "₦220,000",
    ]);
  });
});

describe("planName and navigation", () => {
  it("names a plan the way the console says it", () => {
    expect(planName("combo", "gold")).toBe("Combo (nurses and carers) Gold");
    expect(planName("carer", "basic")).toBe("Carers Basic");
  });

  it("shows orders and staffing to anyone who can read bookings; the catalogue and pay weights need pricing.read (ADM2-03)", () => {
    const labels = (permissions: string[]) => visibleNav(permissions).find((g) => g.label === "Packages")?.items.map((i) => i.label);
    // Support, Clinical Reviewer, Read-only Analyst: bookings.read without pricing.read.
    expect(labels(["bookings.read"])).toEqual(["Package orders", "Package staffing"]);
    // Super Admin, Operations, Finance hold both.
    expect(labels(["bookings.read", "pricing.read"])).toEqual([
      "Package orders",
      "Package staffing",
      "Package catalogue",
      "Provider pay weights",
    ]);
    expect(labels(["dashboard.read"])).toBeUndefined();
  });
});
