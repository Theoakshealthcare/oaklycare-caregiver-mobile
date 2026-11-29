import { ApiError } from "../src/api/errors";
import {
  buildConsentBody,
  canContinue,
  classifyConsentError,
  classifySubmitError,
  FgConsentError,
  GATE_REASON_SENTENCES,
  gateReasonSentences,
  initialChoices,
  parseAssessment,
  parseConfig,
  parseConsent,
  withdrawsService,
} from "../src/domain/fallguard";
import { whyLines } from "../src/screens/fall/FallResult";
import { capture } from "../test-utils/captures";

/** Every body here is a response captured from the running backend (`backend/docs/fe-captures/patient-fallguard/`). */
const body = (name: string) => capture(`fg2/${name}`).body;
const apiError = (name: string) => {
  const { status, body: b } = capture(`fg2/${name}`);
  return new ApiError(status, b, "x");
};

describe("parseConsent (the captured GET and POST /fallguard/consents)", () => {
  const initial = parseConsent(body("consent-p-consents-initial"));

  it("reads the server's text, the three paragraphs with the years filled in, and nothing is answered yet", () => {
    expect(initial.textVersion).toBe("consent-v0.1-draft");
    expect(initial.status).toBe("DRAFT_PENDING_LEGAL_APPROVAL");
    expect(initial.items.map((i) => [i.type, i.required])).toEqual([["SERVICE", true], ["SHARING", false], ["RESEARCH_TRAINING", false]]);
    expect(initial.items[0].text).toContain("keeps it for 7 years");
    expect(initial.items[0].text).not.toContain("{");
    expect(initial.answering.map((a) => a.code)).toEqual(["CLIENT", "FAMILY", "CARER", "NURSE"]);
    expect(initial.proxyLine).toMatch(/^I am answering for someone else/);
    expect(initial.consents.map((c) => c.state)).toEqual(["NOT_ANSWERED", "NOT_ANSWERED", "NOT_ANSWERED"]);
    expect(initial.canUseFallguard).toBe(false);
  });

  it("after the required consent only, SERVICE is active and the optional two are off", () => {
    const granted = parseConsent(body("consent-p-consents-grant-service-only"));
    expect(granted.canUseFallguard).toBe(true);
    expect(granted.consents.map((c) => [c.state, c.active])).toEqual([["GRANTED", true], ["DECLINED", false], ["DECLINED", false]]);
    expect(initialChoices(granted)).toEqual({ SERVICE: true, SHARING: false, RESEARCH_TRAINING: false });
  });

  it("a withdrawal reads as WITHDRAWN and closes the service", () => {
    const withdrawn = parseConsent(body("consent-p-consents-withdraw-service"));
    expect(withdrawn.consents[0]).toMatchObject({ type: "SERVICE", state: "WITHDRAWN", active: false });
    expect(withdrawn.canUseFallguard).toBe(false);
    expect(initialChoices(withdrawn).SERVICE).toBe(false);
  });

  it("the optional consents start OFF for a person who has answered nothing (never pre-ticked)", () => {
    expect(initialChoices(initial)).toEqual({ SERVICE: false, SHARING: false, RESEARCH_TRAINING: false });
  });

  it("never trusts the shape: no text is an error, an unknown type or state is dropped", () => {
    expect(() => parseConsent(null)).toThrow(FgConsentError);
    expect(() => parseConsent({ text_version: "v", items: [] })).toThrow(FgConsentError);
    const raw = body("consent-p-consents-initial");
    const odd = parseConsent({ ...raw, items: [...raw.items, { type: "MARKETING", required: false, text: "x" }], consents: [{ type: "SERVICE", state: "WEIRD", active: true }] });
    expect(odd.items).toHaveLength(3);
    expect(odd.consents[0]).toMatchObject({ state: "NOT_ANSWERED", active: false });
    expect(odd.canUseFallguard).toBe(false); // the server's boolean alone is not enough, and not an active SERVICE state either
  });
});

