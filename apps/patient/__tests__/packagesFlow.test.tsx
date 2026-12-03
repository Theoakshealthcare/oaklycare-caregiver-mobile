import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { session } from "../src/auth";
import { queryClient } from "../src/api/queryClient";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests, type RecordedCall } from "../test-utils/fakeApi";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })), dismissBrowser: jest.fn(async () => ({ type: "dismiss" })) }));

const WebBrowser = jest.requireMock("expo-web-browser") as { openBrowserAsync: jest.Mock };

/** The app retries a failed read twice (1 s and 2 s apart) before it shows the error. */
const SLOW = { timeout: 5000 };

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const tick = (name: string) => fireEvent.press(screen.getByRole("checkbox", { name }));
/** A task sheet: open it, tick each task, press Done. */
const tickTasks = async (sheet: string, names: string[]) => {
  await press(sheet);
  for (const name of names) await tick(name);
  await press(/^Done/);
};
const CARER = "Everyday care (done by a carer)";
const NURSE = "Nursing care (done by a nurse)";
const pickRadio = (name: string | RegExp) => fireEvent.press(screen.getByRole("radio", { name }));

const catalogueReply = () => ({ status: 200, body: capture("pk-001-catalogue").body });

/**
 * Answers `POST /packages/quote` with the REAL captured response that matches the request (captured by the backend's
 * `scripts/capture_care_package_quote.py`). Requests the backend was not captured for use the nearest capture; the tests
 * assert the request bodies that were sent and the figures of the capture they were matched to.
 */
const quoteReply = (call: RecordedCall) => {
  const body = call.body as { task_codes: string[]; tier?: string; term_months: number };
  if (body.task_codes.includes("injections_iv") && body.task_codes.includes("bathing_grooming")) return { status: 200, body: capture("pk-005-quote-combo-special-condition").body };
  if (body.tier === "premium" && body.term_months === 6) return { status: 200, body: capture("pk-008-quote-six-months-with-addons").body };
  if (body.tier === "basic" && body.term_months === 3) return { status: 200, body: capture("pk-010-quote-term-3-months").body };
  const base = structuredClone(capture("pk-003-quote-carer-only").body);
  if (body.tier) {
    const chosen = base.options.find((o: any) => o.plan.tier === body.tier);
    base.selected = chosen;
    base.choices_required = chosen.plan.monthly_visits.filter((v: any) => v.choose_one);
  }
  return { status: 200, body: base };
};

const routes = (quote: (call: RecordedCall) => { status: number; body?: unknown } = quoteReply) => ({
  "GET /api/v1/packages/catalogue": catalogueReply,
  "POST /api/v1/packages/quote": quote,
});

const quoteBodies = (calls: RecordedCall[]) => calls.filter((c) => c.path === "/api/v1/packages/quote").map((c) => c.body as Record<string, unknown>);

/** Home to the plans screen the way a person goes: tile, who, tasks, conditions, see packages. */
async function toPlans(tasks: string[], conditions: string[] = []) {
  await press("Care Packages");
  await screen.findByRole("button", { name: "Who is the care for?" });
  await press("Who is the care for?");
  await press("Myself");
  const nurse = tasks.filter((t) => ["Administer injections and IV fluids", "Wound dressing"].includes(t));
  const carer = tasks.filter((t) => !nurse.includes(t));
  if (carer.length) await tickTasks(CARER, carer);
  if (nurse.length) await tickTasks(NURSE, nurse);
  await press(/^Continue/);
  for (const condition of conditions) await tick(condition);
  await press("See my packages");
}

