import { ApiError, CLIENT_FAILURE_STATUS } from "../src/api/errors";
import { dobFromParts, dobProblem } from "../src/components/fall/DobView";
import {
  ageOn,
  buildSequence,
  buildSubmitBody,
  BUNDLED_MESSAGES,
  BUNDLED_RED_FLAGS,
  canAdvance,
  classifySubmitError,
  createRunnerReducer,
  evaluateRedFlags,
  FgConfigError,
  FgContractError,
  initialRunnerState,
  itemStep,
  missingRequired,
  nextStep,
  parseAssessment,
  parseConfig,
  progressFor,
  pruneHidden,
  redFlagsDue,
  showIfHolds,
  toDraft,
  toggleMulti,
  UNKNOWN,
  unansweredItems,
  usableDraft,
  visibleItems,
  type FgAnswers,
  type FgConfig,
} from "../src/domain/fallguard";
import { capture } from "../test-utils/captures";

const CONFIG_BODY = capture("fg2/002-p-config").body;
const config: FgConfig = parseConfig(CONFIG_BODY);
const item = (id: string) => config.items.find((i) => i.id === id)!;
const requestOf = (name: string) => {
  const file = require(`../test-utils/captures/fg2/${name}.json`);
  return file.request.body as { date_of_birth: string; answers: { question_id: string; answer: unknown }[] };
};

describe("parseConfig (the captured GET /fallguard/config)", () => {
  it("reads the 34 items in order, the 7 red-flag items, the messages, the welcome texts and the number", () => {
    expect(config.items).toHaveLength(34);
    expect(config.items.map((i) => i.order)).toEqual([...config.items.map((i) => i.order)].sort((a, b) => a - b));
    expect(config.items.slice(0, 8).map((i) => i.id)).toEqual(["A1", "A2", "A3", "A4", "A5", "A6", "A7", "B1"]);
    expect(item("B1").type).toBe("derived");
    expect(item("B1").options).toEqual([]);
    expect(config.redFlags.map((r) => r.id)).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7"]);
    expect(config.emergencyNumber).toBe("112");
    expect(config.minAge).toBe(60);
    expect(config.questionnaireVersion).toBe("2.0.0");
    expect(config.welcome).toHaveLength(3);
    expect(config.welcome[2]).toContain("about 8 minutes");
    expect(config.welcome[2]).not.toContain("{minutes}");
  });

  it("keeps the codes as the server wrote them (numbers and strings) and the multi item's exclusive codes", () => {
    expect(item("A1").options.map((o) => o.code)).toEqual([0, 1, 2]);
    expect(item("C2").options.map((o) => o.code)).toEqual(["DAILY", "SOMETIMES", "RARELY"]);
    expect(item("C5").options.map((o) => o.code)).toEqual([0, 1, 9]);
    expect(item("B14").exclusiveCodes).toEqual(["NONE", "NOT_SURE"]);
    expect(item("C8").fields).toEqual({ sex: ["F", "M", "OTHER", "NO_ANSWER"], education: ["NONE", "PRIMARY", "SECONDARY", "TERTIARY", "NO_ANSWER"] });
    expect(item("A2").showIf).toEqual({ item: "A1", op: ">=", value: 1 });
    expect(item("C3").showIf).toEqual({ item: "B2", op: "==", value: 1 });
  });

  it("the bundled offline copy equals what the server sends (red flags and the safety, urgent and result texts)", () => {
    expect(BUNDLED_RED_FLAGS).toEqual(config.redFlags);
    for (const key of Object.keys(BUNDLED_MESSAGES)) expect(BUNDLED_MESSAGES[key]).toBe(CONFIG_BODY.messages[key]);
  });

  it("falls back to the bundled copy for what the server leaves out, and refuses a config it cannot run", () => {
    const sparse = parseConfig({ questionnaire_version: "2.0.0", items: CONFIG_BODY.items });
    expect(sparse.redFlags).toEqual(BUNDLED_RED_FLAGS);
    expect(sparse.messages["urgent.message"]).toBe(BUNDLED_MESSAGES["urgent.message"]);
    expect(sparse.emergencyNumber).toBe("112");
    expect(() => parseConfig(null)).toThrow(FgConfigError);
    expect(() => parseConfig({ ...CONFIG_BODY, items: [] })).toThrow(FgConfigError);
    expect(() => parseConfig({ ...CONFIG_BODY, questionnaire_version: "3.0.0" })).toThrow(expect.objectContaining({ reason: "update" }));
    // an unknown item type is skipped when optional, and refused when required (a safety question must never be dropped silently)
    const odd = (required: boolean) => [...CONFIG_BODY.items, { id: "Z1", part: "C", type: "slider", order: 99, question: "?", required, options: [] }];
    expect(parseConfig({ ...CONFIG_BODY, items: odd(false) }).items.some((i) => i.id === "Z1")).toBe(false);
    expect(() => parseConfig({ ...CONFIG_BODY, items: odd(true) })).toThrow(FgConfigError);
  });
});

