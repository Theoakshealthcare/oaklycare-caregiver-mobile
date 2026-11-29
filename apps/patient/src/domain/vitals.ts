import type { Schemas } from "@oakly/api-client";

import type { IconName } from "@/src/components/ui/icon";

import { utcIso } from "./dates";
import { toFlag, type VitalFlag } from "./vitalStatus";

/**
 * The six vitals. The backend stores `vital_type` as free text, so these keys are the apps' shared vocabulary: the caregiver
 * app writes and reads the same ones (`sleep_duration`, not `sleep`), so a reading entered here shows up there and back.
 */
export type VitalKind = "heart_rate" | "blood_pressure" | "temperature" | "respiratory_rate" | "blood_glucose" | "sleep_duration";
export type VitalRange = "day" | "week" | "month";

export interface VitalMeta {
  kind: VitalKind;
  /** The name on the Vitals tiles (Figma: "Respiration Rate"). */
  label: string;
  /** The unit as it should read on screen (and as it is sent): `bpm`, `mmHg`, `°C`, `breaths/min`, `mg/dL`, `hrs`. */
  unit: string;
  icon: IconName;
  /** The title of the manual-entry sheet and the card on the monitoring page (Figma: "Respiratory Rate", "Sleep Pattern"). */
  title: string;
  /** The grey line under the sheet title. */
  sheetSubtitle: string;
  /** The sheet's button ("Update Heart Rate"). */
  button: string;
  /** The page title ("Heart Rate Monitoring"). */
  monitorTitle: string;
  /** The line under the tile name on the manual list ("Enter Heart Rate Manually"). */
  manualHint: string;
  /** The vital's own icon colour (a soft tint sits behind it). Never a health status: the rating is the server's `flag`. */
  tint: string;
}

export const VITALS: readonly VitalMeta[] = [
  {
    kind: "heart_rate",
    label: "Heart Rate",
    unit: "bpm",
    icon: "heart",
    title: "Heart Rate",
    sheetSubtitle: "Your Current Heart Rate",
    button: "Update Heart Rate",
    monitorTitle: "Heart Rate Monitoring",
    manualHint: "Enter Heart Rate Manually",
    tint: "#E85D4F",
  },
  {
    kind: "blood_pressure",
    label: "Blood Pressure",
    unit: "mmHg",
    icon: "pulse",
    title: "Blood Pressure",
    sheetSubtitle: "Enter Blood Pressure Readings",
    button: "Update Blood Pressure",
    monitorTitle: "Blood Pressure Monitoring",
    manualHint: "Enter Blood Pressure Manually",
    tint: "#E85D4F",
  },
  {
    kind: "temperature",
    label: "Temperature",
    unit: "°C",
    icon: "thermometer-outline",
    title: "Temperature",
    sheetSubtitle: "Enter your body temperature manually",
    button: "Update Temperature",
    monitorTitle: "Temperature Monitoring",
    manualHint: "Enter Temperature Manually",
    tint: "#3FA55B",
  },
  {
    kind: "respiratory_rate",
    label: "Respiration Rate",
    unit: "breaths/min",
    icon: "wind",
    title: "Respiratory Rate",
    sheetSubtitle: "Enter your Respiratory Rate Reading",
    button: "Update Respiratory Rate",
    monitorTitle: "Respiratory Rate Monitoring",
    manualHint: "Enter Respiration Rate Manually",
    tint: "#E85D4F",
  },
  {
    kind: "blood_glucose",
    label: "Blood Glucose",
    unit: "mg/dL",
    icon: "water-outline",
    title: "Blood Glucose",
    sheetSubtitle: "Enter Blood Glucose Readings",
    button: "Update Blood Glucose",
    monitorTitle: "Blood Glucose Monitoring",
    manualHint: "Enter Blood Glucose Manually",
    tint: "#E85D4F",
  },
  {
    kind: "sleep_duration",
    label: "Sleep Duration",
    unit: "hrs",
    icon: "moon-outline",
    title: "Sleep Pattern",
    sheetSubtitle: "Enter your sleep duration and wake-up time.",
    button: "Update Sleep Pattern",
    monitorTitle: "Sleep Duration Monitoring",
    manualHint: "Enter Sleep Duration Manually",
    tint: "#E8A23C",
  },
];

export const vitalMeta = (kind: VitalKind): VitalMeta => VITALS.find((v) => v.kind === kind) ?? VITALS[0];

/** When a glucose reading was taken. Stored in the reading's `notes` as the caregiver app does: RBS random, FBS fasting, PP after a meal. */
export type GlucoseContext = "RBS" | "FBS" | "PP";
export const GLUCOSE_CONTEXTS: readonly { value: GlucoseContext; label: string }[] = [
  { value: "RBS", label: "Random" },
  { value: "FBS", label: "Fasting" },
  { value: "PP", label: "After meal" },
];

