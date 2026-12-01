import { ApiError, CLIENT_FAILURE_STATUS } from "@/src/api/errors";

/**
 * "Alert my carer" and the red-flag event record (`backend/docs/fe-integration-guide-fallguard-alerts-drafts.md` sections 3 and 4).
 * The server decides who is told (only the carers on the patient's current or next booking) and whether the person agreed to
 * sharing; this file only reads what it answered. The person is told their carer was alerted ONLY after a 200: every other answer
 * is a different sentence, and the emergency call buttons stay on the screen in all of them.
 */

/** What the person did on the Urgent screen. One event per action. */
export type RedFlagAction = "CALL_TAPPED" | "CARER_ALERTED" | "DISMISSED";

export interface RedFlagEventBody {
  triggered: string[];
  c5?: number;
  action: RedFlagAction;
  occurred_at: string;
  client_event_id: string;
  on_demand: boolean;
}

const C5_CODES: readonly unknown[] = [0, 1, 9];

/** The event for one tap. `triggered` is item ids only (never an answer); `c5` only when it is a real choice, so R1 can be decided. */
export function redFlagEvent(args: { triggered: string[]; c5: unknown; action: RedFlagAction; id: string; now?: Date }): RedFlagEventBody {
  const triggered = [...new Set(args.triggered)];
  const body: RedFlagEventBody = {
    triggered,
    action: args.action,
    occurred_at: (args.now ?? new Date()).toISOString(),
    client_event_id: args.id,
    // The "I need help now" button opens the Urgent screen with no item yes: the server records it as an on-demand urgent display.
    on_demand: triggered.length === 0,
  };
  if (C5_CODES.includes(args.c5)) body.c5 = args.c5 as number;
  return body;
}

export type AlertFailure =
  | { kind: "consent"; reason: "missing" | "withdrawn" | "outdated" }
  | { kind: "no_carer"; message: string }
  | { kind: "wait"; message: string; seconds: number | null }
  | { kind: "not_delivered"; message: string }
  | { kind: "offline"; message: string }
  | { kind: "signin" }
  | { kind: "error"; message: string };

export const ALERT_SENT_MESSAGE = "We have alerted your carer.";
const OFFLINE = "There is no internet connection, so we could not alert your carer. Call the emergency number, or someone you trust.";
const FALLBACK = "We could not alert your carer. Call them, or call the emergency number.";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What to do about a failed `POST /fallguard/alert-carer`. */
export function classifyAlertError(error: unknown): AlertFailure {
  if (!(error instanceof ApiError)) return { kind: "error", message: FALLBACK };
  const { status } = error;
  if (status === 0) return { kind: "offline", message: OFFLINE };
  if (status === 401) return { kind: "signin" };
  const detail = isRecord(error.body) && isRecord(error.body.detail) ? error.body.detail : null;
  const message = typeof detail?.message === "string" && detail.message ? detail.message : FALLBACK;
  if (status === 403 && error.code === "fallguard_consent_required") {
    const fields = isRecord(detail?.fields) ? detail.fields : null;
    if (fields?.consent_type === "SHARING") {
      const reason = fields.reason;
      return { kind: "consent", reason: reason === "withdrawn" || reason === "outdated" ? reason : "missing" };
    }
    return { kind: "error", message: FALLBACK };
  }
  if (status === 409 && error.code === "fallguard_no_carer_booking") return { kind: "no_carer", message };
  if (status === 429) return { kind: "wait", message, seconds: error.retryAfterSeconds };
  if (status === 502 && error.code === "fallguard_alert_not_delivered") return { kind: "not_delivered", message };
  if (status === CLIENT_FAILURE_STATUS || status >= 500) return { kind: "error", message: FALLBACK };
  return { kind: "error", message };
}

/** True when a queued event can never succeed by being sent again (the server understood it and said no): drop it. */
export function isFinalEventRefusal(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const { status } = error;
  if (status === 0 || status === CLIENT_FAILURE_STATUS || status >= 500 || status === 401 || status === 429 || status === 403) return false;
  return status >= 400;
}
