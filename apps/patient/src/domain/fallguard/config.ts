import {
  BUNDLED_MESSAGES,
  BUNDLED_RED_FLAGS,
  DEFAULT_ASSESSMENT_MINUTES,
  DEFAULT_EMERGENCY_NUMBER,
  DEFAULT_MIN_AGE,
  SUPPORTED_QUESTIONNAIRE_MAJOR,
} from "./bundled";
import type { FgConfig, FgItem, FgOption, FgRedFlag, ItemType, Part } from "./types";

/** The server's config cannot be run by this build (malformed, empty, or a questionnaire this build does not know). */
export class FgConfigError extends Error {
  /** `update`: the questionnaire is newer than the app. `invalid`: nothing usable came back. */
  readonly reason: "update" | "invalid";
  constructor(reason: "update" | "invalid", message: string) {
    super(message);
    this.name = "FgConfigError";
    this.reason = reason;
  }
}

const ITEM_TYPES: readonly string[] = ["single", "multi", "derived", "text_list", "demographics"];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

function parseOptions(raw: unknown): FgOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((o) => {
    if (!isRecord(o)) return [];
    const code = typeof o.code === "number" || typeof o.code === "string" ? o.code : null;
    const label = str(o.text);
    return code !== null && label ? [{ code, label }] : [];
  });
}

function parseItem(raw: unknown): FgItem | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const part = raw.part;
  const type = raw.type;
  if (!id || (part !== "A" && part !== "B" && part !== "C") || typeof type !== "string") return null;
  const required = raw.required === true;
  if (!ITEM_TYPES.includes(type)) {
    // An item type this build cannot draw. Skipping a required one would silently drop a safety question: refuse instead.
    if (required) throw new FgConfigError("update", `Unsupported required item ${id} (${type})`);
    return null;
  }
  const showIf = isRecord(raw.show_if) && typeof raw.show_if.item === "string" && typeof raw.show_if.op === "string" ? { item: raw.show_if.item, op: raw.show_if.op, value: raw.show_if.value } : null;
  const fields = isRecord(raw.fields)
    ? Object.fromEntries(Object.entries(raw.fields).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []]))
    : null;
  return {
    id,
    part: part as Part,
    type: type as ItemType,
    order: typeof raw.order === "number" ? raw.order : 0,
    prompt: str(raw.question) ?? "",
    required,
    allowsUnknown: raw.allows_unknown === true,
    showIf,
    icon: str(raw.icon),
    explain: str(raw.explain),
    options: parseOptions(raw.options),
    exclusiveCodes: Array.isArray(raw.exclusive_codes) ? raw.exclusive_codes.filter((x): x is string => typeof x === "string") : [],
    fields,
  };
}

function parseRedFlags(raw: unknown): FgRedFlag[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => (isRecord(r) && str(r.id) && str(r.text) ? [{ id: r.id as string, text: r.text as string }] : []));
}

/** The server's message for each key, with the bundled copy filling any key it did not send (the safety texts must always exist). */
function parseMessages(raw: unknown): Record<string, string> {
  const sent = isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "")) : {};
  return { ...BUNDLED_MESSAGES, ...sent };
}

/** code -> sentence. Anything that is not a non-empty string is left out, so a bad entry shows nothing rather than a raw code. */
function parseGateReasons(raw: unknown): Record<string, string> {
  return isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "")) : {};
}

/**
 * `GET /api/v1/fallguard/config?lang=en` as the runner uses it. Never trusts the shape: items are sorted by `order`, inactive
 * and unknown-type optional items are dropped, missing messages fall back to the bundled English, and the red-flag items fall back
 * to the bundled seven. Throws `FgConfigError` when there is no usable questionnaire or its major version is newer than this build.
 */
export function parseConfig(raw: unknown): FgConfig {
  if (!isRecord(raw)) throw new FgConfigError("invalid", "The FallGuard config is not an object");
  const questionnaireVersion = str(raw.questionnaire_version) ?? "";
  const major = Number.parseInt(questionnaireVersion.split(".")[0] ?? "", 10);
  if (!Number.isFinite(major)) throw new FgConfigError("invalid", "The FallGuard config has no questionnaire version");
  if (major > SUPPORTED_QUESTIONNAIRE_MAJOR) throw new FgConfigError("update", `Questionnaire ${questionnaireVersion} needs a newer app`);
  const rows = Array.isArray(raw.items) ? raw.items : [];
  const items = rows
    .filter((r) => !(isRecord(r) && r.is_active === false))
    .map(parseItem)
    .filter((i): i is FgItem => i !== null)
    .sort((a, b) => a.order - b.order);
  if (!items.some((i) => i.type !== "derived")) throw new FgConfigError("invalid", "The FallGuard config has no questions");
  const minutes = typeof raw.assessment_minutes === "number" && raw.assessment_minutes > 0 ? raw.assessment_minutes : DEFAULT_ASSESSMENT_MINUTES;
  const welcomeRaw = isRecord(raw.welcome) ? raw.welcome : {};
  const welcome = ["welcome.1", "welcome.2", "welcome.3"].map((k) => (str(welcomeRaw[k]) ?? "").replace("{minutes}", String(minutes))).filter(Boolean);
  const redFlags = parseRedFlags(raw.red_flags);
  return {
    questionnaireVersion,
    algorithmVersion: str(raw.algorithm_version) ?? "",
    contentVersion: str(raw.content_version) ?? "",
    emergencyNumber: str(raw.emergency_number) ?? DEFAULT_EMERGENCY_NUMBER,
    minutes,
    minAge: typeof raw.min_age === "number" && raw.min_age > 0 ? raw.min_age : DEFAULT_MIN_AGE,
    items,
    redFlags: redFlags.length > 0 ? redFlags : BUNDLED_RED_FLAGS,
    messages: parseMessages(raw.messages),
    welcome,
    gateReasons: parseGateReasons(raw.gate_reasons),
    consentTextVersion: str(raw.consent_text_version),
  };
}
