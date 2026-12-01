import { utcIso } from "@/src/domain/dates";

import { redFlagsDue } from "./redFlags";
import { toDraft, type FgDraft } from "./draft";
import type { RunnerState } from "./runner";
import type { FgAnswers, FgValue, RedFlagAnswers } from "./types";

/**
 * The server copy of the unfinished assessment (`PUT/GET/DELETE /fallguard/draft`, guide section 5). It carries the same things the
 * on-phone draft carries (the runner's answers, red flags, date of birth, step and trail) in the server's shape: ONE list of
 * answers with R1 to R7 among them as true/false. Health data: sent only over the signed-in connection, and the phone keeps its own
 * copy for offline use. The newer of the two wins when the person opens FallGuard.
 */
export interface ServerDraftBody {
  questionnaire_version: string;
  date_of_birth: string | null;
  answers: { question_id: string; answer: FgValue | boolean }[];
  step: string;
  trail: string[];
}

const MAX_ANSWERS = 60;
const MAX_TRAIL = 120;

/** Only a run inside the flow is worth keeping (the welcome screens have nothing to resume, an under-60 run is not kept). */
export function toServerDraft(state: RunnerState, questionnaireVersion: string): ServerDraftBody | null {
  if (state.stage !== "flow" || state.step === "referral") return null;
  const answers: ServerDraftBody["answers"] = Object.entries(state.answers).map(([question_id, answer]) => ({ question_id, answer }));
  // Red flags only count once A7 asked them; an answer that was not asked is not kept.
  if (redFlagsDue(state.answers)) {
    for (const [question_id, answer] of Object.entries(state.redFlags)) if (typeof answer === "boolean") answers.push({ question_id, answer });
  }
  return {
    questionnaire_version: questionnaireVersion,
    date_of_birth: /^\d{4}-\d{2}-\d{2}$/.test(state.dob) ? state.dob : null,
    answers: answers.slice(0, MAX_ANSWERS),
    step: state.step,
    trail: state.trail.slice(-MAX_TRAIL),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `GET /draft` as the phone's own draft, or null when it cannot be resumed here (another version, malformed). Never throws. */
export function fromServerDraft(raw: unknown, userId: string, questionnaireVersion: string): FgDraft | null {
  if (!isRecord(raw) || raw.compatible !== true || raw.questionnaire_version !== questionnaireVersion) return null;
  if (typeof raw.step !== "string" || !Array.isArray(raw.answers) || !Array.isArray(raw.trail)) return null;
  const answers: FgAnswers = {};
  const redFlags: RedFlagAnswers = {};
  for (const entry of raw.answers) {
    if (!isRecord(entry) || typeof entry.question_id !== "string") continue;
    if (typeof entry.answer === "boolean") redFlags[entry.question_id] = entry.answer;
    else if (entry.answer !== null && entry.answer !== undefined) answers[entry.question_id] = entry.answer as FgValue;
  }
  const updated = typeof raw.updated_at === "string" ? Date.parse(utcIso(raw.updated_at)) : NaN;
  const state: RunnerState = {
    stage: "flow",
    welcome: 0,
    step: raw.step,
    trail: raw.trail.filter((t): t is string => typeof t === "string"),
    dob: typeof raw.date_of_birth === "string" ? raw.date_of_birth : "",
    answers,
    redFlags,
  };
  return toDraft(state, userId, questionnaireVersion, Number.isFinite(updated) ? updated : Date.now());
}

/** The draft to resume: the newer of the phone's and the server's. A tie keeps the phone's (it needs no network). */
export function newerDraft(local: FgDraft | null, server: FgDraft | null): { draft: FgDraft | null; from: "local" | "server" | null } {
  if (local && (!server || local.savedAt >= server.savedAt)) return { draft: local, from: "local" };
  if (server) return { draft: server, from: "server" };
  return { draft: null, from: null };
}
