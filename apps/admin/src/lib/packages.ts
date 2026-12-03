/**
 * Care packages in the console (backend care-packages slices 2, 3, 4b). Wire types come from the generated schema; money is
 * integer kobo and is formatted with `formatNaira` only at the edge.
 *
 * Permissions: orders and staffing need `bookings.read` (there is no `packages.read`); the catalogue and the pay weights need
 * `pricing.read` (Super Admin, Operations, Finance; ADM2-03), so Support, the Clinical Reviewer and the Read-only Analyst
 * never see what a provider kind is paid; every catalogue or pay-weight write needs
 * `pricing.write` (checked on the page, and again by the backend); assigning a caregiver to a slot is the existing booking
 * assign action and needs `bookings.assign`; cancelling a place nobody took (or the whole package when every place is empty)
 * needs `bookings.cancel` and an audited reason. An order keeps the price and pay shares it was sold with: a catalogue edit
 * reaches the next quote and the next order only.
 */
import type { Schemas } from "@oakly/api-client";
import type { QueryClient } from "@tanstack/react-query";

import { ApiError, getApi, unwrap } from "@/lib/api";
import { formatNaira } from "@/lib/format";

export type OrderRow = Schemas["AdminOrderRow"];
export type OrderDetail = Schemas["AdminOrderDetail"];
export type OrderSlot = Schemas["AdminSlotOut"];
export type StaffingItem = Schemas["StaffingQueueItem"];
export type Catalogue = Schemas["CatalogueAdminOut"];
export type PlanItem = Schemas["PlanAdminOut"];
export type AddonItem = Schemas["AddonAdminOut"];
export type TaskItem = Schemas["TaskAdminOut"];
export type ConditionItem = Schemas["ConditionAdminOut"];
export type DiscountTier = Schemas["DiscountTierOut"];
export type DiscountsItem = Schemas["DiscountsAdminOut"];
export type PayWeight = Schemas["PayWeightOut"];
export type PlanShare = Schemas["PlanShareOut"];
export type PayItem = Schemas["PayWeightsAdminOut"];
export type Unfilled = Schemas["UnfilledOut"];
export type UnfilledPosition = Schemas["UnfilledPositionOut"];

export const PACKAGES_READ = ["bookings.read"];
export const PACKAGES_PRICING_READ = ["pricing.read"];
export const PACKAGES_WRITE = "pricing.write";
export const SLOT_ASSIGN = "bookings.assign";
export const PLACE_CANCEL = "bookings.cancel";

export const PACKAGES_KEY = ["packages"] as const;
export const CATALOGUE_KEY = [...PACKAGES_KEY, "catalogue"] as const;
export const ORDERS_KEY = [...PACKAGES_KEY, "orders"] as const;
export const STAFFING_KEY = [...PACKAGES_KEY, "staffing"] as const;

export const FAMILY_LABELS: Record<string, string> = { carer: "Carers", nurse: "Nurses", combo: "Combo (nurses and carers)" };
export const TIER_LABELS: Record<string, string> = { basic: "Basic", gold: "Gold", premium: "Premium" };
export const KIND_LABELS: Record<string, string> = {
  carer: "Carer",
  nurse: "Nurse",
  nutritionist: "Nutritionist / Dietitian",
  physiotherapist: "Physiotherapist",
  doctor: "Doctor",
};
export const FAMILIES = ["carer", "nurse", "combo"] as const;

export const ORDER_STATUSES = ["pending_payment", "active", "completed", "cancelled", "expired"] as const;
export const ORDER_PAYMENT_STATUSES = ["pending", "paid", "failed"] as const;
export const STAFFING_STATUSES = ["unfilled", "replacing", "open"] as const;
/** The staffing queue's `overdue` filter: the unfilled alert fired (nobody took a month-1 place within the grace days), or not. */
export const OVERDUE_FILTERS = [
  { value: "", label: "All" },
  { value: "true", label: "Overdue only" },
  { value: "false", label: "Not overdue" },
] as const;
export const ORDERS_PAGE_SIZE = 25;

export const STAFFING_LABELS: Record<string, string> = {
  unstaffed: "Nobody has accepted yet.",
  partial: "Some positions have a caregiver.",
  full: "Every position has a caregiver.",
};
export const SLOT_STATUS_HINT: Record<string, string> = {
  unfilled: "Dispatch found nobody. Assign a caregiver by hand.",
  replacing: "The caregiver dropped out. A replacement is being found.",
  open: "Being offered to caregivers now.",
  filled: "A caregiver has accepted.",
  done: "The month's visits are finished.",
  void: "Cancelled with the order, or the place was cancelled.",
};