describe("show_if and the sequence of steps", () => {
  it("shows A2, A3 and A7 only when A1 is 1 or more, and C3 only when B2 is 1", () => {
    const ids = (a: FgAnswers) => visibleItems(config, a).map((i) => i.id);
    expect(ids({ A1: 0 })).not.toEqual(expect.arrayContaining(["A2"]));
    expect(ids({ A1: 0 })).toEqual(expect.not.arrayContaining(["A2", "A3", "A7", "C3"]));
    expect(ids({ A1: 1 })).toEqual(expect.arrayContaining(["A2", "A3", "A7"]));
    expect(ids({ A1: 2 })).toEqual(expect.arrayContaining(["A2", "A3", "A7"]));
    expect(ids({})).toEqual(expect.not.arrayContaining(["A2"]));
    expect(ids({ B2: 1 })).toContain("C3");
    expect(ids({ B2: 0 })).not.toContain("C3");
    expect(ids({ B2: UNKNOWN })).not.toContain("C3");
  });

  it("evaluates every operator, and treats a condition on a missing or unknown answer as false", () => {
    const at = (op: string, value: unknown, have: unknown) => showIfHolds({ item: "X", op, value }, have === undefined ? {} : { X: have as number });
    expect([at("==", 1, 1), at("==", 1, 0), at("!=", 1, 0), at("!=", 1, 1)]).toEqual([true, false, true, false]);
    expect([at(">=", 1, 1), at(">=", 1, 0), at(">", 1, 2), at(">", 1, 1), at("<=", 1, 1), at("<", 1, 1)]).toEqual([true, false, true, false, true, false]);
    expect([at("in", [1, 2], 2), at("in", [1, 2], 0)]).toEqual([true, false]);
    expect([at(">=", 1, undefined), at(">=", 1, UNKNOWN)]).toEqual([false, false]);
    expect(at("??", 1, 1)).toBe(true); // an operator this build does not know: show the question
    expect(showIfHolds(null, {})).toBe(true);
  });

  it("never asks B1 (the derived age): after A6 with no fall the next question is B2, not an item with no choices", () => {
    // The old app listed B1 as question 8 (A1 to A7 are 1 to 7) and showed it with zero options: the person could not go on.
    const seq = buildSequence(config, { A1: 0 });
    expect(seq).toEqual(["dob", ...["A1", "A4", "A5", "A6"].map(itemStep), ...["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10", "B11", "B12", "B13", "B14", "B15", "B16", "B17", "B18", "B19"].map(itemStep), ...["C1", "C2", "C4", "C5", "C6", "C7", "C8"].map(itemStep), "review"]);
    expect(seq).not.toContain(itemStep("B1"));
    expect(nextStep(config, { A1: 0 }, itemStep("A6"))).toBe(itemStep("B2"));
    expect(nextStep(config, { A1: 1, A7: 0 }, itemStep("A7"))).toBe(itemStep("B2"));
  });

  it("puts the red-flag check right after A7 when A7 is yes, and nowhere else", () => {
    const yes = buildSequence(config, { A1: 1, A7: 1 });
    expect(yes.slice(yes.indexOf(itemStep("A7")), yes.indexOf(itemStep("A7")) + 3)).toEqual([itemStep("A7"), "redflags", itemStep("B2")]);
    expect(buildSequence(config, { A1: 1, A7: 0 })).not.toContain("redflags");
    expect(buildSequence(config, { A1: 0 })).not.toContain("redflags");
    expect(redFlagsDue({ A7: 1 })).toBe(true);
    expect(redFlagsDue({ A7: 0 })).toBe(false);
    expect(redFlagsDue({ A7: "1" as unknown as number })).toBe(false);
  });

  it("drops the answers of items a changed answer has hidden, until nothing more changes", () => {
    expect(pruneHidden(config, { A1: 0, A2: 1, A3: 1, A7: 1, B2: 1, C3: 1 })).toEqual({ A1: 0, B2: 1, C3: 1 });
    expect(pruneHidden(config, { B2: 0, C3: 1 })).toEqual({ B2: 0 });
  });

  it("reports progress by part, and Part A shrinks when no fall is reported", () => {
    expect(progressFor(config, { A1: 0 }, itemStep("A4"))).toMatchObject({ part: "A", inPart: 2, partTotal: 4 });
    expect(progressFor(config, { A1: 1 }, itemStep("A4"))).toMatchObject({ part: "A", inPart: 4, partTotal: 7 });
    expect(progressFor(config, { A1: 0 }, itemStep("B2"))).toMatchObject({ part: "B", inPart: 1, partTotal: 18 });
    expect(progressFor(config, { A1: 0 }, "dob")).toBeNull();
  });
});

