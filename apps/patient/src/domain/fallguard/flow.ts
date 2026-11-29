import { redFlagsDue } from "./redFlags";
import { UNKNOWN, type FgAnswers, type FgConfig, type FgItem, type FgShowIf, type FgValue } from "./types";

/** `dob`, `redflags`, `review`, `referral` (under 60) or `item:<id>`. */
export type StepId = string;
export const itemStep = (id: string): StepId => `item:${id}`;
export const stepItemId = (step: StepId): string | null => (step.startsWith("item:") ? step.slice(5) : null);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * `show_if` ("A2 shows only when A1 >= 1"). A condition on an item that is unanswered, unknown or not a number is FALSE, so an
 * item that depends on a missing answer stays hidden (a hidden item counts as 0 on the server, and its answer is ignored there).
 */
export function showIfHolds(cond: FgShowIf | null, answers: FgAnswers): boolean {
  if (!cond) return true;
  const have = answers[cond.item];
  if (cond.op === "in") return Array.isArray(cond.value) && cond.value.some((v) => v === have);
  const left = num(have);
  const right = num(cond.value);
  if (left === null || right === null) return false;
  switch (cond.op) {
    case "==":
      return left === right;
    case "!=":
      return left !== right;
    case ">=":
      return left >= right;
    case ">":
      return left > right;
    case "<=":
      return left <= right;
    case "<":
      return left < right;
    default:
      // An operator this build does not know: show the item (a question too many is safer than one too few).
      return true;
  }
}

/** The items the person is asked, in order: no derived item (B1 is the age, worked out from the date of birth) and no hidden one. */
export function visibleItems(config: FgConfig, answers: FgAnswers): FgItem[] {
  return config.items.filter((i) => i.type !== "derived" && showIfHolds(i.showIf, answers));
}

/** Drops the answers of items that are no longer shown (A1 changed to "No" hides A2, A3 and A7), until nothing more changes. */
export function pruneHidden(config: FgConfig, answers: FgAnswers): FgAnswers {
  let current = answers;
  for (let pass = 0; pass < config.items.length; pass += 1) {
    const shown = new Set(visibleItems(config, current).map((i) => i.id));
    const stale = Object.keys(current).filter((id) => !shown.has(id));
    if (stale.length === 0) return current;
    current = Object.fromEntries(Object.entries(current).filter(([id]) => shown.has(id)));
  }
  return current;
}

/** The whole run for the answers so far: date of birth, Part A, the red-flag check (only after A7 = yes), Part B, Part C, review. */
export function buildSequence(config: FgConfig, answers: FgAnswers): StepId[] {
  const items = visibleItems(config, answers);
  const ofPart = (p: string) => items.filter((i) => i.part === p).map((i) => itemStep(i.id));
  return ["dob", ...ofPart("A"), ...(redFlagsDue(answers) ? ["redflags"] : []), ...ofPart("B"), ...ofPart("C"), "review"];
}

export function nextStep(config: FgConfig, answers: FgAnswers, current: StepId): StepId {
  const seq = buildSequence(config, answers);
  const at = seq.indexOf(current);
  return at >= 0 && at < seq.length - 1 ? seq[at + 1] : "review";
}

export const isUnknown = (value: FgValue | undefined): boolean => value === UNKNOWN;

/** Has a real answer (not unanswered, not "I don't know"). */
export function hasAnswer(item: FgItem, value: FgValue | undefined): boolean {
  if (value === undefined || value === UNKNOWN) return false;
  if (item.type === "multi") return Array.isArray(value) && value.length > 0;
  if (item.type === "text_list") return Array.isArray(value) && value.some((v) => v.trim() !== "");
  if (item.type === "demographics") return typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0;
  return typeof value === "number" || (typeof value === "string" && value !== "");
}

/** Part A items are required; a Part B item may be answered or marked unknown (never left blank); Part C is optional. */
export const mustBeAnswered = (item: FgItem): boolean => item.required || item.part === "B";

/** Whether Next is available: the answer is real, or (Part B only) the person marked it unknown. */
export function canAdvance(item: FgItem, value: FgValue | undefined): boolean {
  if (hasAnswer(item, value)) return true;
  return item.allowsUnknown && value === UNKNOWN;
}

/** Toggles one choice of a multi item. A choice in `exclusiveCodes` ("None of these", "I am not sure") clears the rest, and any other choice clears those. */
export function toggleMulti(item: FgItem, current: FgValue | undefined, code: string): string[] {
  const have = Array.isArray(current) ? (current as string[]) : [];
  if (have.includes(code)) return have.filter((c) => c !== code);
  if (item.exclusiveCodes.includes(code)) return [code];
  return [...have.filter((c) => !item.exclusiveCodes.includes(c)), code];
}

/** Part A items the person must still answer (the review screen blocks Submit on these). */
export function missingRequired(config: FgConfig, answers: FgAnswers): FgItem[] {
  return visibleItems(config, answers).filter((i) => i.required && !hasAnswer(i, answers[i.id]));
}

/** The review screen's list: every shown item without a real answer, in order. */
export function unansweredItems(config: FgConfig, answers: FgAnswers): FgItem[] {
  return visibleItems(config, answers).filter((i) => !hasAnswer(i, answers[i.id]));
}

export interface Progress {
  part: "A" | "B" | "C";
  /** 1-based position inside the part, and the part's size now (Part A shrinks to 4 when no fall is reported). */
  inPart: number;
  partTotal: number;
  overall: number;
  overallTotal: number;
}

/** Where an item step sits, for the progress bar ("Part B, question 3 of 18"). Null for a step that is not a question. */
export function progressFor(config: FgConfig, answers: FgAnswers, step: StepId): Progress | null {
  const id = stepItemId(step);
  if (!id) return null;
  const items = visibleItems(config, answers);
  const item = items.find((i) => i.id === id);
  if (!item) return null;
  const inThatPart = items.filter((i) => i.part === item.part);
  return {
    part: item.part,
    inPart: inThatPart.findIndex((i) => i.id === id) + 1,
    partTotal: inThatPart.length,
    overall: items.findIndex((i) => i.id === id) + 1,
    overallTotal: items.length,
  };
}

/** Whole years on `today` (the phone's calendar day). The server works the age out itself, in Africa/Lagos, and is the authority. */
export function ageOn(dob: string, today: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const born = new Date(y, mo - 1, d);
  if (born.getFullYear() !== y || born.getMonth() !== mo - 1 || born.getDate() !== d) return null;
  let years = today.getFullYear() - y;
  if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) years -= 1;
  return years;
}
