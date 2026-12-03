import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { CATALOG, NO_PRICE_DETAIL, SUPERSEDED_DETAIL, V1, V2 } from "@/test/price-fixtures";

import {
  type PriceDraft,
  changeRows,
  draftFrom,
  draftToBody,
  effectiveMultiplier,
  isPricedIn,
  mapPriceError,
  parseNumber,
  pricePerHour,
  validBaseFee,
  validMultiplier,
  validPercent,
  validSurge,
  validateDraft,
} from "./prices";
import { visibleNav } from "./nav";

const draft = (patch: Partial<PriceDraft> = {}): PriceDraft => ({ ...draftFrom(V2), ...patch });

describe("field validation mirrors the backend rules", () => {
  it("base fee: 0.01 to 1,000,000, at most 2 decimals", () => {
    expect(validBaseFee("5000")).toBeNull();
    expect(validBaseFee("5,000.50")).toBeNull();
    expect(validBaseFee("0.01")).toBeNull();
    expect(validBaseFee("1000000")).toBeNull();
    expect(validBaseFee("")).toMatch(/Enter the base fee/);
    expect(validBaseFee("0")).toMatch(/at least 0.01/);
    expect(validBaseFee("0.001")).toMatch(/2 decimal places/);
    expect(validBaseFee("12.345")).toMatch(/2 decimal places/);
    expect(validBaseFee("1000000.01")).toMatch(/at most 1,000,000/);
    expect(validBaseFee("-5")).toMatch(/Enter a number/);
    expect(validBaseFee("abc")).toMatch(/Enter a number/);
    expect(validBaseFee("1e3")).toMatch(/Enter a number/);
  });

  it("percent fields: 0 to 100", () => {
    expect(validPercent("0", "x")).toBeNull();
    expect(validPercent("100", "x")).toBeNull();
    expect(validPercent("12.5", "x")).toBeNull();
    expect(validPercent("100.1", "x")).toMatch(/at most 100/);
    expect(validPercent("-1", "x")).toMatch(/Enter a number/);
    expect(validPercent("", "the discount")).toMatch(/the discount/);
  });

  it("surge multiplier: 1 to 5", () => {
    expect(validSurge("1")).toBeNull();
    expect(validSurge("5")).toBeNull();
    expect(validSurge("0.9")).toMatch(/from 1 to 5/);
    expect(validSurge("5.01")).toMatch(/from 1 to 5/);
    expect(validSurge("")).toMatch(/Enter the surge/);
  });

  it("service multiplier: blank is allowed, otherwise above 0 and at most 10", () => {
    expect(validMultiplier("")).toBeNull();
    expect(validMultiplier("  ")).toBeNull();
    expect(validMultiplier("0.6")).toBeNull();
    expect(validMultiplier("10")).toBeNull();
    expect(validMultiplier("0")).toMatch(/above 0/);
    expect(validMultiplier("10.5")).toMatch(/at most 10/);
    expect(validMultiplier("150")).toMatch(/at most 10/);
    expect(validMultiplier("two")).toMatch(/Enter a number/);
  });

  it("parseNumber rejects signs, exponents and Infinity", () => {
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber(".5")).toBe(0.5);
    for (const bad of ["", "-1", "+1", "1e5", "Infinity", "NaN", "1.2.3", "1 000"]) expect(parseNumber(bad)).toBeNull();
  });

  it("an unused surge multiplier does not block the save, a used one does", () => {
    expect(validateDraft(draft({ surgeOn: false, surgeMultiplier: "abc" })).valid).toBe(true);
    const on = validateDraft(draft({ surgeOn: true, surgeMultiplier: "9" }));
    expect(on.valid).toBe(false);
    expect(on.errors.surgeMultiplier).toMatch(/from 1 to 5/);
  });

  it("collects every error and is valid only when there are none", () => {
    const bad = validateDraft(draft({ baseFee: "", discount: "101", multipliers: { ...draft().multipliers, doctor: "11" } }));
    expect(bad.valid).toBe(false);
    expect(bad.errors.baseFee).not.toBeNull();
    expect(bad.errors.discount).not.toBeNull();
    expect(bad.errors.multipliers.doctor).toMatch(/at most 10/);
    expect(validateDraft(draft()).valid).toBe(true);
  });
});