describe("answers: required, unknown, multi", () => {
  it("Part A needs an answer, Part B takes an answer or UNKNOWN, Part C is optional", () => {
    expect(canAdvance(item("A1"), undefined)).toBe(false);
    expect(canAdvance(item("A1"), UNKNOWN)).toBe(false);
    expect(canAdvance(item("A1"), 0)).toBe(true);
    expect(canAdvance(item("B2"), undefined)).toBe(false);
    expect(canAdvance(item("B2"), UNKNOWN)).toBe(true);
    expect(canAdvance(item("B8"), [])).toBe(false);
    expect(canAdvance(item("B8"), ["STROKE"])).toBe(true);
    expect(canAdvance(item("C1"), 0)).toBe(true);
    expect(canAdvance(item("C7"), [" "])).toBe(false);
    expect(canAdvance(item("C8"), { sex: "F" })).toBe(true);
  });

  it("lists the missing required items and the unanswered ones for the review screen", () => {
    expect(missingRequired(config, { A1: 1 }).map((i) => i.id)).toEqual(["A2", "A3", "A4", "A5", "A6", "A7"]);
    expect(missingRequired(config, { A1: 0, A4: 0, A5: 0, A6: 0 })).toEqual([]);
    expect(unansweredItems(config, { A1: 0, A4: 0, A5: 0, A6: 0, B2: UNKNOWN }).map((i) => i.id).slice(0, 3)).toEqual(["B2", "B3", "B4"]);
  });

  it("makes 'None of these' and 'I am not sure' exclusive in a multi item", () => {
    const b14 = item("B14");
    expect(toggleMulti(b14, undefined, "SEDATIVES")).toEqual(["SEDATIVES"]);
    expect(toggleMulti(b14, ["SEDATIVES"], "OPIOIDS")).toEqual(["SEDATIVES", "OPIOIDS"]);
    expect(toggleMulti(b14, ["SEDATIVES", "OPIOIDS"], "NONE")).toEqual(["NONE"]);
    expect(toggleMulti(b14, ["NONE"], "PSYCH")).toEqual(["PSYCH"]);
    expect(toggleMulti(b14, ["PSYCH"], "NOT_SURE")).toEqual(["NOT_SURE"]);
    expect(toggleMulti(b14, ["NOT_SURE"], "NONE")).toEqual(["NONE"]);
    expect(toggleMulti(b14, ["PSYCH"], "PSYCH")).toEqual([]);
  });
});

