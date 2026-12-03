/**
 * The Prices screen (money > Prices). One DB row, `booking_settings`, holds every price; each save publishes a NEW
 * version (old rows are never edited, because quotes and bookings point at them). A service is bookable only when it is
 * enabled in the catalogue AND has a multiplier in the latest version (the nurse counts as priced at 1.0 with none).
 *
 * Permissions: the reads (`/booking-settings/`, `/booking-settings/latest`, `/admin/service-catalog`) need
 * `bookings.read` (so Support keeps this page read-only); every write needs `pricing.write`. `pricing.read` gates only the
 * package catalogue and the pay weights (ADM2-03), not these reads.
 * Validation below mirrors `BookingSettingsWrite` (backend app/schemas/booking_settings.py); the server stays the authority.
 */
import type { Schemas } from "@oakly/api-client";
import type { QueryClient } from "@tanstack/react-query";

import { ApiError, getApi, unwrap } from "@/lib/api";
import { formatNairaValue } from "@/lib/format";

export type PriceVersion = Schemas["BookingSettingsResponse"];
export type PriceWrite = Schemas["BookingSettingsWrite"];
export type CatalogRow = Schemas["ServiceCatalogOut"];

export const PRICES_READ = ["bookings.read"];
export const PRICES_WRITE = "pricing.write";

export const PRICES_KEY = ["prices"] as const;
export const PRICES_LATEST_KEY = [...PRICES_KEY, "latest"] as const;
export const PRICES_HISTORY_KEY = [...PRICES_KEY, "history"] as const;
export const PRICES_CATALOG_KEY = [...PRICES_KEY, "catalog"] as const;