describe("request body", () => {
  it("round-trips the latest version and leaves blank multipliers out", () => {
    expect(draftToBody(draftFrom(V2))).toEqual({
      base_fee: 6500,
      platform_fee_percent: 10,
      multipliers: { nurse: 1, doctor: 2 },
      surge_pricing: true,
      surge_multiplier: 1.5,
      discount: 0,
    });
  });

  it("sends the placeholder multipliers the owner may enter, as numbers", () => {
    const d = draft({ multipliers: { nurse: "1.0", caregiver: "0.6", nutritionist: "1.5", physiotherapist: "2.0", doctor: "3.0" } });
    expect(draftToBody(d).multipliers).toEqual({ nurse: 1, caregiver: 0.6, nutritionist: 1.5, physiotherapist: 2, doctor: 3 });
  });

  it("starts empty when there is no version yet", () => {
    const d = draftFrom(null);
    expect(d.baseFee).toBe("");
    expect(d.discount).toBe("0");
    expect(validateDraft(d).valid).toBe(false);
  });
});

describe("price per hour", () => {
  it("is base fee times multiplier, to the kobo", () => {
    expect(pricePerHour(6500, 2)).toBe(13000);
    expect(pricePerHour(5000, 0.6)).toBe(3000);
    expect(pricePerHour(3333.33, 1.5)).toBe(5000);
    expect(pricePerHour(null, 2)).toBeNull();
    expect(pricePerHour(5000, null)).toBeNull();
  });

  it("a blank nurse is priced at 1.0 like the backend, a blank other service has no price", () => {
    expect(effectiveMultiplier("nurse", "")).toBe(1);
    expect(effectiveMultiplier("doctor", "")).toBeNull();
    expect(effectiveMultiplier("doctor", "3")).toBe(3);
    expect(effectiveMultiplier("doctor", "11")).toBeNull();
    expect(effectiveMultiplier("nurse", "11")).toBeNull();
  });

  it("isPricedIn follows the backend rule: a usable multiplier, or the nurse", () => {
    expect(isPricedIn(V2, "doctor")).toBe(true);
    expect(isPricedIn(V2, "caregiver")).toBe(false);
    expect(isPricedIn({ ...V2, multipliers: {} }, "nurse")).toBe(true);
    expect(isPricedIn(null, "nurse")).toBe(false);
  });
});

describe("changeRows (old vs new)", () => {
  it("lists every field and marks only the ones that move", () => {
    const body = { ...draftToBody(draftFrom(V2)), base_fee: 7000, multipliers: { nurse: 1, doctor: 3, caregiver: 0.6 } };
    const rows = Object.fromEntries(changeRows(V2, body).map((r) => [r.key, r]));
    expect(rows.base_fee).toMatchObject({ before: "₦6,500", after: "₦7,000", changed: true });
    expect(rows.platform?.changed).toBe(false);
    expect(rows["m-doctor"]).toMatchObject({ before: "2x (₦13,000 / hour)", after: "3x (₦21,000 / hour)", changed: true });
    expect(rows["m-caregiver"]).toMatchObject({ before: "No price", after: "0.6x (₦4,200 / hour)", changed: true });
    // The multiplier is the same but the base fee moved, so the nurse's hourly price moves too.
    expect(rows["m-nurse"]).toMatchObject({ before: "1x (₦6,500 / hour)", after: "1x (₦7,000 / hour)", changed: true });
    expect(rows["m-physiotherapist"]?.changed).toBe(false);
    expect(Object.keys(rows)).toHaveLength(9);
  });

  it("shows every line as new for the first version", () => {
    const rows = changeRows(null, draftToBody(draftFrom(V1)));
    expect(rows.find((r) => r.key === "base_fee")).toMatchObject({ before: "—", after: "₦5,000", changed: true });
  });

  it("reads a blank nurse multiplier as the 1x default, never 'No price (₦... / hour)' (ADM-17)", () => {
    const body = { ...draftToBody(draftFrom(V2)), base_fee: 5000, multipliers: {} };
    const nurse = changeRows(null, body).find((r) => r.key === "m-nurse");
    expect(nurse?.after).toBe("1x, the default (₦5,000 / hour)");
    expect(changeRows(null, body).find((r) => r.key === "m-doctor")?.after).toBe("No price");
  });
});

