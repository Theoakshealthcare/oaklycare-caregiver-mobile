import { ApiError } from "../src/api/errors";
import {
  classifyAlertError,
  fromServerDraft,
  initialRunnerState,
  isFinalEventRefusal,
  newerDraft,
  redFlagEvent,
  toDraft,
  toServerDraft,
  type RunnerState,
} from "../src/domain/fallguard";
import { newUuid } from "../src/domain/ids";
import { capture } from "../test-utils/captures";

const fail = (name: string, retryAfter: number | null = null) => {
  const { status, body } = capture(`fg-alerts/${name}`);
  return new ApiError(status, body, "x", retryAfter);
};

describe("classifyAlertError (every answer is read from a captured response)", () => {
  it("403 for SHARING asks for the consent; the reason is kept", () => {
    expect(classifyAlertError(fail("024-p-alert-service-consent-only"))).toEqual({ kind: "consent", reason: "missing" });
  });
  it("a 403 for any other consent is not a sharing prompt", () => {
    const e = new ApiError(403, { detail: { code: "fallguard_consent_required", message: "m", fields: { consent_type: "SERVICE", reason: "missing" } } }, "x");
    expect(classifyAlertError(e).kind).toBe("error");
  });
  it("409 no carer, 429 wait (with Retry-After), 502 not delivered keep the server's sentence", () => {
    expect(classifyAlertError(fail("052-p-alert-no-carer"))).toEqual({
      kind: "no_carer",
      message: "You have no carer booked for now or the next two days. Call the emergency number, or someone you trust.",
    });
    expect(classifyAlertError(fail("057-p-alert-rate-limited", 300))).toMatchObject({ kind: "wait", seconds: 300 });
    expect(classifyAlertError(fail("060-p2-alert-not-delivered"))).toEqual({
      kind: "not_delivered",
      message: "We could not reach your carer. Call them, or call the emergency number.",
    });
  });
  it("no connection says so; a 401 signs in; a 5xx and anything unknown are the generic sentence (never 'alerted')", () => {
    expect(classifyAlertError(new ApiError(0, null, "net")).kind).toBe("offline");
    expect(classifyAlertError(new ApiError(401, null, "x"))).toEqual({ kind: "signin" });
    expect(classifyAlertError(new ApiError(503, null, "x"))).toMatchObject({ kind: "error" });
    expect(classifyAlertError(new Error("boom"))).toMatchObject({ kind: "error" });
  });
});

describe("redFlagEvent", () => {
  const base = { c5: undefined as unknown, action: "DISMISSED" as const, id: "11111111-1111-4111-8111-111111111111", now: new Date("2026-12-01T10:00:00Z") };
  it("carries item ids only, de-duplicated, with the phone's time and the id", () => {
    expect(redFlagEvent({ ...base, triggered: ["R3", "R3", "R2"] })).toEqual({
      triggered: ["R3", "R2"], action: "DISMISSED", occurred_at: "2026-12-01T10:00:00.000Z", client_event_id: base.id, on_demand: false,
    });
  });
  it("sends c5 only when it is a real choice (0, 1 or 9)", () => {
    expect(redFlagEvent({ ...base, triggered: ["R1"], c5: 0 }).c5).toBe(0);
    expect(redFlagEvent({ ...base, triggered: ["R1"], c5: 9 }).c5).toBe(9);
    for (const bad of ["UNKNOWN", 5, true, undefined, null]) expect("c5" in redFlagEvent({ ...base, triggered: ["R1"], c5: bad })).toBe(false);
  });
  it("the help button (no item yes) is an on-demand event", () => {
    expect(redFlagEvent({ ...base, triggered: [] }).on_demand).toBe(true);
  });
});