describe("the red-flag check (offline, SR-1)", () => {
  it("any of R2 to R7 is Urgent on its own", () => {
    for (const id of ["R2", "R3", "R4", "R5", "R6", "R7"]) {
      expect(evaluateRedFlags({ [id]: true }, 0)).toEqual({ urgent: true, promptAttention: false, triggered: [id] });
    }
  });

  it("R1 is Urgent unless C5 is exactly 0, in which case it is prompt attention only", () => {
    expect(evaluateRedFlags({ R1: true }, undefined)).toMatchObject({ urgent: true, promptAttention: false, triggered: ["R1"] });
    expect(evaluateRedFlags({ R1: true }, 1)).toMatchObject({ urgent: true });
    expect(evaluateRedFlags({ R1: true }, 9)).toMatchObject({ urgent: true });
    expect(evaluateRedFlags({ R1: true }, 0)).toEqual({ urgent: false, promptAttention: true, triggered: ["R1"] });
  });

  it("only a real true counts, and every item answered yes is listed", () => {
    expect(evaluateRedFlags({ R3: false, R4: false }, 0)).toEqual({ urgent: false, promptAttention: false, triggered: [] });
    expect(evaluateRedFlags({ R3: "yes" as unknown as boolean }, 0).urgent).toBe(false);
    expect(evaluateRedFlags({ R1: true, R6: true }, 0).triggered).toEqual(["R1", "R6"]);
  });
});

describe("buildSubmitBody", () => {
  /** The answers of a captured request, as the runner keeps them. */
  const stateFrom = (name: string) => {
    const req = requestOf(name);
    const answers: FgAnswers = {};
    const redFlags: Record<string, boolean> = {};
    for (const a of req.answers) {
      if (a.question_id.startsWith("R")) redFlags[a.question_id] = a.answer as boolean;
      else answers[a.question_id] = a.answer as never;
    }
    return { req, answers, redFlags };
  };
  const byId = (rows: { question_id: string; answer: unknown }[]) => Object.fromEntries(rows.map((r) => [r.question_id, r.answer]));

  it("rebuilds the PDF's Appendix A request from its answers exactly (ids, codes, lists, order, date of birth)", () => {
    const { req, answers, redFlags } = stateFrom("006-p-submit-appendix-a");
    const body = buildSubmitBody(config, req.date_of_birth, answers, redFlags);
    expect(body).toEqual(req);
    expect(body.answers.some((a) => "score" in a)).toBe(false);
  });

  it("sends real booleans for the red flags asked, only when A7 is yes, and never B1", () => {
    const answers: FgAnswers = { A1: 1, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 1, B2: 0 };
    const body = buildSubmitBody(config, "1950-01-01", answers, { R1: false, R2: false, R3: true, R4: false, R5: false, R6: false, R7: false });
    const sent = byId(body.answers);
    expect(sent.R3).toBe(true);
    expect(sent.R1).toBe(false);
    expect(Object.keys(sent).filter((k) => k.startsWith("R"))).toHaveLength(7);
    expect(sent).not.toHaveProperty("B1");
    expect(byId(buildSubmitBody(config, "1950-01-01", { ...answers, A7: 0 }, { R3: true }).answers)).not.toHaveProperty("R3");
  });

  it("sends UNKNOWN for a Part B item that is unknown or was left blank, and leaves optional Part C items out", () => {
    const answers: FgAnswers = { A1: 0, A4: 0, A5: 0, A6: 0, B2: UNKNOWN, B8: UNKNOWN, B14: ["NOT_SURE"] };
    const sent = byId(buildSubmitBody(config, "1950-01-01", answers, {}).answers);
    expect(sent.B2).toBe("UNKNOWN");
    expect(sent.B3).toBe("UNKNOWN");
    expect(sent.B8).toBe("UNKNOWN");
    expect(sent.B14).toEqual(["NOT_SURE"]);
    expect(Object.keys(sent).filter((k) => k.startsWith("C"))).toEqual([]);
  });

  it("sends C7 as a trimmed list and C8 with only the fields chosen, and drops the answer of a hidden item", () => {
    const answers: FgAnswers = { A1: 0, A2: 1, A4: 0, A5: 0, A6: 0, C7: [" ginger ", "", "garlic"], C8: { sex: "F" }, C3: 1 };
    const sent = byId(buildSubmitBody(config, "1950-01-01", answers, {}).answers);
    expect(sent.C7).toEqual(["ginger", "garlic"]);
    expect(sent.C8).toEqual({ sex: "F" });
    expect(sent).not.toHaveProperty("A2");
    expect(sent).not.toHaveProperty("C3");
  });
});

