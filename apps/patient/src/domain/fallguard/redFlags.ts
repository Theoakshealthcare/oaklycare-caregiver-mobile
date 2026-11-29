import { RED_FLAG_IDS } from "./bundled";
import type { FgAnswers, RedFlagAnswers } from "./types";

export interface RedFlagOutcome {
  /** Show the Urgent screen. */
  urgent: boolean;
  /** R1 yes with C5 = 0: contact a nurse or doctor in the next few days (not Urgent). */
  promptAttention: boolean;
  /** Every red-flag item answered yes, urgent or not. Decide the Urgent screen from `urgent`, never from this list being non-empty. */
  triggered: string[];
}

/**
 * The red-flag check (handover section 6, `evaluate_red_flags` in the reference library), run on the phone so it works with no
 * network (SR-1). It is the ONLY scoring-like logic in the app. The server runs the same rule on submit and its `result.urgent`
 * is the authority for the result screen.
 *
 *  - any of R2 to R7 yes: Urgent
 *  - R1 yes and C5 is not 0 (1, 9 "not sure", or not answered yet): Urgent (cautious default)
 *  - R1 yes and C5 = 0: prompt attention only
 *
 * Only a real `true` counts, exactly as the library does.
 */
export function evaluateRedFlags(flags: RedFlagAnswers, c5: unknown): RedFlagOutcome {
  const triggered = RED_FLAG_IDS.filter((id) => flags[id] === true);
  const urgent = triggered.some((id) => id !== "R1") || (triggered.includes("R1") && c5 !== 0);
  return { urgent, promptAttention: triggered.includes("R1") && !urgent, triggered };
}

/** Handover section 6: the check runs right after A7 is answered yes (a fall in the last 4 weeks). */
export const redFlagsDue = (answers: FgAnswers): boolean => answers.A7 === 1;
