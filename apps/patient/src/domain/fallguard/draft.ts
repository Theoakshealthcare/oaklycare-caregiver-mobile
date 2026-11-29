import type { RunnerState } from "./runner";

/** A draft that is not finished after this many days is dropped (handover section 10: expires after 30 days, marked ABANDONED). */
export const DRAFT_TTL_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** What is kept on the phone after every answer (autosave). Health data: stored in the keychain, cleared on sign-out and after submit. */
export interface FgDraft {
  v: 1;
  userId: string;
  questionnaireVersion: string;
  savedAt: number;
  state: RunnerState;
}

export const toDraft = (state: RunnerState, userId: string, questionnaireVersion: string, now: number = Date.now()): FgDraft => ({
  v: 1,
  userId,
  questionnaireVersion,
  savedAt: now,
  state,
});

/** A saved draft that is still usable: this person, this questionnaire, under 30 days old, inside the flow. Else null. */
export function usableDraft(raw: unknown, userId: string, questionnaireVersion: string, now: number = Date.now()): FgDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<FgDraft>;
  if (d.v !== 1 || d.userId !== userId || d.questionnaireVersion !== questionnaireVersion) return null;
  if (typeof d.savedAt !== "number" || now - d.savedAt > DRAFT_TTL_DAYS * DAY || d.savedAt > now + DAY) return null;
  const s = d.state;
  if (!s || s.stage !== "flow" || typeof s.step !== "string" || !Array.isArray(s.trail) || typeof s.answers !== "object" || s.answers === null) return null;
  return d as FgDraft;
}