describe("parseAssessment (captured submit and history bodies)", () => {
  const response = (name: string) => capture(`fg2/${name}`).body;

  it("reads the PDF example: HIGH, consequence flag, gate reasons, top factors, recommendations, versions", () => {
    const a = parseAssessment(response("006-p-submit-appendix-a"));
    expect(a).toMatchObject({ kind: "scored", tier: "HIGH", urgent: false, promptAttention: false, provisional: false, consequenceFlag: true, pharmacistReviewFlag: false });
    expect(a.gateReasons).toEqual(["GATE_I_ONE_FALL", "GATE_I_UNSTEADY", "GATE_I_WORRY"]);
    expect(a.topFactors).toEqual(["B5", "B7", "B2"]);
    expect(a.topRecommendations.map((r) => r.id)).toEqual(["REC-CLINICAL", "REC-EXERCISE", "REC-BOOK-NURSE"]);
    expect(a.allRecommendations.length).toBeGreaterThan(3);
    expect([a.questionnaireVersion, a.algorithmVersion, a.contentVersion]).toEqual(["2.0.0", "2.0.0", "2.0.0"]);
  });

  it("reads a gate that raised the tier, a provisional result, an urgent one, a prompt-attention one and an under-60 one", () => {
    expect(parseAssessment(response("008-p-submit-gate-raises-tier"))).toMatchObject({ tier: "HIGH", promptAttention: true });
    const provisional = parseAssessment(response("009-p-submit-incomplete"));
    expect(provisional).toMatchObject({ tier: "HIGH", provisional: true });
    expect(provisional.unknownItems).toHaveLength(18);
    expect(parseAssessment(response("011-p-submit-urgent"))).toMatchObject({ urgent: true, tier: "LOW", redFlagsTriggered: ["R3"] });
    expect(parseAssessment(response("012-p-submit-r1-no-blood-thinner"))).toMatchObject({ urgent: false, promptAttention: true, redFlagsTriggered: ["R1"] });
    expect(parseAssessment(response("013-p-submit-r1-blood-thinner"))).toMatchObject({ urgent: true, promptAttention: false });
    const under = parseAssessment(response("010-p-submit-under-60"));
    expect(under).toMatchObject({ kind: "under60", tier: null });
    expect(under.allRecommendations).toEqual([]);
  });

  it("reads history rows, including a row of the retired 24-question screener (result null, no tier)", () => {
    const rows: unknown[] = response("027-p-history");
    expect(parseAssessment(rows[0]).kind).toBe("scored");
    expect(parseAssessment({ ...(rows[0] as object), result: null, recommendations: null, questionnaire_version: null })).toMatchObject({ kind: "legacy", tier: null, urgent: false });
  });

  it("never guesses a tier: a scored result without a valid tier is refused", () => {
    const good = response("006-p-submit-appendix-a");
    expect(() => parseAssessment({ ...good, result: { ...good.result, final_tier: "MODERATE" } })).toThrow(FgContractError);
    expect(() => parseAssessment({ ...good, result: { ...good.result, final_tier: null } })).toThrow(FgContractError);
    expect(() => parseAssessment({ ...good, result: "x" })).toThrow(FgContractError);
    expect(() => parseAssessment(null)).toThrow(FgContractError);
  });
});

