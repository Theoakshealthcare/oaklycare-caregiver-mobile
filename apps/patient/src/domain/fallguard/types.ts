/**
 * The FallGuard v2.0 shapes the app works with. They are read from `GET /api/v1/fallguard/config` and
 * `POST /api/v1/fallguard/submit` (`backend/docs/fe-integration-guide-patient-fallguard.md`; the captured bodies are in
 * `test-utils/captures/fg2/`). The OpenAPI types those two bodies as free objects, so they are parsed by hand (`config.ts`,
 * `result.ts`) instead of being cast.
 */

export type Part = "A" | "B" | "C";
export type ItemType = "single" | "multi" | "derived" | "text_list" | "demographics";

/** The answer string for a Part B item the person cannot or will not answer. Never a score of 0. */
export const UNKNOWN = "UNKNOWN";

export interface FgOption {
  /** What is sent back: a number for most items, a string (`"DAILY"`, `"DIABETES"`) for the coded ones. */
  code: number | string;
  label: string;
}

export interface FgShowIf {
  item: string;
  op: string;
  value: unknown;
}

export interface FgItem {
  id: string;
  part: Part;
  type: ItemType;
  order: number;
  prompt: string;
  required: boolean;
  allowsUnknown: boolean;
  showIf: FgShowIf | null;
  icon: string | null;
  /** The sentence the result screen shows when this Part B item is a top factor. */
  explain: string | null;
  options: FgOption[];
  /** `NONE` / `NOT_SURE`: cannot be combined with another choice in a multi item. */
  exclusiveCodes: string[];
  /** C8 only: the allowed codes per field. */
  fields: Record<string, string[]> | null;
}

export interface FgRedFlag {
  id: string;
  text: string;
}

export interface FgConfig {
  questionnaireVersion: string;
  algorithmVersion: string;
  contentVersion: string;
  emergencyNumber: string;
  minutes: number;
  minAge: number;
  items: FgItem[];
  redFlags: FgRedFlag[];
  messages: Record<string, string>;
  /** `welcome.1` to `welcome.3`, with `{minutes}` already filled in. */
  welcome: string[];
  /** One sentence per gate-reason code, from the server (DRAFT until the clinical lead approves). Empty when the server sent none. */
  gateReasons: Record<string, string>;
  /** The consent text version the server expects, for a quick "is my consent current" check. */
  consentTextVersion: string | null;
}

/** A single code, a list of codes (multi), `UNKNOWN`, a list of strings (C7) or `{ sex, education }` (C8). */
export type FgValue = number | string | string[] | Record<string, string>;
export type FgAnswers = Record<string, FgValue>;
/** R1 to R7: real booleans, never strings (the scoring library only counts a JSON `true`). */
export type RedFlagAnswers = Record<string, boolean>;

export type Tier = "LOW" | "INTERMEDIATE" | "HIGH";

export interface FgRecommendation {
  id: string;
  priority: number;
  text: string;
}

export interface FgReview {
  /** The server's wording ("Reviewed by your clinician"). */
  label: string;
  /** ISO without a zone (UTC), like `createdAt`. */
  reviewedAt: string;
}

/** A submitted assessment as the app shows it. `legacy` is a row of the retired 24-question screener (no tier). */
export interface FgAssessment {
  id: string;
  createdAt: string;
  kind: "scored" | "under60" | "legacy";
  questionnaireVersion: string | null;
  algorithmVersion: string | null;
  contentVersion: string | null;
  /** The tier to SHOW: a clinician's reviewed tier when there is one, else the stored one. */
  tier: Tier | null;
  /** The stored (original) tier; only differs from `tier` for a reviewed result. Null on a legacy or under-60 row. */
  originalTier: Tier | null;
  /** "Reviewed by your clinician": set when a clinician has reviewed the tier (`result.overridden`). Never the reason, note or who. */
  review: FgReview | null;
  urgent: boolean;
  promptAttention: boolean;
  provisional: boolean;
  consequenceFlag: boolean;
  pharmacistReviewFlag: boolean;
  gateReasons: string[];
  topFactors: string[];
  unknownItems: string[];
  redFlagsTriggered: string[];
  topRecommendations: FgRecommendation[];
  allRecommendations: FgRecommendation[];
}