/** Why a place (or the whole package) can't be cancelled under the unfilled rule, as the backend's `blocked_code` says. */
export const UNFILLED_BLOCKED: Record<string, string> = {
  slot_filled: "A caregiver took it",
  option_not_open: "Not yet: the option opens later",
  last_position: "The only place left: only the whole package can be cancelled",
  refund_in_progress: "Another refund of this order is being reviewed",
  already_cancelled: "Already cancelled",
  order_cancelled: "The order is cancelled",
  order_not_running: "The order is not running",
};
/** A slot an admin can still put a caregiver on. */
export const ASSIGNABLE_SLOT_STATUSES = ["unfilled", "open", "replacing"];

export function planName(family: string, tier: string): string {
  return `${FAMILY_LABELS[family] ?? family} ${TIER_LABELS[tier] ?? tier}`;
}

export function providerLabel(kind: string, ordinal: number): string {
  return `${KIND_LABELS[kind] ?? kind} ${ordinal}`;
}

// ---- reads ----

export async function fetchCatalogue() {
  return unwrap(await getApi().GET("/api/v1/admin/packages/catalogue"));
}

export interface OrdersQuery {
  status?: string;
  payment_status?: string;
  refund_required?: boolean;
  q?: string;
  offset?: number;
}

export async function fetchOrders(query: OrdersQuery) {
  return unwrap(
    await getApi().GET("/api/v1/admin/packages/orders", {
      params: {
        query: {
          status: (query.status || undefined) as never,
          payment_status: (query.payment_status || undefined) as never,
          refund_required: query.refund_required || undefined,
          q: query.q?.trim() || undefined,
          limit: ORDERS_PAGE_SIZE,
          offset: query.offset ?? 0,
        },
      },
    }),
  );
}

export async function fetchOrder(id: string) {
  return unwrap(await getApi().GET("/api/v1/admin/packages/orders/{order_id}", { params: { path: { order_id: id } } }));
}

export async function fetchStaffingQueue(query: { status?: string; overdue?: boolean; offset?: number }) {
  return unwrap(
    await getApi().GET("/api/v1/admin/packages/staffing-queue", {
      params: { query: { status: (query.status || undefined) as never, overdue: query.overdue, limit: ORDERS_PAGE_SIZE, offset: query.offset ?? 0 } },
    }),
  );
}

/** The month-1 places of an order under the unfilled rule: days waited, the alert, the patient's cancel option and its refund. */
export async function fetchUnfilled(orderId: string): Promise<Unfilled> {
  return unwrap(await getApi().GET("/api/v1/admin/packages/orders/{order_id}/unfilled-slots", { params: { path: { order_id: orderId } } }));
}

/**
 * Is the order worth reading the unfilled places for? A running paid order whose term moved, or where a place was alerted (nobody
 * took it within the grace days) or cancelled. Before the alert there is nothing an admin can do here that the queue does not show.
 */
export function mayHaveUnfilledPlaces(o: Pick<OrderDetail, "status" | "payment_status" | "cancellation" | "extension_days" | "slots">): boolean {
  if (o.status !== "active" || o.payment_status !== "paid" || o.cancellation) return false;
  return o.extension_days > 0 || o.slots.some((s) => s.unstaffed_alerted_at || s.position_cancelled_at);
}

/**
 * The answer of an admin cancel (untyped in the spec). A place: the refund it raised and the refreshed places. The whole package:
 * the order as the detail page reads it, with its `cancellation`.
 */
export interface UnfilledCancelResult {
  outcome: string;
  refund_id?: string | null;
  suggested_refund_kobo?: number;
  unfilled?: Unfilled;
  order?: OrderDetail;
}

/** Cancels a place nobody ever took, for the patient (`bookings.cancel`, audited). The refund request is raised as staff. */
export async function cancelUnfilledPlace(orderId: string, slotId: string, reason: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/packages/orders/{order_id}/slots/{slot_id}/cancel", {
      params: { path: { order_id: orderId, slot_id: slotId } },
      body: { reason },
    }),
  ) as UnfilledCancelResult;
}

/** Cancels the whole package because nobody ever took any place (`bookings.cancel`, audited). */
export async function cancelUnfilledOrder(orderId: string, reason: string) {
  return unwrap(
    await getApi().POST("/api/v1/admin/packages/orders/{order_id}/cancel-unfilled", { params: { path: { order_id: orderId } }, body: { reason } }),
  ) as UnfilledCancelResult;
}

// ---- writes (each sends the `version` it was shown) ----

export const putPlan = async (p: PlanItem, body: Schemas["PlanWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/plans/{plan_id}", { params: { path: { plan_id: p.id } }, body }));
export const putAddon = async (code: string, body: Schemas["AddonWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/addons/{code}", { params: { path: { code } }, body }));
export const putDiscounts = async (body: Schemas["DiscountsWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/discounts", { body }));
export const putTask = async (code: string, body: Schemas["TaskWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/tasks/{code}", { params: { path: { code } }, body }));
export const putCondition = async (code: string, body: Schemas["ConditionWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/conditions/{code}", { params: { path: { code } }, body }));
export const putPayWeights = async (body: Schemas["PayWeightsWrite"]) =>
  unwrap(await getApi().PUT("/api/v1/admin/packages/pay-weights", { body }));