describe("classifySubmitError (the server's 422, 429 and 503 shapes)", () => {
  const refusal = (name: string) => {
    const file = require(`../test-utils/captures/fg2/${name}.json`);
    return new ApiError(file.response.status_code, file.response.body, "");
  };

  it("sends a 422 that names an item to that item, with the server's sentence", () => {
    expect(classifySubmitError(refusal("019-p-submit-missing-required"))).toEqual({ kind: "item", itemId: "A5", message: "Answer every required question." });
    expect(classifySubmitError(refusal("018-p-submit-invalid-option"))).toMatchObject({ kind: "item", itemId: "A1" });
    expect(classifySubmitError(refusal("020-p-submit-red-flag-not-boolean"))).toMatchObject({ kind: "item" });
    expect(classifySubmitError(refusal("021-p-submit-part-c-invalid"))).toMatchObject({ kind: "item" });
  });

  it("reloads the questions for an unknown item id, and asks for the date of birth again", () => {
    expect(classifySubmitError(refusal("017-p-submit-unknown-question"))).toMatchObject({ kind: "reload" });
    expect(classifySubmitError(refusal("022-p-submit-no-date-of-birth"))).toEqual({ kind: "dob", message: "Date of birth is needed to work out the age." });
    expect(classifySubmitError(refusal("023-p-submit-future-date-of-birth"))).toMatchObject({ kind: "dob" });
  });

  it("makes a 429 a wait with the server's sentence, and plain messages of the rest of the 422s", () => {
    expect(classifySubmitError(refusal("028-p-submit-rate-limited"))).toEqual({ kind: "wait", message: "Too many assessments in the last hour. Please try again later." });
    expect(classifySubmitError(refusal("015-p-submit-empty"))).toEqual({ kind: "message", message: "Answer at least one question." });
    expect(classifySubmitError(refusal("016-p-submit-duplicate-question"))).toMatchObject({ kind: "item", itemId: "A1" });
    // FastAPI's own list-shaped 422
    expect(classifySubmitError(refusal("024-p-submit-bad-body"))).toMatchObject({ kind: "message" });
  });

  it("shows the safety screen (never a tier) for a 503 SCORING_UNAVAILABLE, a 5xx, no connection and an unreadable answer", () => {
    const unavailable = new ApiError(503, { detail: { code: "SCORING_UNAVAILABLE", message: BUNDLED_MESSAGES["error.safety"] } }, "");
    expect(classifySubmitError(unavailable)).toEqual({ kind: "safety" });
    expect(classifySubmitError(new ApiError(500, { detail: "Internal Server Error" }, ""))).toEqual({ kind: "safety" });
    expect(classifySubmitError(new ApiError(0, null, ""))).toEqual({ kind: "safety" });
    expect(classifySubmitError(new ApiError(CLIENT_FAILURE_STATUS, null, ""))).toEqual({ kind: "safety" });
    expect(classifySubmitError(new FgContractError("x"))).toEqual({ kind: "safety" });
    expect(classifySubmitError(new Error("boom"))).toEqual({ kind: "safety" });
    expect(classifySubmitError(new ApiError(401, { detail: "Not authenticated" }, ""))).toEqual({ kind: "signin" });
  });
});

describe("date of birth", () => {
  const noon = (iso: string) => new Date(`${iso}T12:00:00`);
  it("works out whole years on the day, and refuses what is not a calendar date", () => {
    expect(ageOn("1946-05-20", noon("2026-05-19"))).toBe(79);
    expect(ageOn("1946-05-20", noon("2026-05-20"))).toBe(80);
    expect(ageOn("2026-02-30")).toBeNull();
    expect(ageOn("nope")).toBeNull();
    expect(dobFromParts("5", "7", "1950")).toBe("1950-07-05");
    expect(dobFromParts("31", "02", "1950")).toBe("");
    expect(dobFromParts("1", "1", "95")).toBe("");
  });

  it("says why a typed date cannot be used once the year is complete", () => {
    const today = noon("2026-11-29");
    expect(dobProblem("", "", "", today)).toBeNull();
    expect(dobProblem("1", "1", "19", today)).toBeNull();
    expect(dobProblem("", "", "1950", today)).toBeNull(); // SP-14: only the year typed so far, nothing to judge yet
    expect(dobProblem("31", "", "1950", today)).toBeNull();
    expect(dobProblem("31", "2", "1950", today)).toMatch(/not a real date/);
    expect(dobProblem("1", "1", "2030", today)).toMatch(/future/);
    expect(dobProblem("1", "1", "1800", today)).toMatch(/check the year/);
    expect(dobProblem("1", "1", "1950", today)).toBeNull();
  });
});

