import { ApiError, CLIENT_FAILURE_STATUS } from "@/src/api/errors";

/**
 * FallGuard consent (screen S4, handover SR-10), read from `GET /api/v1/fallguard/consents` and sent to `POST .../consents`
 * (`backend/docs/fe-integration-guide-patient-fallguard.md` section 2.5; the captured bodies are in `test-utils/captures/fg2/consent-*`).
 * The text, the retention years and the choices all come from the server and are DRAFT until legal approves them: nothing about the
 * wording lives in the app. The server enforces consent; this file only draws what the server says.
 */

export const CONSENT_TYPES = ["SERVICE", "SHARING", "RESEARCH_TRAINING"] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];
export type ConsentState = "GRANTED" | "OUTDATED" | "WITHDRAWN" | "DECLINED" | "NOT_ANSWERED";
/** Who is answering on the screen: me, a family member, a carer or a nurse. Anything but CLIENT also needs the proxy line ticked. */
export type Answerer = "CLIENT" | "FAMILY" | "CARER" | "NURSE";

export interface FgConsentItem {
  type: ConsentType;
  required: boolean;
  /** The paragraph to show, with the retention years already filled in by the server. */
  text: string;
}

export interface FgConsentStatus {
  type: ConsentType;
  state: ConsentState;
  /** True only for a grant under the current text version. */
  active: boolean;
}

export interface FgConsent {
  textVersion: string;
  /** `DRAFT_PENDING_LEGAL_APPROVAL` until legal approves the text. */
  status: string;
  intro: string;
  retentionYears: number;
  items: FgConsentItem[];
  proxyLine: string;
  answering: { code: Answerer; label: string }[];
  consents: FgConsentStatus[];
  canUseFallguard: boolean;
}

/** The consent view the server sent cannot be shown (malformed, or no SERVICE paragraph). */
export class FgConsentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FgConsentError";
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const isType = (v: unknown): v is ConsentType => (CONSENT_TYPES as readonly unknown[]).includes(v);
const STATES: readonly unknown[] = ["GRANTED", "OUTDATED", "WITHDRAWN", "DECLINED", "NOT_ANSWERED"];
const ANSWERERS: readonly unknown[] = ["CLIENT", "FAMILY", "CARER", "NURSE"];

/** The server's consent view, never trusted: unknown types are dropped, a missing state reads as "not answered". Throws `FgConsentError` without a usable SERVICE paragraph. */
export function parseConsent(raw: unknown): FgConsent {
  if (!isRecord(raw)) throw new FgConsentError("The consent view is not an object");
  const textVersion = str(raw.text_version);
  const items = (Array.isArray(raw.items) ? raw.items : []).flatMap((i): FgConsentItem[] =>
    isRecord(i) && isType(i.type) && str(i.text) ? [{ type: i.type, required: i.required === true, text: i.text as string }] : [],
  );
  if (!textVersion || !items.some((i) => i.type === "SERVICE")) throw new FgConsentError("The consent view has no text");
  const reported = new Map(
    (Array.isArray(raw.consents) ? raw.consents : []).flatMap((c) => (isRecord(c) && isType(c.type) ? [[c.type, c] as const] : [])),
  );
  const consents = CONSENT_TYPES.map((type): FgConsentStatus => {
    const c = reported.get(type);
    const state = c && STATES.includes(c.state) ? (c.state as ConsentState) : "NOT_ANSWERED";
    return { type, state, active: state === "GRANTED" && c?.active === true };
  });
  const answering = (Array.isArray(raw.answering) ? raw.answering : []).flatMap((a) =>
    isRecord(a) && ANSWERERS.includes(a.code) && str(a.label) ? [{ code: a.code as Answerer, label: a.label as string }] : [],
  );
  return {
    textVersion,
    status: str(raw.status) ?? "",
    intro: str(raw.intro) ?? "",
    retentionYears: typeof raw.retention_years === "number" ? raw.retention_years : 0,
    items,
    proxyLine: str(raw.proxy_line) ?? "",
    answering: answering.length > 0 ? answering : [{ code: "CLIENT", label: "Me" }],
    consents,
    canUseFallguard: raw.can_use_fallguard === true && consents[0].active,
  };
}

export interface ConsentBody {
  decisions: { consent_type: ConsentType; granted: boolean }[];
  text_version: string;
  given_by_role: Answerer;
  proxy_attested: boolean;
}

/** What S4 and the settings screen send: all three decisions together, the version the person saw, and who answered. */
export function buildConsentBody(consent: FgConsent, choices: Record<ConsentType, boolean>, answerer: Answerer, proxyAttested: boolean): ConsentBody {
  return {
    decisions: CONSENT_TYPES.map((consent_type) => ({ consent_type, granted: choices[consent_type] })),
    text_version: consent.textVersion,
    given_by_role: answerer,
    proxy_attested: answerer !== "CLIENT" && proxyAttested,
  };
}

/** The toggles a screen starts from: on only where the person's consent is active now. The optional ones are never pre-ticked. */
export const initialChoices = (consent: FgConsent): Record<ConsentType, boolean> => ({
  SERVICE: consent.consents[0].active,
  SHARING: consent.consents[1].active,
  RESEARCH_TRAINING: consent.consents[2].active,
});

/** Continue is possible only with the required consent on, and (when someone else answers) the proxy line ticked. */
export const canContinue = (choices: Record<ConsentType, boolean>, answerer: Answerer, proxyAttested: boolean): boolean =>
  choices.SERVICE && (answerer === "CLIENT" || proxyAttested);

/** True when changing from what is active now to `choices` withdraws the SERVICE consent (the person must confirm this). */
export const withdrawsService = (consent: FgConsent, choices: Record<ConsentType, boolean>): boolean => consent.consents[0].active && !choices.SERVICE;

/** What to do about a failed `POST /fallguard/consents`. */
export type ConsentFailure =
  | { kind: "outdated"; message: string }
  | { kind: "proxy"; message: string }
  | { kind: "message"; message: string }
  | { kind: "signin" };

export function classifyConsentError(error: unknown): ConsentFailure {
  const fallback = "We could not save your choice. Please try again.";
  if (!(error instanceof ApiError)) return { kind: "message", message: fallback };
  if (error.status === 401) return { kind: "signin" };
  const detail = isRecord(error.body) && isRecord(error.body.detail) ? error.body.detail : null;
  const message = str(detail?.message) ?? fallback;
  if (error.status === 0 || error.status === CLIENT_FAILURE_STATUS || error.status >= 500) return { kind: "message", message: fallback };
  if (error.code === "fallguard_consent_text_outdated") return { kind: "outdated", message: "The consent text has changed. Please read it again." };
  if (error.code === "fallguard_proxy_confirmation_required") return { kind: "proxy", message };
  return { kind: "message", message };
}
