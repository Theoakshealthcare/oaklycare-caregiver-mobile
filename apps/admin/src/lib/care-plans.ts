/**
 * Care plans and their medicines, read only (backend `admin_care_plans.py`). The console never writes a plan: nurses and
 * caregivers do that in the caregiver app. Reading needs `careplans.read`; the backend audits every open of a plan and of its
 * medication record (the audit row holds field names, never the text), so neither is polled or refetched on focus.
 */
import type { Schemas } from "@oakly/api-client";

import { getApi, unwrap } from "@/lib/api";

export type CarePlanListItem = Schemas["AdminCarePlanListItem"];
export type CarePlan = Schemas["AdminCarePlanOut"];
export type Medication = Schemas["MedicationOut"];
export type MedicationRecord = Schemas["MedicationRecordOut"];
export type MedicationRevision = Schemas["MedicationRevisionOut"];
export type PlanGoal = Schemas["GoalOut"];
export type PlanTask = Schemas["app__schemas__care_plan__TaskOut"];

export const CARE_PLANS_READ = "careplans.read";
export const CARE_PLANS_KEY = ["care-plans"] as const;
export const PAGE_SIZE = 20;

export type PlanStatus = "active" | "completed" | "archived";
export const PLAN_STATUSES: PlanStatus[] = ["active", "completed", "archived"];

export interface CarePlanFilters {
  status: "" | PlanStatus;
  q: string;
}
export const EMPTY_FILTERS: CarePlanFilters = { status: "", q: "" };

export async function fetchCarePlans(filters: CarePlanFilters, offset: number) {
  return unwrap(
    await getApi().GET("/api/v1/admin/care-plans", {
      params: {
        query: { status: filters.status || undefined, q: filters.q.trim() || undefined, limit: PAGE_SIZE, offset },
      },
    }),
  );
}

export async function fetchCarePlan(id: string) {
  return unwrap(await getApi().GET("/api/v1/admin/care-plans/{plan_id}", { params: { path: { plan_id: id } } }));
}

export async function fetchMedicationRecord(id: string) {
  return unwrap(await getApi().GET("/api/v1/admin/care-plans/{plan_id}/medication-record", { params: { path: { plan_id: id } } }));
}

export const FREQUENCY_LABEL: Record<Medication["frequency"], string> = {
  once_daily: "Once daily",
  twice_daily: "Twice daily",
  three_times_daily: "Three times daily",
  four_times_daily: "Four times daily",
  weekly: "Weekly",
  as_needed: "As needed",
  other: "Other",
};

/** "500 mg · 1 tablet · oral": the strength, dose and route as they were written. Never calculated. */
export function doseLine(m: Pick<Medication, "strength" | "dose_amount" | "dose_unit" | "route">): string {
  const dose = [m.dose_amount, m.dose_unit].filter(Boolean).join(" ");
  return [m.strength, dose, m.route].filter(Boolean).join(" · ");
}

export const ACTION_LABEL: Record<MedicationRevision["action"], string> = { add: "Added", update: "Edited", stop: "Stopped" };

/** The fields a revision changed, as readable names ("dose_amount" -> "dose amount"). An add lists every field. */
export function changedFieldsLabel(r: Pick<MedicationRevision, "action" | "changed_fields">): string {
  if (r.action === "add") return "";
  return r.changed_fields.map((f) => f.replace(/_/g, " ")).join(", ");
}

export const RISK_TONE: Record<CarePlan["risk_level"], "neutral" | "warning" | "danger"> = {
  low: "neutral",
  medium: "warning",
  high: "danger",
};

/** The plan's last day, as the backend counts it (`start_date + duration_days - 1`, both days included): "2026-12-24". */
export function planLastDay(startDate: string, durationDays: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!m || !Number.isInteger(durationDays) || durationDays < 1) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + durationDays - 1));
  return d.toISOString().slice(0, 10);
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A task's days (1 = Monday .. 7 = Sunday) as "Every day" or "Mon, Wed, Fri". */
export function daysOfWeekLabel(days: number[]): string {
  const valid = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (valid.length === 7) return "Every day";
  return valid.map((d) => WEEKDAYS[d - 1]).join(", ");
}