describe("the runner reducer", () => {
  const reduce = createRunnerReducer(config);
  const run = (actions: Parameters<typeof reduce>[1][]) => actions.reduce(reduce, initialRunnerState);
  const toFlow = [{ type: "welcomeNext" }, { type: "welcomeNext" }, { type: "welcomeNext" }] as const;

  it("shows the three welcome screens, then the date of birth", () => {
    const s = run([...toFlow]);
    expect(s).toMatchObject({ stage: "flow", step: "dob" });
    expect(run([{ type: "welcomeNext" }, { type: "welcomeBack" }]).welcome).toBe(0);
    expect(reduce({ ...s }, { type: "back" })).toMatchObject({ stage: "welcome", welcome: 2 });
  });

  it("goes to the referral screen under 60 and on to A1 at 60 or over", () => {
    const today = new Date("2026-11-29T12:00:00");
    expect(run([...toFlow, { type: "setDob", dob: "1990-01-01" }, { type: "next", today }]).step).toBe("referral");
    expect(run([...toFlow, { type: "setDob", dob: "1966-11-30" }, { type: "next", today }]).step).toBe("referral");
    expect(run([...toFlow, { type: "setDob", dob: "1966-11-29" }, { type: "next", today }]).step).toBe(itemStep("A1"));
  });

  it("Back walks the way the person went and keeps every answer; a changed A1 hides A2, A3 and A7", () => {
    let s = run([...toFlow, { type: "setDob", dob: "1950-01-01" }, { type: "next" }, { type: "answer", id: "A1", value: 1 }, { type: "next" }, { type: "answer", id: "A2", value: 1 }, { type: "next" }]);
    expect(s.step).toBe(itemStep("A3"));
    s = reduce(s, { type: "back" });
    expect(s.step).toBe(itemStep("A2"));
    expect(s.answers).toEqual({ A1: 1, A2: 1 });
    s = reduce(s, { type: "back" });
    s = reduce(s, { type: "answer", id: "A1", value: 0 });
    expect(s.answers).toEqual({ A1: 0 });
    expect(reduce(s, { type: "next" }).step).toBe(itemStep("A4"));
  });

  describe("a question opened from the review screen", () => {
    const atReview = { ...run([...toFlow, { type: "setDob", dob: "1950-01-01" }, { type: "next" }]), step: "review", trail: [itemStep("C8")] };

    it("Back returns to the review screen", () => {
      const s = reduce(atReview, { type: "goto", step: itemStep("B3") });
      expect(s.step).toBe(itemStep("B3"));
      expect(reduce(s, { type: "back" }).step).toBe("review");
    });

    it("Next after answering returns to the review screen, not on to the question after it", () => {
      let s = reduce(atReview, { type: "goto", step: itemStep("B3") });
      s = reduce(s, { type: "answer", id: "B3", value: 1 });
      s = reduce(s, { type: "next" });
      expect(s.step).toBe("review");
      expect(s.answers.B3).toBe(1);
    });

    it("Back clears the detour, so a later Next from a normal question walks on in order", () => {
      let s = reduce(atReview, { type: "goto", step: itemStep("B3") });
      s = reduce(s, { type: "back" });
      expect(s.returnTo).toBeUndefined();
      s = { ...s, step: itemStep("B3") };
      expect(reduce(s, { type: "next" }).step).toBe(nextStep(config, s.answers, itemStep("B3")));
    });
  });

  it("resets to the start", () => {
    const saved = run([...toFlow, { type: "setDob", dob: "1950-01-01" }, { type: "next" }, { type: "answer", id: "A1", value: 0 }]);
    expect(reduce(saved, { type: "reset" })).toEqual(initialRunnerState);
  });
});

describe("the saved draft", () => {
  const state = { ...initialRunnerState, stage: "flow" as const, step: itemStep("A4"), answers: { A1: 0 } };
  const now = Date.parse("2026-11-29T10:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  it("is usable for the same person and questionnaire within 30 days", () => {
    const draft = toDraft(state, "user-1", "2.0.0", now);
    expect(usableDraft(JSON.parse(JSON.stringify(draft)), "user-1", "2.0.0", now + 29 * day)).toEqual(draft);
  });
  it("is dropped after 30 days, for another person, for another questionnaire version, or when it is not a draft", () => {
    const draft = toDraft(state, "user-1", "2.0.0", now);
    expect(usableDraft(draft, "user-1", "2.0.0", now + 31 * day)).toBeNull();
    expect(usableDraft(draft, "user-2", "2.0.0", now)).toBeNull();
    expect(usableDraft(draft, "user-1", "2.1.0", now)).toBeNull();
    expect(usableDraft({ ...draft, state: { ...state, stage: "welcome" } }, "user-1", "2.0.0", now)).toBeNull();
    expect(usableDraft(null, "user-1", "2.0.0", now)).toBeNull();
    expect(usableDraft("x", "user-1", "2.0.0", now)).toBeNull();
  });
});
