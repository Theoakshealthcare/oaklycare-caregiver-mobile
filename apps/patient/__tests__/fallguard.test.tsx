import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BackHandler, Linking } from "react-native";

import App from "../App";
import { queryClient } from "../src/api/queryClient";
import { session } from "../src/auth";
import { buildSequence, parseConfig, type FgConfig, type FgItem } from "../src/domain/fallguard";
import { DRAFT_KEY } from "../src/services/fallguardDraft";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests, keychainKeys, patientUser, routeFetch, setIntroSeen } from "../test-utils/fakeApi";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

const CONFIG_REPLY = () => capture("fg2/002-p-config");
const config: FgConfig = parseConfig(CONFIG_REPLY().body);
const item = (id: string): FgItem => config.items.find((i) => i.id === id)!;
const reply = (name: string) => () => capture(`fg2/${name}`);
const baseRoutes = (extra = {}) => ({
  "GET /api/v1/fallguard/config": CONFIG_REPLY,
  "GET /api/v1/fallguard/history": () => ({ status: 200, body: [] }),
  // consent is active unless a test says otherwise (the S4 tests below are in "consent (S4)")
  "GET /api/v1/fallguard/consents": reply("consent-p-consents-grant-service-only"),
  ...extra,
});

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const choose = (label: string, role: "radio" | "checkbox" = "radio") => fireEvent.press(screen.getByRole(role, { name: label }));
const tab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));
const optionLabel = (id: string, code: number | string) => item(id).options.find((o) => o.code === code)!.label;

/** From the Fall tab through the three welcome screens and a date of birth to the first question. */
async function startAssessment(dob = { d: "20", m: "5", y: "1946" }) {
  await tab("Fall");
  await press("Assessment");
  for (let i = 1; i <= 3; i += 1) {
    expect(await screen.findByText(`${i} of 3`)).toBeTruthy();
    await press(i < 3 ? "Next" : "Start assessment");
  }
  expect(await screen.findByText("What is your date of birth?")).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Day"), dob.d);
  await fireEvent.changeText(screen.getByLabelText("Month"), dob.m);
  await fireEvent.changeText(screen.getByLabelText("Year"), dob.y);
  await press("Next");
}

interface Plan {
  /** single item: the code to choose (default: the first option). */
  single?: Record<string, number | string>;
  multi?: Record<string, string[]>;
  /** "I don't know" or "Skip, ask my nurse" on a Part B item. */
  unknown?: Record<string, "I don't know" | "Skip, ask my nurse">;
  /** Skip an optional Part C item. */
  skip?: string[];
}

/** Answers the question on screen the way the plan says, through the real controls, and moves on. */
async function answerItem(id: string, plan: Plan) {
  const it = item(id);
  expect(await screen.findByText(it.prompt)).toBeTruthy();
  const unknown = plan.unknown?.[id];
  if (unknown) return await press(unknown);
  if (plan.skip?.includes(id)) return await press("Skip");
  switch (it.type) {
    case "single":
      await choose(optionLabel(id, plan.single?.[id] ?? it.options[0].code));
      break;
    case "multi":
      for (const code of plan.multi?.[id] ?? [String(it.options[0].code)]) await choose(optionLabel(id, code), "checkbox");
      break;
    case "text_list":
      await fireEvent.changeText(screen.getByLabelText(it.prompt), "ginger,  garlic");
      break;
    case "demographics":
      await choose("Female");
      await choose("Primary");
      break;
  }
  await press("Next");
}

const ids = (...parts: string[]) => parts.flatMap((p) => (p.includes("-") ? range(p) : [p]));
function range(p: string): string[] {
  const [from, to] = p.split("-");
  const letter = from[0];
  return Array.from({ length: Number(to.slice(1)) - Number(from.slice(1)) + 1 }, (_, i) => `${letter}${Number(from.slice(1)) + i}`);
}