export const SERVICE_TYPES = ["nurse", "doctor", "physiotherapist", "caregiver", "nutritionist"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const SERVICE_LABELS: Record<ServiceType, string> = {
  nurse: "Nurse",
  doctor: "Doctor",
  physiotherapist: "Physiotherapist",
  caregiver: "Caregiver",
  nutritionist: "Nutritionist",
};

/** Backend limits (BookingSettingsWrite). */
export const MIN_BASE_FEE = 0.01;
export const MAX_BASE_FEE = 1_000_000;
export const MAX_MULTIPLIER = 10;
export const MIN_SURGE = 1;
export const MAX_SURGE = 5;
/** Services priced at 1.0 while they have no multiplier (backend `UNCONFIGURED_PRICED_SERVICES`). */
export const DEFAULT_PRICED: readonly ServiceType[] = ["nurse"];
export const DEFAULT_MULTIPLIER = 1;

// ---- API ----

/** The newest version, or `null` when none has been published yet (the backend answers 404 then). */
export async function fetchLatestPrices(): Promise<PriceVersion | null> {
  const result = await getApi().GET("/api/v1/booking-settings/latest");
  if (result.response.status === 404) return null;
  return unwrap(result);
}

/** Every version, newest first. The backend does not page this list. */
export async function fetchPriceHistory() {
  return unwrap(await getApi().GET("/api/v1/booking-settings/"));
}

export async function fetchCatalog() {
  return unwrap(await getApi().GET("/api/v1/admin/service-catalog"));
}

/** Publish a new version: POST for the very first one, PUT on the latest (`supersedes`) after that. */
export async function publishPrices(body: PriceWrite, supersedes: string | null) {
  if (supersedes === null) return unwrap(await getApi().POST("/api/v1/booking-settings/", { body }));
  return unwrap(
    await getApi().PUT("/api/v1/booking-settings/{settings_id}", { params: { path: { settings_id: supersedes } }, body }),
  );
}

/** PUT replaces the whole catalogue row, so send the row as read with only `enabled` changed. */
export async function setServiceEnabled(row: CatalogRow, enabled: boolean, reason: string) {
  return unwrap(
    await getApi().PUT("/api/v1/admin/service-catalog/{service_type}", {
      params: { path: { service_type: row.service_type } },
      body: {
        enabled,
        display_name: row.display_name,
        mode: row.mode,
        min_minutes: row.min_minutes,
        step_minutes: row.step_minutes,
        max_minutes: row.max_minutes,
        sort_order: row.sort_order,
        reason,
      },
    }),
  );
}

export function invalidatePrices(client: QueryClient) {
  return client.invalidateQueries({ queryKey: PRICES_KEY });
}

// ---- The form ----

/** What the admin is typing, all as text so a half-typed number is never rewritten under them. */
export interface PriceDraft {
  baseFee: string;
  platformFeePercent: string;
  discount: string;
  surgeOn: boolean;
  surgeMultiplier: string;
  multipliers: Record<ServiceType, string>;
}

const text = (n: number | null | undefined, fallback = "") => (n === null || n === undefined ? fallback : String(n));

export function draftFrom(version: PriceVersion | null): PriceDraft {
  const stored = version?.multipliers ?? {};
  return {
    baseFee: text(version?.base_fee),
    platformFeePercent: text(version?.platform_fee_percent),
    discount: text(version?.discount, "0"),
    surgeOn: version?.surge_pricing ?? false,
    surgeMultiplier: text(version?.surge_multiplier, "1"),
    multipliers: Object.fromEntries(SERVICE_TYPES.map((s) => [s, text(stored[s])])) as Record<ServiceType, string>,
  };
}

/** A plain non-negative decimal ("5000", "5,000.50", ".5"); no signs, no exponent, no "Infinity". Null when it is not one. */
export function parseNumber(value: string): number | null {
  const t = value.trim().replace(/,/g, "");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function validBaseFee(value: string): string | null {
  const t = value.trim().replace(/,/g, "");
  if (t === "") return "Enter the base fee per hour.";
  const n = parseNumber(value);
  if (n === null) return "Enter a number, for example 5000 or 5000.50.";
  if (/\.\d{3,}/.test(t)) return "At most 2 decimal places (kobo).";
  if (n < MIN_BASE_FEE) return `Must be at least ${MIN_BASE_FEE}.`;
  if (n > MAX_BASE_FEE) return "Must be at most 1,000,000 naira per hour.";
  return null;
}

export function validPercent(value: string, label: string): string | null {
  if (value.trim() === "") return `Enter ${label}, from 0 to 100.`;
  const n = parseNumber(value);
  if (n === null) return "Enter a number from 0 to 100.";
  if (n > 100) return "Must be at most 100.";
  return null;
}

export function validSurge(value: string): string | null {
  if (value.trim() === "") return `Enter the surge multiplier, from ${MIN_SURGE} to ${MAX_SURGE}.`;
  const n = parseNumber(value);
  if (n === null) return `Enter a number from ${MIN_SURGE} to ${MAX_SURGE}.`;
  if (n < MIN_SURGE || n > MAX_SURGE) return `Must be from ${MIN_SURGE} to ${MAX_SURGE}.`;
  return null;
}

/** Blank is allowed: it means "no multiplier", so the service is unpriced (the nurse then sells at 1.0). */
export function validMultiplier(value: string): string | null {
  if (value.trim() === "") return null;
  const n = parseNumber(value);
  if (n === null) return "Enter a number, or leave it blank for no price.";
  if (n <= 0) return "Must be above 0.";
  if (n > MAX_MULTIPLIER) return `Must be at most ${MAX_MULTIPLIER}.`;
  return null;
}

export interface DraftErrors {
  baseFee: string | null;
  platformFeePercent: string | null;
  discount: string | null;
  surgeMultiplier: string | null;
  multipliers: Partial<Record<ServiceType, string>>;
}

export function validateDraft(draft: PriceDraft): { errors: DraftErrors; valid: boolean } {
  const multipliers: Partial<Record<ServiceType, string>> = {};
  for (const s of SERVICE_TYPES) {
    const err = validMultiplier(draft.multipliers[s]);
    if (err) multipliers[s] = err;
  }
  const errors: DraftErrors = {
    baseFee: validBaseFee(draft.baseFee),
    platformFeePercent: validPercent(draft.platformFeePercent, "the platform fee"),
    discount: validPercent(draft.discount, "the discount"),
    // With surge off the multiplier is not used: an untouched or odd value must not block the save.
    surgeMultiplier: draft.surgeOn ? validSurge(draft.surgeMultiplier) : null,
    multipliers,
  };
  const valid =
    !errors.baseFee &&
    !errors.platformFeePercent &&
    !errors.discount &&
    !errors.surgeMultiplier &&
    Object.keys(multipliers).length === 0;
  return { errors, valid };
}

/** The request body for a valid draft (without the reason). Blank multipliers are left out entirely. */
export function draftToBody(draft: PriceDraft): Omit<PriceWrite, "reason"> {
  const multipliers: Record<string, number> = {};
  for (const s of SERVICE_TYPES) {
    const n = draft.multipliers[s].trim() === "" ? null : parseNumber(draft.multipliers[s]);
    if (n !== null) multipliers[s] = n;
  }
  return {
    base_fee: parseNumber(draft.baseFee) ?? 0,
    platform_fee_percent: parseNumber(draft.platformFeePercent) ?? 0,
    multipliers,
    surge_pricing: draft.surgeOn,
    // With surge off the stored value is kept if it is a number; the server only reads it when surge is on.
    surge_multiplier: parseNumber(draft.surgeMultiplier) ?? 1,
    discount: parseNumber(draft.discount) ?? 0,
  };
}

// ---- Money shown next to each multiplier ----

/** The multiplier that applies to a service given what is typed: blank is "none", except the nurse falls back to 1.0. */
export function effectiveMultiplier(service: ServiceType, typed: string): number | null {
  const n = typed.trim() === "" ? null : parseNumber(typed);
  if (n !== null && n > 0 && n <= MAX_MULTIPLIER) return n;
  return DEFAULT_PRICED.includes(service) && typed.trim() === "" ? DEFAULT_MULTIPLIER : null;
}

/** Service fee for one hour (base fee x multiplier), in naira rounded to whole kobo; before surge, discount and platform fee. */
export function pricePerHour(baseFee: number | null, multiplier: number | null): number | null {
  if (baseFee === null || multiplier === null) return null;
  return Math.round(baseFee * multiplier * 100) / 100;
}

export function formatPerHour(naira: number | null): string {
  return naira === null ? "No price" : `${formatNairaValue(naira)} / hour`;
}

/** The same rule the backend uses: a multiplier in the version, or (nurse only) none at all. */
export function isPricedIn(version: PriceVersion | null, service: ServiceType): boolean {
  if (!version) return false;
  const v = version.multipliers?.[service];
  if (typeof v === "number" && v > 0 && v <= MAX_MULTIPLIER) return true;
  return DEFAULT_PRICED.includes(service);
}

// ---- Old vs new, for the confirm dialog ----

export interface ChangeRow {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

const naira = (n: number | null | undefined) => (n === null || n === undefined ? "—" : formatNairaValue(n));
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n}%`);
const mult = (n: number | null | undefined) => (n === null || n === undefined ? "No price" : `${n}x`);
/**
 * "2x (₦13,000 / hour)". A service with no price at all reads just "No price" (not "No price (No price)"), and a blank
 * multiplier that still has a price (the nurse, sold at 1.0) reads "1x, the default (₦5,000 / hour)".
 */
const multiplierCell = (m: number | null | undefined, perHour: number | null) => {
  const blank = m === null || m === undefined;
  if (perHour === null) return blank ? "No price" : `${mult(m)} (No price)`;
  return `${blank ? "1x, the default" : mult(m)} (${formatPerHour(perHour)})`;
};

/** Every field, old then new, so the admin sees the whole list they are about to publish and which lines move. */
export function changeRows(before: PriceVersion | null, after: Omit<PriceWrite, "reason">): ChangeRow[] {
  const row = (key: string, label: string, b: string, a: string): ChangeRow => ({ key, label, before: b, after: a, changed: b !== a });
  const rows: ChangeRow[] = [
    row("base_fee", "Base fee per hour", naira(before?.base_fee), naira(after.base_fee)),
    row("platform", "Platform fee", pct(before?.platform_fee_percent), pct(after.platform_fee_percent)),
    row("discount", "Discount", pct(before?.discount ?? (before ? 0 : null)), pct(after.discount)),
    row(
      "surge",
      "Surge pricing",
      before ? (before.surge_pricing ? `On, ${before.surge_multiplier ?? 1}x` : "Off") : "—",
      after.surge_pricing ? `On, ${after.surge_multiplier}x` : "Off",
    ),
  ];
  for (const s of SERVICE_TYPES) {
    const b = before?.multipliers?.[s];
    const a = after.multipliers?.[s];
    const beforePrice = before ? pricePerHour(before.base_fee, b ?? (DEFAULT_PRICED.includes(s) ? DEFAULT_MULTIPLIER : null)) : null;
    const afterPrice = pricePerHour(after.base_fee, a ?? (DEFAULT_PRICED.includes(s) ? DEFAULT_MULTIPLIER : null));
    rows.push({
      key: `m-${s}`,
      label: `${SERVICE_LABELS[s]} multiplier`,
      before: multiplierCell(b, beforePrice),
      after: multiplierCell(a, afterPrice),
      changed: b !== a || beforePrice !== afterPrice,
    });
  }
  return rows;
}

// ---- Errors ----

const FIELD_LABELS: Record<string, string> = {
  base_fee: "Base fee",
  platform_fee_percent: "Platform fee",
  multipliers: "Multipliers",
  surge_pricing: "Surge pricing",
  surge_multiplier: "Surge multiplier",
  discount: "Discount",
  reason: "Reason",
};

export type PriceErrorKind = "superseded" | "forbidden" | "unauthorized" | "no_price" | "other";

export interface PriceError {
  kind: PriceErrorKind;
  message: string;
}

const tidy = (msg: string) => msg.replace(/^Value error, /, "");

/**
 * The backend's real error shapes (captures 138-154, 900-915), turned into one sentence for the admin:
 *  - `{detail: "..."}` strings: 403 "Access denied. Missing permission: pricing.write", 404, 409 (superseded / exists);
 *  - `{detail: {code, message}}`: 422 `service_has_no_price`;
 *  - `{detail: [{loc, msg}, ...]}`: 422 field errors, shown as "Field: message", all of them.
 */
export function mapPriceError(error: unknown): PriceError {
  const status = error instanceof ApiError ? error.status : 0;
  const body = error instanceof ApiError ? error.body : undefined;
  const detail = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;

  if (status === 401) return { kind: "unauthorized", message: "Your session has ended. Sign in again, then retry." };
  if (status === 403) {
    const missing = typeof detail === "string" ? detail : "";
    return {
      kind: "forbidden",
      message: missing.includes("pricing.write")
        ? "You need the pricing.write permission to change prices. Ask a Super Admin."
        : missing || "You don't have permission to do that.",
    };
  }
  if (status === 409 && typeof detail === "string") {
    return {
      kind: "superseded",
      message:
        "Someone else published a newer price list. This page now shows it. Check the numbers and make your change again.",
    };
  }
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const d = detail as { code?: unknown; message?: unknown };
    const message = typeof d.message === "string" ? d.message : "That didn't go through. Try again.";
    return { kind: d.code === "service_has_no_price" ? "no_price" : "other", message };
  }
  if (Array.isArray(detail)) {
    const lines = detail
      .map((item) => {
        const it = item as { loc?: unknown[]; msg?: unknown };
        if (typeof it.msg !== "string") return null;
        const field = Array.isArray(it.loc) ? String(it.loc[it.loc.length - 1] ?? "") : "";
        const label = FIELD_LABELS[field];
        return label ? `${label}: ${tidy(it.msg)}` : tidy(it.msg);
      })
      .filter((l): l is string => l !== null);
    if (lines.length > 0) return { kind: "other", message: lines.join(" ") };
  }
  if (typeof detail === "string") return { kind: "other", message: detail };
  if (error instanceof Error && error.message) return { kind: "other", message: error.message };
  return { kind: "other", message: "That didn't go through. Try again." };
}
