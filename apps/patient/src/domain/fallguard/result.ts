import type { FgAssessment, FgRecommendation, Tier } from "./types";

/** The server answered, but not with a result this build can show. It is shown as the safety screen, never as a tier (SR-5). */
export class FgContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FgContractError";
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const TIERS: readonly string[] = ["LOW", "INTERMEDIATE", "HIGH"];

function recommendations(raw: unknown): FgRecommendation[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) =>
    isRecord(r) && typeof r.id === "string" && typeof r.text === "string" && r.text.trim()
      ? [{ id: r.id, priority: typeof r.priority === "number" ? r.priority : 999, text: r.text }]
      : [],
  );
}

/**
 * A `FallGuardAssessmentResponse` (a submit answer or a history row) as the app shows it. The tier fields are INSIDE `result`
 * (not at the top level); `result` is null on a row of the retired 24-question screener (kind `legacy`, no tier); an under-60
 * result has fewer keys and no tier. A scored result whose `final_tier` is not LOW, INTERMEDIATE or HIGH throws
 * `FgContractError`: the app never guesses a tier.
 */
export function parseAssessment(raw: unknown): FgAssessment {
  if (!isRecord(raw) || typeof raw.id !== "string") throw new FgContractError("Not an assessment");
  const base = {
    id: raw.id,
    createdAt: typeof raw.created_at === "string" ? raw.created_at : "",
    questionnaireVersion: strOrNull(raw.questionnaire_version),
    algorithmVersion: strOrNull(raw.algorithm_version),
    contentVersion: strOrNull(raw.content_version),
  };
  const empty = { tier: null, urgent: false, promptAttention: false, provisional: false, consequenceFlag: false, pharmacistReviewFlag: false, gateReasons: [], topFactors: [], unknownItems: [], redFlagsTriggered: [], topRecommendations: [], allRecommendations: [] };
  const result = raw.result;
  if (result === null || result === undefined) return { ...base, ...empty, kind: "legacy" };
  if (!isRecord(result)) throw new FgContractError("result is not an object");
  const rec = isRecord(raw.recommendations) ? raw.recommendations : {};
  const common = {
    ...base,
    urgent: result.urgent === true,
    promptAttention: result.prompt_attention === true,
    redFlagsTriggered: strings(result.red_flags_triggered),
    topRecommendations: recommendations(rec.top),
    allRecommendations: recommendations(rec.all),
  };
  if (result.eligible === false) return { ...base, ...empty, ...common, kind: "under60", topRecommendations: [], allRecommendations: [] };
  const tier = result.final_tier;
  if (typeof tier !== "string" || !TIERS.includes(tier)) throw new FgContractError("A scored result has no valid tier");
  return {
    ...common,
    kind: "scored",
    tier: tier as Tier,
    provisional: result.provisional === true || result.incomplete === true,
    consequenceFlag: result.consequence_flag === true,
    pharmacistReviewFlag: result.pharmacist_review_flag === true,
    gateReasons: strings(result.gate_reasons),
    topFactors: strings(result.top_factors),
    unknownItems: strings(result.unknown_items),
  };
}
