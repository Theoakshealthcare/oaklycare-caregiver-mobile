/**
 * A clinician's review of a client's FallGuard tier (backend `docs/fe-integration-guide-fallguard-override.md`; the captured
 * bodies are in `test-utils/captures/fallguard-override/`). The OpenAPI types these bodies as free objects, so they are parsed by
 * hand. Health data: kept in memory only, never logged.
 */
import { ApiError } from "@/src/api/errors";

export type Tier = "LOW" | "INTERMEDIATE" | "HIGH";
export const TIERS: readonly Tier[] = ["LOW", "INTERMEDIATE", "HIGH"];
export const TIER_STYLES: Record<Tier, { label: string; color: string }> = {
  LOW: { label: "Low risk", color: "#1E7B34" },
  INTERMEDIATE: { label: "Intermediate risk", color: "#B45F06" },
  HIGH: { label: "High risk", color: "#C0392B" },
};

export const NOTE_MAX_DEFAULT = 500;

/** The first thing missing for this caregiver, from `GET /fallguard/clinician/me`. */
export interface ClinicianState {
  eligible: boolean;
  reason: string | null;
  /** Plain wording for the screen when `eligible` is false. */
  message: string | null;
}

export interface ReviewRow {
  id: string;
  tier: Tier;
  previousTier: Tier;
  reasonCode: string;
  reason: string;
  note: string;
  clinicianName: string | null;
  clinicianRole: string;
  createdAt: string;
  current: boolean;
}

export interface ReasonChoice {
  code: string;
  label: string;
}

export interface ClientResult {
  assessmentId: string;
  patientName: string;
  assessedAt: string;
  canOverride: boolean;
  originalTier: Tier | null;
  shownTier: Tier | null;
  /** The lowest tier a review may set: the floor the safety check set. */
  lowestAllowedTier: Tier | null;
  urgent: boolean;
  provisional: boolean;
  /**
   * The server's Part B score, for the clinician only (SP-07, owner 2026-12-02: the patient sees the level and sentence, never a
   * number). Null when the result carries none (an under-60 result, an older server). Never worked out on the phone.
   */
  score: number | null;
  why: string[];
  reviews: ReviewRow[];
  reasons: ReasonChoice[];
  noteMax: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const tierOf = (v: unknown): Tier | null => (typeof v === "string" && (TIERS as readonly string[]).includes(v) ? (v as Tier) : null);

export class ContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractError";
  }
}

export function parseClinicianState(raw: unknown): ClinicianState {
  if (!isRecord(raw) || typeof raw.eligible !== "boolean") throw new ContractError("Not a clinician state");
  return { eligible: raw.eligible, reason: typeof raw.reason === "string" ? raw.reason : null, message: typeof raw.message === "string" ? raw.message : null };
}

function parseReview(raw: unknown): ReviewRow | null {
  if (!isRecord(raw)) return null;
  const tier = tierOf(raw.tier);
  const previous = tierOf(raw.previous_tier);
  if (!tier || !previous || typeof raw.id !== "string") return null;
  const clinician = isRecord(raw.clinician) ? raw.clinician : {};
  return {
    id: raw.id,
    tier,
    previousTier: previous,
    reasonCode: str(raw.reason_code),
    reason: str(raw.reason),
    note: str(raw.note),
    clinicianName: typeof clinician.name === "string" ? clinician.name : null,
    clinicianRole: str(clinician.role),
    createdAt: str(raw.created_at),
    current: raw.current === true,
  };
}

/** `GET /fallguard/clinician/patients/{id}/latest`. A tier that is not LOW, INTERMEDIATE or HIGH is never guessed: it is a contract error. */
export function parseClientResult(raw: unknown): ClientResult {
  if (!isRecord(raw) || typeof raw.assessment_id !== "string") throw new ContractError("Not a result");
  const original = raw.original_tier === null ? null : tierOf(raw.original_tier);
  const shown = raw.shown_tier === null ? null : tierOf(raw.shown_tier);
  if (raw.can_override === true && (!original || !shown)) throw new ContractError("A result you can review has no valid tier");
  const patient = isRecord(raw.patient) ? raw.patient : {};
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.flatMap((r) => (isRecord(r) && typeof r.code === "string" && typeof r.label === "string" ? [{ code: r.code, label: r.label }] : []))
    : [];
  return {
    assessmentId: raw.assessment_id,
    patientName: str(patient.name, "Your client"),
    assessedAt: str(raw.assessed_at),
    canOverride: raw.can_override === true,
    originalTier: original,
    shownTier: shown,
    lowestAllowedTier: tierOf(raw.lowest_allowed_tier),
    urgent: raw.urgent === true,
    provisional: raw.provisional === true,
    score: typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : null,
    why: Array.isArray(raw.why) ? raw.why.filter((l): l is string => typeof l === "string") : [],
    reviews: Array.isArray(raw.overrides) ? raw.overrides.flatMap((o) => parseReview(o) ?? []) : [],
    reasons,
    noteMax: typeof raw.note_max_chars === "number" ? raw.note_max_chars : NOTE_MAX_DEFAULT,
  };
}