export const previewPayWeights = async (weights: Record<string, string>) =>
  unwrap(await getApi().POST("/api/v1/admin/packages/pay-weights/preview", { body: { weights } }));

export async function invalidateCatalogue(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: CATALOGUE_KEY });
}

export async function invalidatePackages(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: PACKAGES_KEY });
}

// ---- errors ----

export type CatalogueErrorKind = "stale" | "refused" | "invalid" | "forbidden" | "missing" | "other";

/**
 * The backend answers a refused edit in three shapes: `{code, message}` (a rule, and the 409 `stale_version`), a pydantic
 * LIST (a malformed body) and a plain string (403, 401). Turn each into a sentence for the admin; a stale version also says
 * the page must reload.
 */
export function mapCatalogueError(err: unknown): { kind: CatalogueErrorKind; message: string } {
  if (!(err instanceof ApiError)) return { kind: "other", message: "That didn't go through. Try again." };
  const body = err.body as { detail?: unknown } | undefined;
  const detail = body?.detail;
  if (err.status === 409 && detail && typeof detail === "object" && (detail as { code?: string }).code === "stale_version") {
    return {
      kind: "stale",
      message: "Someone else changed this after you opened it. The page has been reloaded with their version. Check the numbers and make your change again.",
    };
  }
  if (err.status === 403) return { kind: "forbidden", message: "You don't have permission to change this. Changing prices needs pricing.write." };
  if (err.status === 404) return { kind: "missing", message: "This item no longer exists. Reload the page." };
  if (detail && typeof detail === "object" && !Array.isArray(detail) && typeof (detail as { message?: unknown }).message === "string") {
    return { kind: "refused", message: (detail as { message: string }).message };
  }
  if (Array.isArray(detail)) {
    return { kind: "invalid", message: "Some of what you typed isn't allowed. Check the highlighted fields and the reason (at least 3 letters)." };
  }
  return { kind: "other", message: "That didn't go through. Try again." };
}

// ---- money and number helpers ----

/** "180,000" or "180000.50" naira typed by an admin to integer kobo; null when it isn't a positive amount of at most 2 decimals. */
export function nairaTextToKobo(text: string, allowZero = false): number | null {
  const clean = text.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const kobo = Math.round(Number(clean) * 100);
  if (!Number.isSafeInteger(kobo)) return null;
  return kobo > 0 || (allowZero && kobo === 0) ? kobo : null;
}

/** Kobo to the plain naira number an input shows: 17000000 -> "170000", 17050000 -> "170500", 17000050 -> "170000.5". */
export function koboToInput(kobo: number): string {
  return String(kobo / 100);
}

/** A weight as the admin types it: more than 0, at most 100, up to 3 decimals. Returns the canonical string or null. */
export function parseWeight(text: string): string | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return null;
  const n = Number(t);
  if (!(n > 0 && n <= 100)) return null;
  return n.toFixed(3);
}

export interface ChangeRow {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

export function changeRow(key: string, label: string, before: string, after: string): ChangeRow {
  return { key, label, before, after, changed: before !== after };
}

export function priceRow(label: string, beforeKobo: number, afterKobo: number): ChangeRow {
  return changeRow(label, label, `${formatNaira(beforeKobo)} a month`, `${formatNaira(afterKobo)} a month`);
}

/** The pay terms snapshotted on an order, as the backend writes them (`pay_terms` is an untyped object in the schema). */
export interface PayTerms {
  cut_percent: number;
  weights: Record<string, string>;
  monthly: {
    package_kobo: number;
    pool_kobo: number;
    platform_kobo: number;
    units: { unit: string; kind: string; ordinal: number; weight: string; provider_pay_kobo: number }[];
  };
  addon_visits: { code: string; visit_kind: string; monthly_price_kobo: number; provider_pay_kobo: number }[];
}

export function readPayTerms(raw: unknown): PayTerms | null {
  const t = raw as Partial<PayTerms> | null;
  if (!t || typeof t.cut_percent !== "number" || !t.monthly || !Array.isArray(t.monthly.units)) return null;
  return { addon_visits: [], weights: {}, ...t } as PayTerms;
}

/**
 * The month's split as the order page states it, so the two figures add up to the price exactly. Each position's pay is
 * rounded to the kobo, so the positions can sum to a hair under the pool (₦175,999.98 of a ₦176,000 pool); the providers'
 * share shown is what the positions are actually paid, and Oakly keeps the rest of the price.
 */
export function payTermsSplit(terms: PayTerms): { priceKobo: number; providersKobo: number; oaklyKobo: number } {
  const priceKobo = terms.monthly.package_kobo;
  const providersKobo = terms.monthly.units.reduce((sum, u) => sum + u.provider_pay_kobo, 0);
  return { priceKobo, providersKobo, oaklyKobo: priceKobo - providersKobo };
}