export interface VitalReading {
  id: string;
  kind: VitalKind;
  /** The value, or the top (systolic) number for blood pressure; hours for sleep. */
  value: number;
  /** The bottom (diastolic) number, blood pressure only. */
  secondary?: number;
  /** The unit it was saved in (a temperature can be °C or °F, a glucose mg/dL or mmol/L). */
  unit: string;
  /** ISO with a zone. */
  recordedAt: string;
  glucoseContext?: GlucoseContext;
  /** The server's Normal / High / Low / Critical rating; null for sleep and for a reading it could not rate (nothing is drawn). */
  flag: VitalFlag | null;
  /** Sleep only, "22:30" / "06:30", when the entry recorded them. */
  sleepStart?: string;
  sleepWake?: string;
}

/** "128/80" for blood pressure, else the number. */
export function readingText(reading: Pick<VitalReading, "value" | "secondary">): string {
  return reading.secondary !== undefined ? `${reading.value}/${reading.secondary}` : String(reading.value);
}

// --- units ----------------------------------------------------------------------------------------------------------

/** mg/dL per mmol/L of glucose. */
const MGDL_PER_MMOL = 18.016;

/** The same measurement in another unit (temperature, glucose); a value in a unit that needs no change comes back as it was. */
export function convertUnit(kind: VitalKind, value: number, from: string, to: string): number {
  if (from === to) return value;
  if (kind === "temperature") return from === "°F" ? Math.round(((value - 32) * 50) / 9) / 10 : Math.round((value * 9) / 5 * 10 + 320) / 10;
  if (kind === "blood_glucose") return from === "mmol/L" ? Math.round(value * MGDL_PER_MMOL) : Math.round((value / MGDL_PER_MMOL) * 10) / 10;
  return value;
}

// --- what the backend sends ---------------------------------------------------------------------------------

type ApiVital = Schemas["PatientVitalResponse"];
const KINDS: readonly string[] = VITALS.map((v) => v.kind);
const GLUCOSE_VALUES: readonly string[] = GLUCOSE_CONTEXTS.map((g) => g.value);
const NUMBER = /^\d+(?:\.\d+)?$/;
const SLEEP_NOTE = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/;

/**
 * One backend row to a reading, or null for a row the app cannot show: another type (the server accepts any text, a captured
 * `banana` included) or a value that is not a number. Blood pressure is stored as `"120/80"`.
 */
export function toReading(row: ApiVital): VitalReading | null {
  if (!KINDS.includes(row.vital_type)) return null;
  const kind = row.vital_type as VitalKind;
  const base = { id: row.id, kind, unit: row.unit?.trim() || vitalMeta(kind).unit, recordedAt: utcIso(row.recorded_at), flag: toFlag(row.flag) };
  const text = row.value.trim();
  if (kind === "blood_pressure") {
    const parts = text.split("/").map((p) => p.trim());
    if (parts.length !== 2 || !parts.every((p) => NUMBER.test(p))) return null;
    return { ...base, value: Number(parts[0]), secondary: Number(parts[1]) };
  }
  if (!NUMBER.test(text)) return null;
  const reading: VitalReading = { ...base, value: Number(text) };
  if (kind === "blood_glucose" && row.notes && GLUCOSE_VALUES.includes(row.notes)) reading.glucoseContext = row.notes as GlucoseContext;
  if (kind === "sleep_duration" && row.notes) {
    const match = SLEEP_NOTE.exec(row.notes);
    if (match) Object.assign(reading, { sleepStart: match[1], sleepWake: match[2] });
  }
  return reading;
}

// --- AI notes -----------------------------------------------------------------------------------------------------------

/** What the server writes when its AI call failed; not a note, never shown as one (the same rule as the FallGuard summary). */
const INSIGHTS_FAILED = /^unable to analy[sz]e/i;

const sentence = (item: unknown): string => {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    for (const key of ["text", "description", "message", "recommendation", "concern"]) if (typeof o[key] === "string") return (o[key] as string).trim();
  }
  return "";
};

/**
 * The sentences of `GET /vitals/{id}/insights`, in the order the server's AI gave them: the summary, then each concern, then each
 * recommendation. The shape is not in the API schema (an AI writes it), so anything that is not a sentence is skipped, and an
 * answer that is only the "Unable to analyze" stand-in gives none.
 */
export function toInsights(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  const o = raw as Record<string, unknown>;
  const summary = sentence(o.summary);
  const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(sentence).filter(Boolean) : []);
  return [...(summary && !INSIGHTS_FAILED.test(summary) ? [summary] : []), ...list(o.concerns), ...list(o.recommendations)];
}
