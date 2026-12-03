import { ageOn, buildSequence, nextStep, pruneHidden, type StepId } from "./flow";
import type { FgAnswers, FgConfig, FgValue, RedFlagAnswers } from "./types";

/**
 * The state of one run of the questionnaire. `stage` is the three welcome screens (S1 to S3) or the flow proper. `trail` is the
 * steps already passed, so Back walks the way the person actually went (the questions shown depend on the answers, so "the
 * previous question" cannot be worked out from the list alone) and keeps every answer.
 */
export interface RunnerState {
  stage: "welcome" | "flow";
  welcome: number;
  step: StepId;
  trail: StepId[];
  /** Set when a question is opened from the review screen: Next goes back there, not on to the question after it. */
  returnTo?: StepId;
  /** `YYYY-MM-DD` or "" */
  dob: string;
  answers: FgAnswers;
  redFlags: RedFlagAnswers;
}

export type RunnerAction =
  | { type: "welcomeNext" }
  | { type: "welcomeBack" }
  | { type: "setDob"; dob: string }
  | { type: "answer"; id: string; value: FgValue | undefined }
  | { type: "redFlag"; id: string; value: boolean }
  | { type: "next"; today?: Date }
  | { type: "back" }
  | { type: "goto"; step: StepId }
  | { type: "reset" };

export const initialRunnerState: RunnerState = { stage: "welcome", welcome: 0, step: "dob", trail: [], dob: "", answers: {}, redFlags: {} };

/** `welcomeCount` is how many welcome screens the server sent (3 in v2.0); the last one starts the flow. */
export function createRunnerReducer(config: FgConfig) {
  const lastWelcome = Math.max(0, config.welcome.length - 1);
  return function reduce(state: RunnerState, action: RunnerAction): RunnerState {
    switch (action.type) {
      case "welcomeNext":
        return state.welcome >= lastWelcome ? { ...state, stage: "flow", step: "dob", trail: [] } : { ...state, welcome: state.welcome + 1 };
      case "welcomeBack":
        return { ...state, welcome: Math.max(0, state.welcome - 1) };
      case "setDob":
        return { ...state, dob: action.dob };
      case "answer": {
        const answers = { ...state.answers };
        if (action.value === undefined) delete answers[action.id];
        else answers[action.id] = action.value;
        return { ...state, answers: pruneHidden(config, answers) };
      }
      case "redFlag":
        return { ...state, redFlags: { ...state.redFlags, [action.id]: action.value } };
      case "next": {
        if (state.step === "dob") {
          const age = ageOn(state.dob, action.today);
          if (age !== null && age < config.minAge) return { ...state, trail: [...state.trail, state.step], step: "referral" };
        }
        if (state.returnTo) return { ...state, trail: [...state.trail, state.step], step: state.returnTo, returnTo: undefined };
        return { ...state, trail: [...state.trail, state.step], step: nextStep(config, state.answers, state.step) };
      }
      case "back": {
        if (state.trail.length === 0) return state.step === "dob" ? { ...state, stage: "welcome", welcome: lastWelcome } : state;
        const sequence = new Set(buildSequence(config, state.answers));
        // Walk back to the last step that is still part of the run (a changed answer may have hidden one).
        const trail = [...state.trail];
        let step = trail.pop() as StepId;
        while (trail.length > 0 && !sequence.has(step) && step !== "referral") step = trail.pop() as StepId;
        return { ...state, trail, step, returnTo: undefined };
      }
      case "goto":
        // Only the review screen detours (its "go back to this question" buttons); anywhere else goto is a plain jump.
        return { ...state, trail: [...state.trail, state.step], step: action.step, returnTo: state.step === "review" ? "review" : state.returnTo };
      case "reset":
        return initialRunnerState;
    }
  };
}