describe("isFinalEventRefusal: which failed sends are dropped from the queue", () => {
  it("the server understood and said no (422, 409, 404): drop. Anything that may succeed later: keep", () => {
    for (const status of [422, 409, 404, 400]) expect(isFinalEventRefusal(new ApiError(status, null, "x"))).toBe(true);
    for (const status of [0, -1, 401, 403, 429, 500, 502, 503]) expect(isFinalEventRefusal(new ApiError(status, null, "x"))).toBe(false);
    expect(isFinalEventRefusal(new Error("x"))).toBe(false);
  });
});

describe("server draft mapping", () => {
  const state: RunnerState = {
    ...initialRunnerState,
    stage: "flow",
    step: "item:A5",
    trail: ["dob", "item:A1", "item:A2"],
    dob: "1946-05-20",
    answers: { A1: 1, A7: 1, B8: ["DIABETES"] },
    redFlags: { R1: true, R2: false },
  };
  it("toServerDraft: one answers list with the red flags as booleans, the step and the trail", () => {
    expect(toServerDraft(state, "2.0.0")).toEqual({
      questionnaire_version: "2.0.0",
      date_of_birth: "1946-05-20",
      answers: [
        { question_id: "A1", answer: 1 }, { question_id: "A7", answer: 1 }, { question_id: "B8", answer: ["DIABETES"] },
        { question_id: "R1", answer: true }, { question_id: "R2", answer: false },
      ],
      step: "item:A5",
      trail: ["dob", "item:A1", "item:A2"],
    });
  });
  it("red flags that A7 did not ask are not kept; the welcome stage and an under-60 run are not kept at all", () => {
    expect(toServerDraft({ ...state, answers: { A1: 1 } }, "2.0.0")?.answers.map((a) => a.question_id)).toEqual(["A1"]);
    expect(toServerDraft({ ...state, stage: "welcome" }, "2.0.0")).toBeNull();
    expect(toServerDraft({ ...state, step: "referral" }, "2.0.0")).toBeNull();
  });
  it("an unfinished date of birth is sent as null", () => {
    expect(toServerDraft({ ...state, dob: "1946-05" }, "2.0.0")?.date_of_birth).toBeNull();
  });
  it("fromServerDraft round-trips the captured GET /draft body back into the runner's state", () => {
    const { body } = capture("fg-alerts/026-p-draft-get");
    const draft = fromServerDraft(body, "user-1", body.questionnaire_version);
    expect(draft).not.toBeNull();
    expect(draft?.state).toMatchObject({ stage: "flow", step: "item:A5", dob: "1946-05-20", answers: { A1: 1, A7: 1, B8: ["DIABETES"] }, redFlags: { R1: true } });
    expect(draft?.state.trail).toEqual(["dob", "item:A1", "item:A2", "item:A3", "item:A4"]);
    expect(draft?.userId).toBe("user-1");
    expect(draft?.savedAt).toBe(Date.parse(`${body.updated_at}Z`)); // the server's UTC time with no zone, read as UTC
  });
  it("a draft that cannot be resumed here is null: another version, not compatible, malformed", () => {
    const { body } = capture("fg-alerts/026-p-draft-get");
    expect(fromServerDraft(body, "u", "9.9.9")).toBeNull();
    expect(fromServerDraft({ ...body, compatible: false }, "u", body.questionnaire_version)).toBeNull();
    expect(fromServerDraft({ ...body, step: null }, "u", body.questionnaire_version)).toBeNull();
    expect(fromServerDraft(null, "u", "2.0.0")).toBeNull();
  });
  it("the newer copy wins; a tie keeps the phone's", () => {
    const at = (n: number) => toDraft(state, "u", "2.0.0", n);
    expect(newerDraft(at(5), at(9)).from).toBe("server");
    expect(newerDraft(at(9), at(5)).from).toBe("local");
    expect(newerDraft(at(5), at(5)).from).toBe("local");
    expect(newerDraft(null, at(5)).from).toBe("server");
    expect(newerDraft(null, null)).toEqual({ draft: null, from: null });
  });
});

describe("newUuid", () => {
  it("is a version-4 UUID and does not repeat", () => {
    const ids = new Set(Array.from({ length: 50 }, newUuid));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