describe("what S4 sends", () => {
  const initial = parseConsent(body("consent-p-consents-initial"));
  const granted = parseConsent(body("consent-p-consents-grant-service-only"));

  it("sends all three decisions, the text version shown and who answered, matching the captured request", () => {
    const sent = buildConsentBody(initial, { SERVICE: true, SHARING: false, RESEARCH_TRAINING: false }, "CLIENT", false);
    // exactly the request the backend capture was made with
    expect(sent).toEqual(require("../test-utils/captures/fg2/consent-p-consents-grant-service-only.json").request.body);
    expect(sent.decisions).toEqual([
      { consent_type: "SERVICE", granted: true },
      { consent_type: "SHARING", granted: false },
      { consent_type: "RESEARCH_TRAINING", granted: false },
    ]);
    expect(sent).toMatchObject({ text_version: "consent-v0.1-draft", given_by_role: "CLIENT", proxy_attested: false });
  });

  it("someone answering for the person needs the proxy line ticked; CLIENT never sends proxy_attested true", () => {
    const all = { SERVICE: true, SHARING: true, RESEARCH_TRAINING: true };
    expect(canContinue(all, "FAMILY", false)).toBe(false);
    expect(canContinue(all, "FAMILY", true)).toBe(true);
    expect(canContinue(all, "CLIENT", false)).toBe(true);
    expect(buildConsentBody(initial, all, "CLIENT", true).proxy_attested).toBe(false);
    expect(buildConsentBody(initial, all, "NURSE", true)).toMatchObject({ given_by_role: "NURSE", proxy_attested: true });
  });

  it("only SERVICE is required to continue: SHARING and RESEARCH_TRAINING off is fine, SERVICE off is not", () => {
    expect(canContinue({ SERVICE: true, SHARING: false, RESEARCH_TRAINING: false }, "CLIENT", false)).toBe(true);
    expect(canContinue({ SERVICE: false, SHARING: true, RESEARCH_TRAINING: true }, "CLIENT", false)).toBe(false);
  });

  it("turning the active SERVICE consent off is a withdrawal (the person confirms it); turning an optional one off is not", () => {
    expect(withdrawsService(granted, { SERVICE: false, SHARING: false, RESEARCH_TRAINING: false })).toBe(true);
    expect(withdrawsService(granted, { SERVICE: true, SHARING: false, RESEARCH_TRAINING: false })).toBe(false);
    expect(withdrawsService(initial, { SERVICE: false, SHARING: false, RESEARCH_TRAINING: false })).toBe(false);
  });
});

describe("errors", () => {
  it("a submit refused for consent (captured 403, never given) goes to the consent screen with the reason", () => {
    expect(classifySubmitError(apiError("consent-p-submit-without-consent"))).toEqual({ kind: "consent", reason: "missing" });
  });

  it("a submit refused after withdrawal says withdrawn", () => {
    expect(classifySubmitError(apiError("consent-p-submit-after-withdrawal"))).toEqual({ kind: "consent", reason: "withdrawn" });
  });

  it("an outdated text reads outdated, and a 403 with another code is not a consent failure", () => {
    const outdated = new ApiError(403, { detail: { code: "fallguard_consent_required", message: "m", fields: { consent_type: "SERVICE", reason: "outdated" } } }, "x");
    expect(classifySubmitError(outdated)).toEqual({ kind: "consent", reason: "outdated" });
    expect(classifySubmitError(new ApiError(403, { detail: "Access denied. Patient account required." }, "x")).kind).toBe("message");
  });

  it("POST /consents: a stale text version asks again, a missing proxy line says the server's sentence", () => {
    expect(classifyConsentError(apiError("consent-p-consents-stale-version")).kind).toBe("outdated");
    expect(classifyConsentError(apiError("consent-p-consents-proxy-without-line"))).toEqual({
      kind: "proxy",
      message: "Confirm that you are answering for someone else.",
    });
    expect(classifyConsentError(apiError("consent-p-consents-invalid-type")).kind).toBe("message");
    expect(classifyConsentError(new ApiError(401, { detail: "Not authenticated" }, "x"))).toEqual({ kind: "signin" });
    expect(classifyConsentError(new TypeError("offline")).kind).toBe("message");
  });
});

describe("gate-reason sentences", () => {
  const cfg = parseConfig(body("002-p-config"));

  it("come from the server's config (captured), one per code, and never include a raw code", () => {
    expect(Object.keys(cfg.gateReasons).sort()).toEqual(Object.keys(GATE_REASON_SENTENCES).sort());
    for (const sentence of Object.values(cfg.gateReasons)) expect(sentence).toMatch(/^You told us /);
    expect(cfg.consentTextVersion).toBe("consent-v0.1-draft");
  });

  it("the app's own copy is a fallback only and equals what the server sends today", () => {
    expect(GATE_REASON_SENTENCES).toEqual(cfg.gateReasons);
    expect(gateReasonSentences(undefined)).toEqual(GATE_REASON_SENTENCES);
    expect(gateReasonSentences({ GATE_I_WORRY: "Replaced by the clinical lead." }).GATE_I_WORRY).toBe("Replaced by the clinical lead.");
    expect(gateReasonSentences({ GATE_I_WORRY: "Replaced by the clinical lead." }).GATE_I_ONE_FALL).toBe(GATE_REASON_SENTENCES.GATE_I_ONE_FALL);
  });

  it("the result screen lists the gate sentences in words BEFORE the top factors, and shows nothing for a code it has no sentence for", () => {
    const assessment = parseAssessment(body("008-p-submit-gate-raises-tier"));
    const lines = whyLines(assessment, cfg);
    expect(assessment.gateReasons.length).toBeGreaterThan(0);
    assessment.gateReasons.forEach((code, i) => expect(lines[i]).toBe(cfg.gateReasons[code]));
    expect(lines.some((l) => l.startsWith("GATE_"))).toBe(false);
    const unknownCode = { ...assessment, gateReasons: ["GATE_NEW_FROM_THE_FUTURE", ...assessment.gateReasons] };
    expect(whyLines(unknownCode, cfg).some((l) => l.includes("GATE_"))).toBe(false);
    expect(whyLines(unknownCode, undefined)[0]).toBe(GATE_REASON_SENTENCES[assessment.gateReasons[0]]); // config not loaded yet: the fallback
  });
});
