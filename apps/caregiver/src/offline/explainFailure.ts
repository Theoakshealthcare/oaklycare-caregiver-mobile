import { ApiError } from "@/src/api/errors";

/** What the queue does with a failed send. */
export type FailureKind =
  | { kind: "transient" }
  | { kind: "permanent"; code: string | null; message: string };

function codeOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const detail = (body as { detail?: unknown }).detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const code = (detail as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

const KEPT = "Your text is kept on this phone so you can copy it.";

const BY_CODE: Record<string, string> = {
  visit_not_active: `This visit's note window had already closed when this reached Oakly, so it could not be added to the record. ${KEPT}`,
  visit_not_in_progress: `This visit's note window had already closed when this reached Oakly, so it could not be added to the record. ${KEPT}`,
  plan_not_editable: `This care plan is closed, so the note could not be added. ${KEPT}`,
  not_found: `Oakly can no longer find this visit, so the note could not be added. ${KEPT}`,
  client_entry_id_reused: `Oakly could not accept this entry. ${KEPT}`,
  addendum_target_invalid: `The note you were adding to is no longer available, so this follow-up could not be added. ${KEPT}`,
  entry_is_final: `Saved notes cannot be changed. ${KEPT}`,
};

/**
 * Sorts a failed send into "try again later" (no connection, a server outage, a rate limit, an expired session that the client
 * refreshes on its own) or "can never succeed" (the visit window closed, no access, a refusal): the second kind is shown to the
 * caregiver in plain words and is never retried or dropped.
 */
export function classifyFailure(error: unknown): FailureKind {
  if (!(error instanceof ApiError)) return { kind: "transient" }; // our own failure: not the entry's fault, try again
  const { status, body } = error;
  if (status <= 0 || status === 408 || status === 429 || status === 401 || status >= 500) return { kind: "transient" };
  const code = codeOf(body);
  const message = (code && BY_CODE[code]) || (status === 403
    ? `Your account can no longer add to this record, so the note could not be added. ${KEPT}`
    : `Oakly could not accept this entry. ${KEPT}`);
  return { kind: "permanent", code, message };
}
