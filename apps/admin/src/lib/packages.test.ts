import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { visibleNav } from "@/lib/nav";
import { koboToInput, mapCatalogueError, nairaTextToKobo, parseWeight, planName, readPayTerms } from "@/lib/packages";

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

describe("planName and navigation", () => {
  it("names a plan the way the console says it", () => {
    expect(planName("combo", "gold")).toBe("Combo (nurses and carers) Gold");
    expect(planName("carer", "basic")).toBe("Carers Basic");
  });

  it("shows the Packages group to anyone who can read bookings, and to nobody else", () => {
    const labels = (permissions: string[]) => visibleNav(permissions).find((g) => g.label === "Packages")?.items.map((i) => i.label);
    expect(labels(["bookings.read"])).toEqual(["Package orders", "Package staffing", "Package catalogue", "Provider pay weights"]);
    expect(labels(["dashboard.read"])).toBeUndefined();
  });
});
