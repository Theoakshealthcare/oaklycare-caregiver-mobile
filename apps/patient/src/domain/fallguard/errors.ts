import { ApiError, CLIENT_FAILURE_STATUS } from "@/src/api/errors";

import { BUNDLED_MESSAGES } from "./bundled";
import { FgContractError } from "./result";

/**
 * What to do about a failed `POST /fallguard/submit` (`backend/docs/fe-integration-guide-patient-fallguard.md` section 3.4):
 *  - `safety`: nothing was scored (503 SCORING_UNAVAILABLE, a 5xx, no connection, a timeout, an answer the app cannot read).
 *    Show the safety screen (SR-5) with the emergency details and Retry, never a tier, and keep the draft.
 *  - `wait`: 429, 10 submissions per hour.
 *  - `item`: a 422 that names one item: go to it and say what is wrong.
 *  - `dob`: the date of birth is missing, in the future, or not a date.
 *  - `reload`: an item id the server does not know (the questionnaire changed under the person): reload it, start again.
 *  - `message`: any other 422 or 4xx: say the server's sentence.
 *  - `consent`: 403 `fallguard_consent_required` (no active SERVICE consent at the current text: never given, withdrawn, or the text
 *    changed). Show the consent screen (S4); the answers stay on the screen and in the draft.
 *  - `signin`: 401.
 */
export type SubmitFailure =
  | { kind: "safety" }
  | { kind: "wait"; message: string }
  | { kind: "item"; itemId: string; message: string }
  | { kind: "dob"; message: string }
  | { kind: "reload"; message: string }
  | { kind: "message"; message: string }
  | { kind: "consent"; reason: "missing" | "withdrawn" | "outdated" }
  | { kind: "signin" };

const DOB_CODES = new Set(["fallguard_date_of_birth_required", "fallguard_invalid_date_of_birth", "INVALID_DATE"]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function detailOf(body: unknown): Record<string, unknown> | null {
  const detail = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  return detail && typeof detail === "object" && !Array.isArray(detail) ? (detail as Record<string, unknown>) : null;
}

export function classifySubmitError(error: unknown): SubmitFailure {
  if (error instanceof FgContractError) return { kind: "safety" };
  if (!(error instanceof ApiError)) return { kind: "safety" };
  const { status } = error;
  if (status === 0 || status === CLIENT_FAILURE_STATUS || status >= 500 || error.code === "SCORING_UNAVAILABLE") return { kind: "safety" };
  if (status === 401) return { kind: "signin" };
  const detail = detailOf(error.body);
  if (status === 403 && error.code === "fallguard_consent_required") {
    const reason = isRecord(detail?.fields) ? detail.fields.reason : undefined;
    return { kind: "consent", reason: reason === "withdrawn" || reason === "outdated" ? reason : "missing" };
  }
  const message = typeof detail?.message === "string" && detail.message ? detail.message : null;
  if (status === 429) return { kind: "wait", message: message ?? "Too many assessments in the last hour. Please try again later." };
  const fallback = "Something in your answers could not be accepted. Please check them and try again.";
  if (error.code && DOB_CODES.has(error.code)) return { kind: "dob", message: message ?? "Please check your date of birth." };
  if (error.code === "fallguard_unknown_question") {
    return { kind: "reload", message: "The questions have been updated since you started. We have loaded the new ones, so please answer them again." };
  }
  if (typeof detail?.question_id === "string" && status === 422) return { kind: "item", itemId: detail.question_id, message: message ?? fallback };
  return { kind: "message", message: message ?? fallback };
}

/** The safety screen's text (SR-5): the server's `error.safety` when the config was loaded, else the bundled copy. */
export const safetyText = (messages?: Record<string, string>): string => messages?.["error.safety"] ?? BUNDLED_MESSAGES["error.safety"];