describe("care packages: browse and quote", () => {
  beforeAll(() => disableCacheGcForTests(queryClient));
  beforeEach(() => {
    usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
    WebBrowser.openBrowserAsync.mockClear();
  });
  afterAll(() => queryClient.clear());

  it("opens from the Care Packages tile with the PDF's tasks, and asks nothing about the kind of provider", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await press("Care Packages");
    await screen.findByRole("button", { name: "Who is the care for?" });
    // 12 carer + 12 nurse tasks in two sheets, with the PDF's wording (the plan's typos are normalised by the backend).
    await press(CARER);
    expect(screen.getAllByRole("checkbox")).toHaveLength(12);
    expect(screen.getByRole("checkbox", { name: "Bathing and grooming assistance" })).toBeTruthy();
    await press(/^Done/);
    await press(NURSE);
    expect(screen.getAllByRole("checkbox")).toHaveLength(12);
    expect(screen.getByRole("checkbox", { name: "Administer injections and IV fluids" })).toBeTruthy();
    expect(screen.queryByText(/provider category|type of provider|which kind of/i)).toBeNull();
    expect(quoteBodies(calls)).toHaveLength(0);
    view.unmount();
  });

  it("will not go on without someone to care for and at least one task, and says so in plain words", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await press("Care Packages");
    await screen.findByRole("button", { name: "Who is the care for?" });
    await press(/^Continue/);
    // "Who" shows at its field and again beside the button; the task message sits beside the button.
    expect(screen.getAllByText("Tell us who the care is for")).toHaveLength(2);
    expect(screen.getAllByText("Choose at least one task")).toHaveLength(1);
    expect(screen.queryByText("Health conditions")).toBeNull();
    expect(quoteBodies(calls)).toHaveLength(0);
    view.unmount();
  });

  it("keeps a line for each message above Continue and the who field's error line from the start, so Continue does not move (SP2-05)", async () => {
    const { view } = await renderSignedIn(routes());
    await press("Care Packages");
    await screen.findByRole("button", { name: "Who is the care for?" });
    const line = () => screen.getByTestId("step1-error-line", { includeHiddenElements: true });
    // Before any error: one line per message, empty and hidden (each still takes its height), and the who field's own error line.
    expect(line().children).toHaveLength(2);
    expect(screen.getByTestId("error-space", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("Choose at least one task")).toBeNull();
    // Both messages at once (nothing filled in): they take those same lines, so nothing is added above Continue.
    await press(/^Continue/);
    expect(line().children).toHaveLength(2);
    expect(screen.getAllByText("Tell us who the care is for")).toHaveLength(2);
    expect(screen.getByText("Choose at least one task")).toBeTruthy();
    expect(screen.queryByTestId("error-space", { includeHiddenElements: true })).toBeNull();
    // One message cleared: its line stays, empty again.
    await press("Who is the care for?");
    await press("Mother");
    expect(line().children).toHaveLength(2);
    expect(screen.queryByText("Tell us who the care is for")).toBeNull();
    expect(screen.getByText("Choose at least one task")).toBeTruthy();
    view.unmount();
  });

  it("lists the PDF's relations in the who dropdown", async () => {
    const { view } = await renderSignedIn(routes());
    await press("Care Packages");
    await screen.findByRole("button", { name: "Who is the care for?" });
    await press("Who is the care for?");
    for (const label of ["Myself", "Grandmother", "Mother-in-law", "A Male friend", "A female friend"]) expect(screen.getByRole("button", { name: label })).toBeTruthy();
    view.unmount();
  });

  it("shows the matched family with the server's reason and all three plans priced per month", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await toPlans(["Laundry services"]);
    await screen.findByText("Carers");
    expect(screen.getByText("The tasks you chose are done by carers, so we matched you with the Carers package.")).toBeTruthy();
    for (const [name, price] of [["Carers Basic", "₦170,000"], ["Carers Gold", "₦220,000"], ["Carers Premium", "₦270,000"]]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy();
      expect(screen.getAllByText(price).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("2 carers + 1 nutritionist/dietitian or physiotherapist visit a month")).toBeTruthy();
    // The hours are the owner's provisional figure: said to be so, with no hourly rate.
    expect(screen.getAllByText("Each day: About 4 hours a weekday (to be confirmed)").length).toBe(3);
    expect(screen.getByText("The daily hours shown are what we plan to offer and are still to be confirmed.")).toBeTruthy();
    expect(screen.queryByText(/per hour|an hour/i)).toBeNull();
    // Gold's either/or visit: told that one is chosen at checkout.
    expect(screen.getByText("You choose one specialist visit at checkout: Nutritionist / Dietitian or Physiotherapist. Oakly arranges the visit for you.")).toBeTruthy();
    expect(quoteBodies(calls)[0]).toEqual({ task_codes: ["laundry"], condition_codes: [], term_months: 1, addon_codes: [] });
    expect(screen.getByText("Choose a plan to see your total.")).toBeTruthy();
    view.unmount();
  });

  it("prices the chosen plan and term live from the quote, with the upfront discount", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await toPlans(["Laundry services"]);
    await screen.findByText("Carers");
    await pickRadio("Carers Basic");
    await waitFor(() => expect(quoteBodies(calls).at(-1)).toEqual({ task_codes: ["laundry"], condition_codes: [], term_months: 1, addon_codes: [], tier: "basic" }));
    await screen.findByText("Pay 3 months upfront and save ₦5,000.");

    await pickRadio("3 months, Save ₦5,000");
    await waitFor(() => expect(quoteBodies(calls).at(-1)).toEqual({ task_codes: ["laundry"], condition_codes: [], term_months: 3, addon_codes: [], tier: "basic" }));
    // The figures are the captured ones: 3 x 170,000 = 510,000, minus 5,000.
    await screen.findByText("Total for 3 months");
    expect(screen.getAllByText("₦505,000").length).toBeGreaterThan(0);
    expect(screen.getByText("₦510,000")).toBeTruthy();
    expect(screen.getByText("-₦5,000")).toBeTruthy();
    expect(screen.getByText("Upfront payment discount")).toBeTruthy();
    view.unmount();
  });

  it("adds the extras to the quote and shows the monthly extras and the total", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await toPlans(["Laundry services"]);
    await screen.findByText("Carers");
    await pickRadio("Carers Premium");
    await pickRadio("6 months, Save ₦10,000");
    await tick("Monthly doctor visit, ₦50,000 a month");
    await tick("Monthly nurse visit, ₦30,000 a month");
    await waitFor(() =>
      expect(quoteBodies(calls).at(-1)).toEqual({ task_codes: ["laundry"], condition_codes: [], term_months: 6, addon_codes: ["doctor_visit", "nurse_visit"], tier: "premium" }),
    );
    await screen.findByText("₦80,000 a month");
    expect(screen.getAllByText("Extras")).toHaveLength(2);
    expect(screen.getByText("₦80,000 a month")).toBeTruthy();
    expect(screen.getAllByText("₦2,090,000").length).toBeGreaterThan(0);
    expect(screen.getByText("-₦10,000")).toBeTruthy();
    view.unmount();
  });

  it("sends the ticked conditions, and the Combo says its final price comes at checkout and offers only the doctor visit", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await toPlans(["Bathing and grooming assistance", "Administer injections and IV fluids"], ["Stroke", "Diabetes"]);
    await screen.findByText("Nurses and carers (Combo)");
    expect(quoteBodies(calls)[0]).toEqual({
      task_codes: ["bathing_grooming", "injections_iv"],
      condition_codes: ["stroke", "diabetes"],
      term_months: 1,
      addon_codes: [],
    });
    expect(screen.getByText("You chose tasks for both carers and nurses and a condition that needs both, so we matched you with the Combo package.")).toBeTruthy();
    expect(screen.getAllByText("Final price confirmed at checkout").length).toBeGreaterThan(0);
    expect(screen.getByRole("checkbox", { name: "Monthly doctor visit, ₦50,000 a month" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /nurse visit/i })).toBeNull();
    view.unmount();
  });

  it("'Skip this step' sends no conditions even if some were ticked", async () => {
    const { calls, view } = await renderSignedIn(routes());
    await press("Care Packages");
    await screen.findByRole("button", { name: "Who is the care for?" });
    await press("Who is the care for?");
    await press("Mother");
    await tickTasks(CARER, ["Laundry services"]);
    await press(/^Continue/);
    await tick("Cancer");
    expect(screen.getByText("1 condition ticked.")).toBeTruthy();
    await press("Skip this step");
    await screen.findByText("Your care package");
    await waitFor(() => expect(quoteBodies(calls).at(-1)?.condition_codes).toEqual([]));
    view.unmount();
  });

  it("opens the VIP WhatsApp chat in the in-app browser from the catalogue's own link", async () => {
    const { view } = await renderSignedIn(routes());
    await toPlans(["Laundry services"]);
    await screen.findByText("Custom VIP subscription");
    await press("Chat on WhatsApp");
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://wa.me/353830266153", expect.anything());
    view.unmount();
  });

  it("shows a retry when the quote cannot be read, and recovers", async () => {
    let attempt = 0;
    const { view } = await renderSignedIn(routes(() => (++attempt <= 3 ? { status: 500, body: { detail: "boom" } } : quoteReply({ body: { task_codes: ["laundry"] } } as RecordedCall))));
    await toPlans(["Laundry services"]);
    await screen.findByText("We couldn't load your package", {}, SLOW);
    expect(screen.getByText("Something went wrong on our side. Please try again in a moment.")).toBeTruthy();
    await press("Try again");
    await screen.findByText("Carers");
    expect(screen.getByRole("radio", { name: "Carers Basic" })).toBeTruthy();
    view.unmount();
  });

  it("sends the person back to the start when the server says a task is no longer on offer", async () => {
    const stale = capture("pk-013-error-unknown-task");
    const { view } = await renderSignedIn(routes(() => ({ status: stale.status, body: stale.body })));
    await toPlans(["Laundry services"]);
    await screen.findByText("We couldn't load your package");
    expect(screen.getByText("Something you chose is no longer on offer. Please go back and choose again.")).toBeTruthy();
    await press("Start again");
    await screen.findByRole("button", { name: "Who is the care for?" });
    view.unmount();
  });

  it("shows a retry when the catalogue cannot be read, and no task list", async () => {
    const { view } = await renderSignedIn({ "GET /api/v1/packages/catalogue": () => ({ status: 503, body: { detail: "down" } }) });
    await press("Care Packages");
    await screen.findByText("We couldn't load the care packages", {}, SLOW);
    expect(screen.queryByRole("button", { name: CARER })).toBeNull();
    view.unmount();
  });

  it("signing out forgets the questionnaire: conditions are health data and must not wait for the next person on the phone", async () => {
    usePackageDraft.getState().patch({ forWhom: "Mother", taskCodes: ["laundry"], conditionCodes: ["dementia"] });
    await session.signOut();
    expect(usePackageDraft.getState().draft).toEqual(EMPTY_PACKAGE_DRAFT);
  });

  it("changing an answer drops the plan and extras chosen for the old answers", () => {
    const store = usePackageDraft.getState();
    store.patch({ forWhom: "Myself", taskCodes: ["laundry"], tier: "gold", termMonths: 6, addonCodes: ["doctor_visit"] });
    usePackageDraft.getState().answer({ taskCodes: ["laundry", "wound_dressing"] });
    const draft = usePackageDraft.getState().draft;
    expect(draft.tier).toBeNull();
    expect(draft.addonCodes).toEqual([]);
    // The term is the patient's own choice and stays.
    expect(draft.termMonths).toBe(6);
    expect(draft.taskCodes).toEqual(["laundry", "wound_dressing"]);
  });
});