describe("FallGuard v2.0 patient flow (against the captured backend payloads)", () => {
  let openURL: jest.SpyInstance;
  beforeAll(async () => {
    disableCacheGcForTests(queryClient);
    // The first render of the whole app in a jest worker pays for lazy module loads and a cold JIT, more than half of what
    // path 1 cost on its own (about 0.8 s here, five times that on a CI runner, against a 5 s limit). It is paid here once,
    // off any test's clock. The hook gets its own limit; the tests keep jest's default.
    const warm = await renderSignedIn(baseRoutes());
    await tab("Fall");
    await warm.view.unmount();
    queryClient.clear();
  }, 30_000);
  afterAll(() => queryClient.clear());
  beforeEach(() => {
    openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  });
  afterEach(() => openURL.mockRestore());

  it("the prompts are unique, so the drive below can find each question by its text", () => {
    const prompts = config.items.filter((i) => i.type !== "derived").map((i) => i.prompt);
    expect(new Set(prompts).size).toBe(prompts.length);
  });

  describe("every item, one path through each conditional branch", () => {
    it("path 1, no fall: Part A has 4 questions, B1 is never asked (the old stall), C3 stays hidden, then review and submit", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("006-p-submit-appendix-a") }));
      await startAssessment();
      const plan: Plan = {
        unknown: { B6: "I don't know", B13: "Skip, ask my nurse" },
        multi: { B8: ["DIABETES", "ARTHRITIS"], B14: ["OPIOIDS", "NONE"], B17: ["LOOSE_RUGS"] },
        single: { C2: "DAILY", C5: 0 },
        skip: ["C4"],
      };
      const asked = ids("A1", "A4", "A5", "A6", "B2-B19", "C1", "C2", "C4-C8");
      for (const id of asked) {
        await answerItem(id, plan);
        // the old app showed B1 as question 8 with no choices; it is never on screen and never the next step
        expect(screen.queryByText(item("B1").prompt)).toBeNull();
      }
      expect(screen.queryByText(item("A2").prompt)).toBeNull();
      expect(screen.queryByText(item("C3").prompt)).toBeNull();
      expect(await screen.findByText("Review your answers")).toBeTruthy();
      // the review lists what has no answer, each with Go back: the two unknown Part B items and the skipped C4
      expect(screen.getByText(item("B6").prompt)).toBeTruthy();
      expect(screen.getByText(item("B13").prompt)).toBeTruthy();
      expect(screen.getByText(item("C4").prompt)).toBeTruthy();
      await press("Submit");
      expect(await screen.findByText("High risk")).toBeTruthy();
      const sent: any = calls.find((c) => c.method === "POST" && c.path === "/api/v1/fallguard/submit")!.body;
      expect(sent.date_of_birth).toBe("1946-05-20");
      const byId = Object.fromEntries(sent.answers.map((a: any) => [a.question_id, a.answer]));
      expect(sent.answers.map((a: any) => a.question_id)).toEqual(ids("A1", "A4", "A5", "A6", "B2-B19", "C1", "C2", "C5", "C6", "C7", "C8"));
      expect(byId).toMatchObject({ A1: 0, A4: 0, A5: 0, A6: 0, B2: 0, B6: "UNKNOWN", B13: "UNKNOWN", B8: ["DIABETES", "ARTHRITIS"], B14: ["NONE"], B17: ["LOOSE_RUGS"], C2: "DAILY", C5: 0, C7: ["ginger", "garlic"], C8: { sex: "F", education: "PRIMARY" } });
      expect(byId).not.toHaveProperty("B1");
      expect(byId).not.toHaveProperty("C4");
      expect(sent.answers.some((a: any) => "score" in a)).toBe(false);
      view.unmount();
    });

    it("path 2, a fall in the last 4 weeks: A2, A3, A7, the red-flag check after A7 (all No), and C3 once a walking aid is used", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("006-p-submit-appendix-a") }));
      await startAssessment();
      const plan: Plan = { single: { A1: 1, A7: 1, B2: 1, C2: "SOMETIMES", C5: 0 } };
      for (const id of ids("A1-A7")) await answerItem(id, plan);
      expect(await screen.findByText("Since your fall")).toBeTruthy();
      for (const flag of config.redFlags) expect(screen.getByText(flag.text)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Next" }).props.accessibilityState.disabled).toBe(true);
      for (const no of screen.getAllByRole("radio", { name: /^No: / })) await fireEvent.press(no);
      await press("Next");
      for (const id of ids("B2-B19", "C1", "C2", "C3", "C4-C8")) await answerItem(id, plan);
      expect(await screen.findByText("Review your answers")).toBeTruthy();
      expect(screen.getByText("You answered every question.")).toBeTruthy();
      await press("Submit");
      expect(await screen.findByText("High risk")).toBeTruthy();
      const sent: any = calls.find((c) => c.method === "POST" && c.path === "/api/v1/fallguard/submit")!.body;
      const byId = Object.fromEntries(sent.answers.map((a: any) => [a.question_id, a.answer]));
      expect(byId).toMatchObject({ A1: 1, A2: 0, A3: 0, A7: 1, B2: 1, C3: 0, R1: false, R2: false, R3: false, R4: false, R5: false, R6: false, R7: false });
      // every non-derived item was asked on one of the two paths: A2, A3, A7 and C3 only here
      const allAsked = new Set(buildSequence(config, { A1: 1, A7: 1, B2: 1 }).concat(buildSequence(config, { A1: 0 })));
      expect([...allAsked].filter((s) => s.startsWith("item:")).length).toBe(config.items.filter((i) => i.type !== "derived").length);
      view.unmount();
    });
  });

  describe("controls on the question screens", () => {
    it("Back keeps the answer already given; Next waits for an answer; a required Part A item has no 'I don't know'", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await startAssessment();
      expect(await screen.findByText(item("A1").prompt)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Next" }).props.accessibilityState.disabled).toBe(true);
      expect(screen.queryByRole("button", { name: "I don't know" })).toBeNull();
      expect(screen.getByText("Part A, question 1 of 4")).toBeTruthy();
      await choose(optionLabel("A1", 1));
      expect(screen.getByRole("button", { name: "Next" }).props.accessibilityState.disabled).toBe(false);
      await press("Next");
      expect(await screen.findByText(item("A2").prompt)).toBeTruthy();
      expect(screen.getByText("Part A, question 2 of 7")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Go back" }));
      expect(await screen.findByText(item("A1").prompt)).toBeTruthy();
      expect(screen.getByRole("radio", { name: optionLabel("A1", 1) }).props.accessibilityState.checked).toBe(true);
      view.unmount();
    });

    it("Android's hardware Back steps back one question like the on-screen Back", async () => {
      const addListener = jest.spyOn(BackHandler, "addEventListener");
      const { view } = await renderSignedIn(baseRoutes());
      await startAssessment();
      await choose(optionLabel("A1", 1));
      await press("Next");
      expect(await screen.findByText(item("A2").prompt)).toBeTruthy();
      // Press the hardware Back button: run the handler the screen registered most recently (the last one wins, as on a device).
      const handlers = addListener.mock.calls.filter(([name]) => name === "hardwareBackPress").map(([, fn]) => fn as () => boolean);
      let consumed = false;
      await act(async () => {
        consumed = handlers[handlers.length - 1]!();
      });
      expect(consumed).toBe(true);
      expect(await screen.findByText(item("A1").prompt)).toBeTruthy();
      expect(screen.getByRole("radio", { name: optionLabel("A1", 1) }).props.accessibilityState.checked).toBe(true);
      addListener.mockRestore();
      view.unmount();
    });

    it("Part B offers 'I don't know' and 'Skip, ask my nurse'; Part C says Optional and can be skipped; a multi item's 'None of these' is exclusive", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await startAssessment();
      for (const id of ids("A1", "A4", "A5", "A6")) await answerItem(id, {});
      expect(await screen.findByText(item("B2").prompt)).toBeTruthy();
      expect(screen.getByText("Part B, question 1 of 18")).toBeTruthy();
      expect(screen.getByRole("button", { name: "I don't know" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Skip, ask my nurse" })).toBeTruthy();
      for (const id of ids("B2-B7")) await answerItem(id, {});
      expect(await screen.findByText(item("B8").prompt)).toBeTruthy();
      await choose(optionLabel("B8", "STROKE"), "checkbox");
      await choose(optionLabel("B8", "DIABETES"), "checkbox");
      await choose(optionLabel("B8", "NONE"), "checkbox");
      expect(screen.getByRole("checkbox", { name: optionLabel("B8", "NONE") }).props.accessibilityState.checked).toBe(true);
      expect(screen.getByRole("checkbox", { name: optionLabel("B8", "STROKE") }).props.accessibilityState.checked).toBe(false);
      await choose(optionLabel("B8", "STROKE"), "checkbox");
      expect(screen.getByRole("checkbox", { name: optionLabel("B8", "NONE") }).props.accessibilityState.checked).toBe(false);
      await press("Skip, ask my nurse");
      for (const id of ids("B9-B19", "C1", "C2")) await answerItem(id, {});
      expect(await screen.findByText(item("C4").prompt)).toBeTruthy();
      expect(screen.getByText(/· Optional/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();
      view.unmount();
    });

    it("a date of birth that is not a real date, or is in the future, cannot be used", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await tab("Fall");
      await press("Assessment");
      for (let i = 1; i <= 3; i += 1) await press(i < 3 ? "Next" : "Start assessment");
      await screen.findByText("What is your date of birth?");
      expect(screen.getByRole("button", { name: "Next" }).props.accessibilityState.disabled).toBe(true);
      await fireEvent.changeText(screen.getByLabelText("Day"), "31");
      await fireEvent.changeText(screen.getByLabelText("Month"), "2");
      await fireEvent.changeText(screen.getByLabelText("Year"), "1950");
      expect(screen.getByText(/not a real date/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Next" }).props.accessibilityState.disabled).toBe(true);
      await fireEvent.changeText(screen.getByLabelText("Day"), "1");
      await fireEvent.changeText(screen.getByLabelText("Month"), "1");
      await fireEvent.changeText(screen.getByLabelText("Year"), "2999");
      expect(screen.getByText(/in the future/)).toBeTruthy();
      view.unmount();
    });

    it("under 60 goes to the referral screen with the fixed message and sends nothing", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes());
      await startAssessment({ d: "1", m: "1", y: "1990" });
      expect(await screen.findByText("FallGuard is for people aged 60 and over")).toBeTruthy();
      expect(screen.getByText(config.messages["referral.under60"])).toBeTruthy();
      expect(screen.queryByText(item("A1").prompt)).toBeNull();
      expect(calls.some((c) => c.method === "POST")).toBe(false);
      await press("Contact Oakly for help");
      expect(await screen.findByText(/Contact/i)).toBeTruthy();
      view.unmount();
    });
  });

  describe("red flags and the Urgent screen", () => {
    async function toRedFlags() {
      await startAssessment();
      for (const id of ids("A1-A7")) await answerItem(id, { single: { A1: 1, A7: 1 } });
      expect(await screen.findByText("Since your fall")).toBeTruthy();
    }

    it("any of R2 to R7 yes opens the Urgent screen at once: fixed wording, the call button, nothing to book, no network needed", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes());
      await toRedFlags();
      const before = calls.length;
      await fireEvent.press(screen.getByRole("radio", { name: new RegExp(`^Yes: ${config.redFlags[2].text}`) }));
      expect(await screen.findByText(config.messages["urgent.message"])).toBeTruthy();
      expect(screen.getByText("Urgent")).toBeTruthy();
      expect(calls.length).toBe(before);
      expect(screen.queryByRole("button", { name: /book/i })).toBeNull();
      expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
      expect(screen.queryByRole("button", { name: "I need help now" })).toBeNull();
      expect(screen.getByRole("button", { name: "Alert my carer" })).toBeTruthy(); // wired: see fallguardAlerts.test.tsx
      await press(/Call the emergency number 112/);
      expect(openURL).toHaveBeenCalledWith("tel:112");
      await press("I have read this");
      // back on the red-flag screen with the Yes kept
      expect(await screen.findByText("Since your fall")).toBeTruthy();
      expect(screen.getByRole("radio", { name: new RegExp(`^Yes: ${config.redFlags[2].text}`) }).props.accessibilityState.checked).toBe(true);
      view.unmount();
    });

    it("R1 yes is Urgent too while C5 is unanswered (the cautious default), and the answers are sent as real booleans", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("013-p-submit-r1-blood-thinner") }));
      await toRedFlags();
      await fireEvent.press(screen.getByRole("radio", { name: new RegExp(`^Yes: ${config.redFlags[0].text}`) }));
      expect(await screen.findByText(config.messages["urgent.message"])).toBeTruthy();
      await press("I have read this");
      for (const flag of config.redFlags.slice(1)) await fireEvent.press(screen.getByRole("radio", { name: new RegExp(`^No: ${flag.text}`) }));
      await press("Next");
      for (const id of ids("B2-B19", "C1", "C2")) await answerItem(id, { single: { C2: "DAILY" } });
      await answerItem("C4", { skip: ["C4"] });
      await answerItem("C5", { single: { C5: 1 } });
      await answerItem("C6", {});
      await answerItem("C7", { skip: ["C7"] });
      await answerItem("C8", { skip: ["C8"] });
      await press("Submit");
      // the server says Urgent: the Urgent screen comes first, then the result after "I have read this"
      expect(await screen.findByText(config.messages["urgent.message"])).toBeTruthy();
      await press("I have read this, continue to my result");
      expect(await screen.findByText("Low risk")).toBeTruthy();
      const sent: any = calls.find((c) => c.method === "POST" && c.path === "/api/v1/fallguard/submit")!.body;
      const flags = sent.answers.filter((a: any) => a.question_id.startsWith("R"));
      expect(flags).toHaveLength(7);
      expect(flags.every((a: any) => typeof a.answer === "boolean")).toBe(true);
      expect(flags.find((a: any) => a.question_id === "R1").answer).toBe(true);
      view.unmount();
    });

    it("'I need help now' is on every assessment screen and opens the Urgent screen", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await tab("Fall");
      await press("Assessment");
      expect(screen.getByRole("button", { name: "I need help now" })).toBeTruthy(); // S1
      await press("I need help now");
      expect(await screen.findByText(config.messages["urgent.message"])).toBeTruthy();
      await press("I have read this");
      for (let i = 1; i <= 3; i += 1) await press(i < 3 ? "Next" : "Start assessment");
      expect(await screen.findByText("What is your date of birth?")).toBeTruthy();
      expect(screen.getByRole("button", { name: "I need help now" })).toBeTruthy(); // S5
      await fireEvent.changeText(screen.getByLabelText("Day"), "20");
      await fireEvent.changeText(screen.getByLabelText("Month"), "5");
      await fireEvent.changeText(screen.getByLabelText("Year"), "1946");
      await press("Next");
      expect(await screen.findByText(item("A1").prompt)).toBeTruthy();
      expect(screen.getByRole("button", { name: "I need help now" })).toBeTruthy(); // a question
      view.unmount();
    });

    it("works with no network: from the FallGuard home the bundled wording and 112 show even when the config cannot load", async () => {
      const { view } = await renderSignedIn({
        "GET /api/v1/fallguard/config": () => ({ status: 503, body: { detail: "down" } }),
        "GET /api/v1/fallguard/history": () => ({ status: 503, body: { detail: "down" } }),
      });
      await tab("Fall");
      await press("I need help now");
      expect(await screen.findByText(/Please get medical help now\. Call the emergency number/)).toBeTruthy();
      await press(/Call the emergency number 112/);
      expect(openURL).toHaveBeenCalledWith("tel:112");
      view.unmount();
    });

    it("offers 'Call my emergency contact' only when the profile has one", async () => {
      const withContact = { ...patientUser, patient: { emergency_contact_name: "Placeholder Contact", emergency_contact_phone: "+234 800 000 0000" } as never };
      const { view } = await renderSignedIn(baseRoutes(), withContact);
      await tab("Fall");
      await press("I need help now");
      await screen.findByText(config.messages["urgent.message"]);
      await press(/Call my emergency contact/);
      expect(openURL).toHaveBeenCalledWith("tel:+2348000000000");
      view.unmount();
    });
  });

  describe("results", () => {
    const openFromHistory = async (name: string, extra = {}) => {
      const row = capture(`fg2/${name}`).body;
      const rendered = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/history": () => ({ status: 200, body: [row] }), ...extra }));
      await tab("Fall");
      await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
      return rendered;
    };

    it("the PDF's example: tier word and meaning, why this result (the explain sentences), top 3 actions then all, booking, disclaimer, versions", async () => {
      const { view } = await openFromHistory("006-p-submit-appendix-a");
      expect(await screen.findByText("High risk")).toBeTruthy();
      expect(screen.getByText(config.messages["result.high"])).toBeTruthy();
      expect(await screen.findByText("• Pain or stiffness makes walking harder")).toBeTruthy();
      expect(screen.getByText("• Your usual footwear gives little support or grip")).toBeTruthy();
      expect(screen.getByText("• You use a walking aid")).toBeTruthy();
      // no gate sentence exists yet, and a raw gate code is never shown
      expect(screen.queryByText(/GATE_/)).toBeNull();
      expect(screen.getByText(/A clinical assessment is recommended\. A nurse can visit you/)).toBeTruthy();
      expect(screen.queryByText(/Plan for what to do if you fall/)).toBeNull();
      await press("See all actions");
      expect(await screen.findByText(/Plan for what to do if you fall/)).toBeTruthy();
      expect(screen.getByText(config.messages.disclaimer)).toBeTruthy();
      expect(screen.getByText(/Questions 2\.0\.0, scoring 2\.0\.0, content 2\.0\.0/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Book a nurse visit" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "I need help now" })).toBeTruthy();
      view.unmount();
    });

    it("a provisional result carries the provisional label, and an unknown top factor is shown as a question, not as 'you have it'", async () => {
      const { view } = await openFromHistory("009-p-submit-incomplete");
      expect(await screen.findByText("High risk")).toBeTruthy();
      expect(screen.getByText(config.messages["provisional.label"])).toBeTruthy();
      expect(screen.getByText(`• Not answered: ${item("B2").prompt}`)).toBeTruthy();
      expect(screen.queryByText("• You use a walking aid")).toBeNull();
      view.unmount();
    });

    it("prompt attention (R1 with no blood thinner) is a banner with a booking button, not a tier and not the Urgent screen", async () => {
      const { view } = await openFromHistory("012-p-submit-r1-no-blood-thinner");
      expect(await screen.findByText(config.messages["prompt.message"])).toBeTruthy();
      expect(screen.getByText("Low risk")).toBeTruthy();
      expect(screen.queryByText(config.messages["urgent.message"])).toBeNull();
      expect(screen.getAllByRole("button", { name: "Book a nurse visit" }).length).toBeGreaterThan(0);
      view.unmount();
    });

    it("an urgent result shows the Urgent screen first, then the result", async () => {
      const { view } = await openFromHistory("011-p-submit-urgent");
      expect(await screen.findByText(config.messages["urgent.message"])).toBeTruthy();
      expect(screen.queryByText("Low risk")).toBeNull();
      await press("I have read this, continue to my result");
      expect(await screen.findByText("Low risk")).toBeTruthy();
      view.unmount();
    });

    it("an under-60 result shows the referral message and no tier", async () => {
      const { view } = await openFromHistory("010-p-submit-under-60");
      expect(await screen.findByText(config.messages["referral.under60"])).toBeTruthy();
      expect(screen.queryByText(/risk$/)).toBeNull();
      view.unmount();
    });

    it("history lists past results newest first with the tier, and an earlier 24-question row has no tier", async () => {
      const good = capture("fg2/006-p-submit-appendix-a").body;
      const legacy = { ...good, id: "00000000-0000-4000-8000-0000000000aa", result: null, recommendations: null, questionnaire_version: null, algorithm_version: null, content_version: null, created_at: "2026-10-01T10:00:00" };
      const { view } = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/history": () => ({ status: 200, body: [good, legacy] }) }));
      await tab("Fall");
      await press("My assessments");
      expect(await screen.findByText("My assessments", { selector: undefined } as never)).toBeTruthy();
      expect(await screen.findByText("High risk")).toBeTruthy();
      expect(screen.getByText("Earlier check")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: /^Earlier check/ }));
      expect(await screen.findByText(/earlier check from before FallGuard 2\.0/)).toBeTruthy();
      view.unmount();
    });
  });

  describe("errors", () => {
    // A failed GET is retried twice by the app's query client, with 1 s then 2 s of real backoff before the error shows. The
    // retries still happen (the app's own rule is untouched); only the waiting between them is removed from the tests.
    let appDefaults: ReturnType<typeof queryClient.getDefaultOptions>;
    beforeEach(() => {
      appDefaults = queryClient.getDefaultOptions();
      queryClient.setDefaultOptions({ ...appDefaults, queries: { ...appDefaults.queries, retryDelay: 0 } });
    });
    afterEach(() => queryClient.setDefaultOptions(appDefaults));

    /** Runs the shortest path (no fall, option 1 everywhere, Part C skipped) to the Submit button. */
    async function toSubmit() {
      await startAssessment();
      for (const id of ids("A1", "A4", "A5", "A6", "B2-B19")) await answerItem(id, {});
      for (const id of ids("C1", "C2")) await answerItem(id, {});
      for (const id of ids("C4-C8")) await answerItem(id, { skip: ids("C4-C8") });
      expect(await screen.findByText("Review your answers")).toBeTruthy();
    }

    it("503 SCORING_UNAVAILABLE shows the safety screen with no tier, the emergency number and Try again; the answers stay as a draft; a retry works", async () => {
      let fail = true;
      const { calls, view } = await renderSignedIn(
        baseRoutes({
          "POST /api/v1/fallguard/submit": () => (fail ? { status: 503, body: { detail: { code: "SCORING_UNAVAILABLE", message: config.messages["error.safety"] } } } : capture("fg2/007-p-submit-low")),
        }),
      );
      await toSubmit();
      await press("Submit");
      expect(await screen.findByText("We could not calculate your result")).toBeTruthy();
      expect(screen.getByText(config.messages["error.safety"])).toBeTruthy();
      expect(screen.queryByText(/risk$/)).toBeNull();
      await press(/Call emergency number 112/);
      expect(openURL).toHaveBeenCalledWith("tel:112");
      expect(keychainKeys()).toContain(DRAFT_KEY);
      fail = false;
      await press("Try again");
      expect(await screen.findByText("Low risk")).toBeTruthy();
      // a scored submission clears the draft
      await waitFor(() => expect(keychainKeys()).not.toContain(DRAFT_KEY));
      // the retry is the SAME submit: one Idempotency-Key, so the server can return the first result instead of storing a second
      const submits = calls.filter((c) => c.method === "POST" && c.path === "/api/v1/fallguard/submit");
      expect(submits).toHaveLength(2);
      expect(submits[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      expect(submits[1].idempotencyKey).toBe(submits[0].idempotencyKey);
      view.unmount();
    });

    it("a request that never reached the server is the safety screen too (no connection: no tier is ever invented)", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": () => { throw new TypeError("Network request failed"); } }));
      await toSubmit();
      await press("Submit");
      expect(await screen.findByText("We could not calculate your result")).toBeTruthy();
      view.unmount();
    });

    it("429 says to wait, in the server's words, and stays on the review screen", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("028-p-submit-rate-limited") }));
      await toSubmit();
      await press("Submit");
      expect(await screen.findByText("Too many assessments in the last hour. Please try again later.")).toBeTruthy();
      view.unmount();
    });

    it("a 422 that names an item takes the person to that item with the server's sentence", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("019-p-submit-missing-required") }));
      await toSubmit();
      await press("Submit");
      expect(await screen.findByText("Answer every required question.")).toBeTruthy();
      await press("OK");
      expect(await screen.findByText(item("A5").prompt)).toBeTruthy();
      view.unmount();
    });

    it("an item id the server does not know means the questionnaire changed: the answers go and the questions load again", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("017-p-submit-unknown-question") }));
      await toSubmit();
      const loads = calls.filter((c) => c.path === "/api/v1/fallguard/config").length;
      await press("Submit");
      expect(await screen.findByText(/The questions have been updated since you started/)).toBeTruthy();
      await press("OK");
      expect(await screen.findByText("1 of 3")).toBeTruthy();
      await waitFor(() => expect(calls.filter((c) => c.path === "/api/v1/fallguard/config").length).toBeGreaterThan(loads));
      view.unmount();
    });

    it("a date of birth the server refuses takes the person back to the date of birth", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/submit": reply("023-p-submit-future-date-of-birth") }));
      await toSubmit();
      await press("Submit");
      expect(await screen.findByText("Date of birth is in the future.")).toBeTruthy();
      await press("OK");
      expect(await screen.findByText("What is your date of birth?")).toBeTruthy();
      view.unmount();
    });

    it("a config that cannot load says so and can retry; one this build cannot run says to update the app", async () => {
      let fail = true;
      const first = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/config": () => (fail ? { status: 500, body: { detail: "boom" } } : CONFIG_REPLY()) }));
      await tab("Fall");
      await press("Assessment");
      expect(await screen.findByText("We couldn't load the questions")).toBeTruthy();
      fail = false;
      await press("Try again");
      expect(await screen.findByText("1 of 3")).toBeTruthy();
      first.view.unmount();
      queryClient.clear();
      const newer = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/config": () => ({ status: 200, body: { ...CONFIG_REPLY().body, questionnaire_version: "3.0.0" } }) }));
      await tab("Fall");
      await press("Assessment");
      expect(await screen.findByText(/Please update the Oakly app/)).toBeTruthy();
      newer.view.unmount();
    });
  });

  describe("the draft on this phone", () => {
    it("is saved after every answer, offered as 'Continue my assessment', restored where it stopped, and wiped on sign-out", async () => {
      const first = await renderSignedIn(baseRoutes());
      await startAssessment();
      await answerItem("A1", {});
      await answerItem("A4", { single: { A4: 1 } });
      expect(await screen.findByText(item("A5").prompt)).toBeTruthy();
      await waitFor(() => expect(keychainKeys()).toContain(DRAFT_KEY));
      first.view.unmount();

      // a new launch of the same signed-in app: renderSignedIn would sign out first, which wipes the draft, so this does the rest of it
      await setIntroSeen(true);
      await session.signIn({ accessToken: "access-stored", refreshToken: "refresh-stored" });
      routeFetch({ "GET /api/v1/auth/me": () => ({ status: 200, body: patientUser }), "GET /api/v1/patient/notifications": () => ({ status: 200, body: [] }), "GET /api/v1/booking/patient/bookings": () => ({ status: 200, body: [] }), ...baseRoutes() });
      const view = await render(<App />);
      await screen.findByText(/Hello Ada,/);
      await tab("Fall");
      const resume = await screen.findByRole("button", { name: "Continue my assessment" }, { timeout: 3000 });
      expect(screen.getByRole("button", { name: "Start a new assessment" })).toBeTruthy();
      await fireEvent.press(resume);
      expect(await screen.findByText(item("A5").prompt)).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Go back" }));
      expect(await screen.findByText(item("A4").prompt)).toBeTruthy();
      expect(screen.getByRole("radio", { name: optionLabel("A4", 1) }).props.accessibilityState.checked).toBe(true);
      view.unmount();

      await session.signOut();
      expect(keychainKeys()).not.toContain(DRAFT_KEY);
    });
  });

  describe("the FallGuard home after leaving a questionnaire (AND-02)", () => {
    it("offers 'Continue my assessment' as soon as the person is back on the home, with no relaunch", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await startAssessment();
      await answerItem("A1", {});
      expect(await screen.findByText(item("A4").prompt)).toBeTruthy();
      await waitFor(() => expect(keychainKeys()).toContain(DRAFT_KEY));
      // Back, question by question and through the welcome screens, until the questionnaire is left.
      const home = () => screen.queryByRole("button", { name: "Continue my assessment" }) ?? screen.queryByRole("button", { name: "Assessment" });
      for (let i = 0; i < 10 && !home(); i += 1) await fireEvent.press(screen.getAllByRole("button", { name: "Go back" }).at(-1)!);
      expect(await screen.findByRole("button", { name: "Continue my assessment" }, { timeout: 3000 })).toBeTruthy();
      view.unmount();
    });
  });

  describe("the draft on the server, and reopening a result by id", () => {
    // The captured draft has R1 = yes (which is Urgent while C5 is unanswered, so resuming it opens the Urgent screen); these tests want the
    // plain case, so the red flag is taken out of the captured body.
    const draftBody = () => {
      const body = capture("fg-alerts/026-p-draft-get").body;
      return { ...body, answers: body.answers.filter((a: { question_id: string }) => a.question_id !== "R1") };
    };
    const putDrafts = (calls: { method: string; path: string; body: unknown }[]) => calls.filter((c) => c.method === "PUT" && c.path === "/api/v1/fallguard/draft");

    it("each answer is sent to the server a moment later (one request for a quick run), with the red flags kept out until A7 asks them", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "PUT /api/v1/fallguard/draft": reply("fg-alerts/025-p-draft-put") }));
      await startAssessment({ d: "20", m: "5", y: "1946" });
      await answerItem("A1", {});
      await answerItem("A4", { single: { A4: 1 } });
      await waitFor(() => expect(putDrafts(calls).length).toBeGreaterThan(0), { timeout: 5000 });
      const last = putDrafts(calls).at(-1)?.body as { questionnaire_version: string; date_of_birth: string; answers: { question_id: string; answer: unknown }[]; step: string };
      expect(last.questionnaire_version).toBe(config.questionnaireVersion);
      expect(last.date_of_birth).toBe("1946-05-20");
      expect(last.answers).toEqual([{ question_id: "A1", answer: 0 }, { question_id: "A4", answer: 1 }]);
      expect(last.step).toBe("item:A5");
      view.unmount();
    }, 15_000);

    it("a phone with no draft of its own resumes the server's: 'Continue my assessment' appears and opens where it stopped", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/draft": () => ({ status: 200, body: draftBody() }) }));
      await tab("Fall");
      const resume = await screen.findByRole("button", { name: "Continue my assessment" }, { timeout: 3000 });
      await fireEvent.press(resume);
      expect(await screen.findByText(item("A5").prompt)).toBeTruthy();
      await waitFor(() => expect(keychainKeys()).toContain(DRAFT_KEY)); // and it is kept on this phone too
      view.unmount();
    });

    it("a server draft for another questionnaire version is not offered", async () => {
      const { view } = await renderSignedIn(baseRoutes({ "GET /api/v1/fallguard/draft": () => ({ status: 200, body: { ...draftBody(), questionnaire_version: "1.9.0", compatible: false } }) }));
      await tab("Fall");
      expect(await screen.findByRole("button", { name: "Assessment" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Continue my assessment" })).toBeNull();
      view.unmount();
    });

    it("'Start a new assessment' throws the draft away on the server too", async () => {
      let deleted = false; // the server forgets the draft once it has been deleted, as the real one does
      const { calls, view } = await renderSignedIn(
        baseRoutes({
          "GET /api/v1/fallguard/draft": () => (deleted ? capture("fg-alerts/018-p-draft-get-empty") : { status: 200, body: draftBody() }),
          "DELETE /api/v1/fallguard/draft": () => {
            deleted = true;
            return { status: 204 };
          },
        }),
      );
      await tab("Fall");
      await fireEvent.press(await screen.findByRole("button", { name: "Start a new assessment" }, { timeout: 3000 }));
      expect(await screen.findByText("1 of 3")).toBeTruthy();
      expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/v1/fallguard/draft")).toBe(true);
      expect(keychainKeys()).not.toContain(DRAFT_KEY);
      view.unmount();
    });

    describe("reopening a result", () => {
      const row = () => capture("fg2/006-p-submit-appendix-a").body;
      const byId = (id: string) => `GET /api/v1/fallguard/assessments/${id}/result`;
      const historyOf = () => ({ "GET /api/v1/fallguard/history": () => ({ status: 200, body: [row()] }) });

      it("opens at once from the list's row and is checked against the server by id", async () => {
        const { calls, view } = await renderSignedIn(baseRoutes({ ...historyOf(), [byId(row().id)]: () => ({ status: 200, body: row() }) }));
        await tab("Fall");
        await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
        expect(await screen.findByText("Why this result")).toBeTruthy();
        await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === `/api/v1/fallguard/assessments/${row().id}/result`)).toBe(true));
        view.unmount();
      });

      it("offline: the row the list already has still shows (the person is not locked out of their own result)", async () => {
        const { view } = await renderSignedIn(
          baseRoutes({ ...historyOf(), [byId(row().id)]: () => { throw new TypeError("Network request failed"); } }),
        );
        await tab("Fall");
        await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
        expect(await screen.findByText("Why this result")).toBeTruthy();
        view.unmount();
      });
    });
  });
  describe("consent (S4, SR-10) and the FallGuard settings", () => {
    const switchFor = (name: RegExp) => screen.getByRole("switch", { name });
    const turn = (name: RegExp, on: boolean) => fireEvent(switchFor(name), "valueChange", on);
    const posted = (calls: { method: string; path: string; body: unknown }[]) => calls.filter((c) => c.method === "POST" && c.path === "/api/v1/fallguard/consents");
    const noConsent = { "GET /api/v1/fallguard/consents": reply("consent-p-consents-initial") };

    it("with no consent yet the Assessment button opens S4 with the server's text; only the first is required; Continue records all three and opens the assessment", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ ...noConsent, "POST /api/v1/fallguard/consents": reply("consent-p-consents-grant-service-only") }));
      await tab("Fall");
      await press("Assessment");
      const view0 = capture("fg2/consent-p-consents-initial").body;
      expect(await screen.findByText(view0.intro)).toBeTruthy();
      for (const i of view0.items) expect(screen.getByText(i.text)).toBeTruthy(); // the server's text, as sent, years included
      expect(screen.getByText(/keeps it for 7 years/)).toBeTruthy();
      // nothing is pre-ticked, and Continue waits for the required consent
      expect(switchFor(/Use FallGuard, required/).props.value).toBe(false);
      expect(switchFor(/Share my result.*optional/).props.value).toBe(false);
      expect(switchFor(/Help improve FallGuard, optional/).props.value).toBe(false);
      expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState.disabled).toBe(true);
      await turn(/Use FallGuard, required/, true);
      expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState.disabled).toBe(false);
      await press("Continue");
      expect(await screen.findByText("1 of 3")).toBeTruthy(); // the welcome screens: the assessment opened
      expect(posted(calls)).toHaveLength(1);
      expect(posted(calls)[0].body).toEqual({
        decisions: [{ consent_type: "SERVICE", granted: true }, { consent_type: "SHARING", granted: false }, { consent_type: "RESEARCH_TRAINING", granted: false }],
        text_version: "consent-v0.1-draft",
        given_by_role: "CLIENT",
        proxy_attested: false,
      });
      view.unmount();
    });

    it("someone answering for the person picks who and must tick the proxy line; the choice is sent with it", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ ...noConsent, "POST /api/v1/fallguard/consents": reply("consent-p-consents-grant-service-only") }));
      await tab("Fall");
      await press("Assessment");
      await screen.findByText("Who is answering?");
      expect(screen.queryByText(/I am answering for someone else/)).toBeNull();
      await choose("A family member");
      await turn(/Use FallGuard, required/, true);
      expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState.disabled).toBe(true);
      await choose(capture("fg2/consent-p-consents-initial").body.proxy_line, "checkbox");
      await turn(/Share my result.*optional/, true);
      await press("Continue");
      expect(await screen.findByText("1 of 3")).toBeTruthy();
      expect((posted(calls)[0].body as any)).toMatchObject({ given_by_role: "FAMILY", proxy_attested: true });
      expect((posted(calls)[0].body as any).decisions[1]).toEqual({ consent_type: "SHARING", granted: true });
      view.unmount();
    });

    it("with an active consent the Assessment button goes straight to the welcome (S4 is not asked again)", async () => {
      const { view } = await renderSignedIn(baseRoutes());
      await tab("Fall");
      await waitFor(() => expect(screen.getByRole("button", { name: "Assessment" })).toBeTruthy());
      await press("Assessment");
      expect(await screen.findByText("1 of 3")).toBeTruthy();
      expect(screen.queryByText("Before you start")).toBeNull();
      view.unmount();
    });

    it("the server refusing a submit for consent sends the person to S4; the answers stay, and after agreeing they are back on Review to press Submit again", async () => {
      let consentActive = true;
      let submits = 0;
      const { view } = await renderSignedIn(
        baseRoutes({
          "GET /api/v1/fallguard/consents": () => (consentActive ? capture("fg2/consent-p-consents-grant-service-only") : capture("fg2/consent-p-consents-initial")),
          "POST /api/v1/fallguard/consents": () => {
            consentActive = true;
            return capture("fg2/consent-p-consents-grant-service-only");
          },
          "POST /api/v1/fallguard/submit": () => {
            submits += 1;
            return submits === 1 ? capture("fg2/consent-p-submit-without-consent") : capture("fg2/007-p-submit-low");
          },
        }),
      );
      // the home thought consent was active (another device withdrew it, say): the assessment opens and the SERVER refuses
      await startAssessment();
      for (const id of ids("A1", "A4", "A5", "A6", "B2-B19")) await answerItem(id, {});
      for (const id of ids("C1", "C2")) await answerItem(id, {});
      for (const id of ids("C4-C8")) await answerItem(id, { skip: ids("C4-C8") });
      expect(await screen.findByText("Review your answers")).toBeTruthy();
      consentActive = false;
      await press("Submit");
      expect(await screen.findByText("Before you start")).toBeTruthy();
      expect(keychainKeys()).toContain(DRAFT_KEY); // nothing is lost
      expect(screen.queryByText(/risk$/)).toBeNull(); // and no tier was invented
      await turn(/Use FallGuard, required/, true);
      await press("Continue");
      expect(await screen.findByText("Review your answers")).toBeTruthy();
      await press("Submit");
      expect(await screen.findByText("Low risk")).toBeTruthy();
      view.unmount();
    });

    it("FallGuard settings shows where each consent stands; turning SERVICE off asks first, then withdraws with a text-free request and says FallGuard can no longer be used", async () => {
      const { calls, view } = await renderSignedIn(baseRoutes({ "POST /api/v1/fallguard/consents": reply("consent-p-consents-withdraw-service") }));
      await tab("Fall");
      await press("FallGuard settings");
      expect(await screen.findByText("FallGuard settings")).toBeTruthy();
      expect(await screen.findByText("You agreed")).toBeTruthy();
      expect(screen.getAllByText("You said no")).toHaveLength(2);
      await turn(/Use FallGuard, required/, false);
      await press("Save changes");
      expect(await screen.findByText("Withdraw your agreement?")).toBeTruthy();
      expect(posted(calls)).toHaveLength(0); // nothing is sent until the person confirms
      await press("Withdraw");
      expect(await screen.findByText(/You can no longer use FallGuard until you agree again/)).toBeTruthy();
      expect((posted(calls)[0].body as any).decisions[0]).toEqual({ consent_type: "SERVICE", granted: false });
      view.unmount();
    });

    it("a consent screen that cannot load says so and can retry (the server still decides what is allowed)", async () => {
      let up = false;
      const { view } = await renderSignedIn(
        baseRoutes({ "GET /api/v1/fallguard/consents": () => (up ? capture("fg2/consent-p-consents-initial") : { status: 503, body: { detail: "down" } }) }),
      );
      await tab("Fall");
      await press("FallGuard settings");
      expect(await screen.findByText("We couldn't load the FallGuard consent")).toBeTruthy();
      up = true;
      await press("Try again");
      expect(await screen.findByText("Who is answering?")).toBeTruthy();
      view.unmount();
    });
  });
});