describe("mapPriceError: the backend's real error shapes", () => {
  const api = (status: number, body: unknown) => new ApiError("x", status, body);

  it("403 names the missing permission (capture 138)", () => {
    const e = mapPriceError(api(403, { detail: "Access denied. Missing permission: pricing.write" }));
    expect(e.kind).toBe("forbidden");
    expect(e.message).toMatch(/pricing\.write permission/);
  });

  it("409 superseded (capture 147) and exists (capture 153) both mean reload", () => {
    for (const detail of [
      SUPERSEDED_DETAIL.detail,
      "Pricing already exists; use PUT on the latest version (35727fd8-5030-48d5-b98f-b11bcdcfbe14)",
    ]) {
      const e = mapPriceError(api(409, { detail }));
      expect(e.kind).toBe("superseded");
      expect(e.message).toMatch(/newer price list/);
      expect(e.message).not.toMatch(/35727fd8/);
    }
  });

  it("422 field errors become 'Field: message', every one of them (captures 140, 141)", () => {
    const e = mapPriceError(
      api(422, {
        detail: [
          { type: "greater_than_equal", loc: ["body", "base_fee"], msg: "Input should be greater than or equal to 0.01", input: -1 },
          { type: "less_than_equal", loc: ["body", "platform_fee_percent"], msg: "Input should be less than or equal to 100", input: 150 },
        ],
      }),
    );
    expect(e.message).toBe(
      "Base fee: Input should be greater than or equal to 0.01 Platform fee: Input should be less than or equal to 100",
    );
  });

  it("422 multiplier value error drops pydantic's prefix (capture 143)", () => {
    const e = mapPriceError(
      api(422, { detail: [{ type: "value_error", loc: ["body", "multipliers"], msg: "Value error, nurse: must be above 0 and at most 10" }] }),
    );
    expect(e.message).toBe("Multipliers: nurse: must be above 0 and at most 10");
  });

  it("422 missing reason (capture 139) and a body-level error (capture 905)", () => {
    expect(mapPriceError(api(422, { detail: [{ type: "missing", loc: ["body", "reason"], msg: "Field required" }] })).message).toBe(
      "Reason: Field required",
    );
    expect(
      mapPriceError(api(422, { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, step_minutes must be one of 15, 30, 60" }] }))
        .message,
    ).toBe("step_minutes must be one of 15, 30, 60");
  });

  it("422 service_has_no_price shows the server's own sentence (capture 903)", () => {
    const e = mapPriceError(api(422, NO_PRICE_DETAIL));
    expect(e.kind).toBe("no_price");
    expect(e.message).toBe("This service has no price yet. Set its multiplier in Pricing first, then enable it.");
  });

  it("404 and 401 and a non-API failure", () => {
    expect(mapPriceError(api(404, { detail: "Booking settings not found" })).message).toBe("Booking settings not found");
    expect(mapPriceError(api(401, { detail: "Not authenticated" })).kind).toBe("unauthorized");
    expect(mapPriceError(new TypeError("Network request failed")).message).toBe("Network request failed");
    expect(mapPriceError("weird").message).toMatch(/didn't go through/);
  });
});

describe("navigation permission", () => {
  const labels = (perms: string[]) => visibleNav(perms).flatMap((g) => g.items.map((i) => i.label));
  it("shows Prices under Money to bookings.read, and hides it without", () => {
    expect(labels(["bookings.read"])).toContain("Prices");
    const money = visibleNav(["bookings.read"]).find((g) => g.items.some((i) => i.label === "Prices"));
    expect(money?.label).toBe("Money");
    expect(labels(["payments.read", "dashboard.read"])).not.toContain("Prices");
    expect(labels([])).toHaveLength(0);
  });

  it("no longer lists the old unbuilt Pricing placeholder", () => {
    expect(visibleNav(["pricing.write"], true).flatMap((g) => g.items.map((i) => i.label))).not.toContain("Pricing");
  });
});

it("fixture catalogue matches the capture: only the nurse is bookable", () => {
  expect(CATALOG.filter((r) => r.bookable).map((r) => r.service_type)).toEqual(["nurse"]);
});
