import { redFlagsDue } from "./redFlags";
import { hasAnswer, visibleItems } from "./flow";
import { UNKNOWN, type FgAnswers, type FgConfig, type FgItem, type FgValue, type RedFlagAnswers } from "./types";

/** One answer as `POST /fallguard/submit` takes it. `answer` is a real number, string, list, object or boolean (never a stringified one). */
export interface SubmitAnswer {
  question_id: string;
  answer: number | string | string[] | boolean | Record<string, string>;
}
export interface SubmitBody {
  date_of_birth: string;
  answers: SubmitAnswer[];
}

function valueFor(item: FgItem, value: FgValue | undefined): SubmitAnswer["answer"] | undefined {
  if (item.part === "B") {
    // A Part B item that is not answered is UNKNOWN (scores 1, never 0). An empty value is the same as not answering.
    return hasAnswer(item, value) ? (value as SubmitAnswer["answer"]) : item.allowsUnknown ? UNKNOWN : undefined;
  }
  if (!hasAnswer(item, value)) return undefined;
  if (item.type === "text_list") return (value as string[]).map((v) => v.trim()).filter(Boolean);
  return value as SubmitAnswer["answer"];
}

/**
 * The body of the one request that scores everything. Only items that are SHOWN are sent (the server ignores a hidden item's
 * answer, and the app drops it anyway), in questionnaire order, then the red-flag answers as real booleans: the ones that were
 * asked, i.e. R1 to R7 only when A7 is yes. Part C items left empty are omitted (they are optional). The app never sends a score.
 */
export function buildSubmitBody(config: FgConfig, dob: string, answers: FgAnswers, redFlags: RedFlagAnswers): SubmitBody {
  const body: SubmitAnswer[] = [];
  for (const item of visibleItems(config, answers)) {
    const answer = valueFor(item, answers[item.id]);
    if (answer !== undefined) body.push({ question_id: item.id, answer });
  }
  if (redFlagsDue(answers)) {
    for (const flag of config.redFlags) {
      if (typeof redFlags[flag.id] === "boolean") body.push({ question_id: flag.id, answer: redFlags[flag.id] });
    }
  }
  return { date_of_birth: dob, answers: body };
}