/** The tiers a review may set: not below the floor, not the one already shown. */
export function choosableTiers(result: ClientResult): Tier[] {
  const floor = result.lowestAllowedTier ? TIERS.indexOf(result.lowestAllowedTier) : 0;
  return TIERS.filter((t, i) => i >= floor && t !== result.shownTier);
}

/** True when a review could set at least one other level (a client at the safety floor and already at the top has nothing to change). */
export const canChangeLevel = (result: ClientResult): boolean => result.canOverride && choosableTiers(result).length > 0;

export interface ReviewDraft {
  tier: Tier | null;
  reasonCode: string | null;
  note: string;
}

export const EMPTY_DRAFT: ReviewDraft = { tier: null, reasonCode: null, note: "" };

/** Why the form cannot be sent yet, in plain words, or null when it can. */
export function draftProblem(draft: ReviewDraft, noteMax: number): string | null {
  if (!draft.tier) return "Choose the new risk level.";
  if (!draft.reasonCode) return "Choose a reason.";
  if (!draft.note.trim()) return "Write a short note saying why.";
  if (draft.note.trim().length > noteMax) return `The note can be at most ${noteMax} characters.`;
  return null;
}

/** What to say for each refusal of `GET .../latest` and `POST .../override`, keyed by the server's `detail.code`. Plain words. */
const REFUSALS: Record<string, string> = {
  fallguard_patient_not_available: "You can only open the result of a client you have a visit booked with in the next two days.",
  fallguard_consent_required: "This client has not agreed to share their FallGuard result with clinicians, so you cannot open it.",
  fallguard_no_assessment: "This client has not done a FallGuard check yet.",
  fallguard_override_below_gate: "The safety check does not allow a level that low for this client. Choose a higher level.",
  fallguard_override_no_change: "That is already the level shown. Choose a different one.",
  fallguard_not_latest: "This client has a newer result. Go back and open it again.",
  fallguard_not_overridable: "This result has no risk level to review.",
  fallguard_note_required: "Write a short note saying why.",
  fallguard_note_too_long: "Your note is too long. Please shorten it.",
  fallguard_override_rate_limited: "You have sent a lot of reviews in the last hour. Please try again later.",
  idempotency_key_reused: "Something went wrong sending this review. Go back and try again.",
};

export const REFUSAL_FALLBACK = "We could not complete this. Please try again.";

/** `detail.code` of an API error, or null. */
export function refusalCode(error: unknown): string | null {
  if (!(error instanceof ApiError) || !isRecord(error.body)) return null;
  const detail = (error.body as { detail?: unknown }).detail;
  return isRecord(detail) && typeof detail.code === "string" ? detail.code : null;
}

/** Plain wording for an error from either call. The server's own `message` is used for "not eligible" (it says what is missing). */
export function refusalMessage(error: unknown): string | null {
  const code = refusalCode(error);
  if (!code || !(error instanceof ApiError)) return null;
  if (code === "fallguard_clinician_not_eligible") {
    const detail = (error.body as { detail: { message?: unknown } }).detail;
    return typeof detail.message === "string" ? detail.message : REFUSAL_FALLBACK;
  }
  return REFUSALS[code] ?? null;
}

export const ROLE_LABEL: Record<string, string> = { nurse: "Nurse", doctor: "Doctor", physiotherapist: "Physiotherapist" };

/** One plain sentence saying what a review changed. */
export function changeLine(from: Tier, to: Tier): string {
  return `${TIER_STYLES[from].label} to ${TIER_STYLES[to].label.toLowerCase()}`;
}

/** The words of the confirmation, before anything is sent. */
export function confirmCopy(clientName: string, from: Tier, to: Tier): { title: string; body: string; notice: string } {
  return {
    title: "Change this risk level?",
    body: `You are changing ${clientName}'s FallGuard result from ${TIER_STYLES[from].label.toLowerCase()} to ${TIER_STYLES[to].label.toLowerCase()}.`,
    notice: "Your client will be told that a clinician reviewed their result. They will see the new level but not your note. A review cannot be deleted, only replaced by a newer one.",
  };
}
