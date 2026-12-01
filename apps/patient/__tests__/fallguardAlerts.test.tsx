import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Linking } from "react-native";

import { queryClient } from "../src/api/queryClient";
import { redFlagEvent } from "../src/domain/fallguard";
import { EVENT_QUEUE_KEY, eventQueueForTests, flushEvents, queueEvent } from "../src/services/fallguardEventQueue";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests, keychainKeys, routeFetch, type RecordedCall } from "../test-utils/fakeApi";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

const reply = (name: string) => () => capture(`fg-alerts/${name}`);
const config = () => capture("fg2/002-p-config");
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const tab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));

const base = (extra = {}) => ({
  "GET /api/v1/fallguard/config": config,
  "GET /api/v1/fallguard/history": () => ({ status: 200, body: [] }),
  "GET /api/v1/fallguard/consents": () => capture("fg2/consent-p-consents-grant-service-only"),
  "GET /api/v1/fallguard/draft": reply("018-p-draft-get-empty"),
  "POST /api/v1/fallguard/red-flag-events": reply("003-p-redflag-urgent"),
  ...extra,
});

async function openUrgent(extra = {}) {
  const shown = await renderSignedIn(base(extra));
  await tab("Fall");
  await press("I need help now");
  expect(await screen.findByText("Urgent")).toBeTruthy();
  return shown;
}

const events = (calls: RecordedCall[]) => calls.filter((c) => c.path === "/api/v1/fallguard/red-flag-events").map((c) => c.body as Record<string, unknown>);

describe("Urgent screen: Alert my carer and the red-flag record (captured backend answers)", () => {
  let openURL: jest.SpyInstance;
  beforeAll(() => disableCacheGcForTests(queryClient));
  afterAll(() => queryClient.clear());
  beforeEach(() => {
    openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  });
  afterEach(() => {
    openURL.mockRestore();
    queryClient.clear();
  });

  it("the buttons come in the PDF's order: call, alert my carer, then 'I have read this'", async () => {
    const { view } = await openUrgent();
    const names = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel);
    expect(names.indexOf("Alert my carer")).toBeGreaterThan(names.findIndex((n) => /Call the emergency number/.test(n)));
    expect(names.indexOf("I have read this")).toBeGreaterThan(names.indexOf("Alert my carer"));
    view.unmount();
  });

  it("sent: the carer is only 'alerted' after a 200, with one Idempotency-Key, and the event says CARER_ALERTED (on demand, no item)", async () => {
    const { calls, view } = await openUrgent({ "POST /api/v1/fallguard/alert-carer": reply("054-p-alert-sent") });
    await press("Alert my carer");
    expect(await screen.findByText("We have alerted your carer.")).toBeTruthy();
    const alerts = calls.filter((c) => c.path === "/api/v1/fallguard/alert-carer");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.getByRole("button", { name: "Your carer has been alerted" }).props.accessibilityState.disabled).toBe(true);
    await waitFor(() => expect(events(calls)).toHaveLength(1));
    expect(events(calls)[0]).toMatchObject({ action: "CARER_ALERTED", triggered: [], on_demand: true });
    expect(JSON.stringify(events(calls)[0])).not.toMatch(/answer|dob|birth/i); // ids and an action only
    view.unmount();
  });

  it.each([
    ["no carer booked (409)", "052-p-alert-no-carer", "You have no carer booked for now or the next two days. Call the emergency number, or someone you trust."],
    ["not delivered (502)", "060-p2-alert-not-delivered", "We could not reach your carer. Call them, or call the emergency number."],
    ["rate limited (429)", "057-p-alert-rate-limited", "Your carer was alerted a moment ago. Please wait before sending another."],
  ])("%s: the server's sentence is shown, never 'alerted', and the call button stays", async (_label, file, sentence) => {
    const { view } = await openUrgent({ "POST /api/v1/fallguard/alert-carer": reply(file) });
    await press("Alert my carer");
    expect(await screen.findByText(sentence)).toBeTruthy();
    expect(screen.queryByText("We have alerted your carer.")).toBeNull();
    expect(screen.getByRole("button", { name: /Call the emergency number 112/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alert my carer" }).props.accessibilityState.disabled).toBeFalsy(); // the person may try again
    view.unmount();
  });

  it("no connection: says so and keeps the call button (the alert needs the network, the call does not)", async () => {
    const { view } = await openUrgent({
      "POST /api/v1/fallguard/alert-carer": () => {
        throw new TypeError("Network request failed"); // what React Native's fetch throws when there is no connection
      },
    });
    await press("Alert my carer");
    expect(await screen.findByText(/no internet connection, so we could not alert your carer/)).toBeTruthy();
    expect(screen.queryByText("We have alerted your carer.")).toBeNull();
    view.unmount();
  });

  it("the first press without a sharing consent shows the server's sharing text; agreeing records SHARING and sends the alert", async () => {
    let consented = false;
    const sharing = capture("fg-alerts/021-p-consents-get").body;
    const { calls, view } = await openUrgent({
      "GET /api/v1/fallguard/consents": () => ({ status: 200, body: sharing }),
      "POST /api/v1/fallguard/consents": () => {
        consented = true;
        return capture("fg-alerts/051-p-consents-grant-sharing");
      },
      "POST /api/v1/fallguard/alert-carer": () => (consented ? capture("fg-alerts/054-p-alert-sent") : capture("fg-alerts/024-p-alert-service-consent-only")),
    });
    await press("Alert my carer");
    const sharingText = sharing.items.find((i: { type: string }) => i.type === "SHARING").text as string;
    expect(await screen.findByText("Let Oakly alert your carer?")).toBeTruthy();
    expect(screen.getByText(sharingText)).toBeTruthy(); // exactly the server's wording
    await press("Allow and alert my carer");
    expect(await screen.findByText("We have alerted your carer.")).toBeTruthy();
    const grant = calls.find((c) => c.method === "POST" && c.path === "/api/v1/fallguard/consents");
    expect(grant?.body).toEqual({
      decisions: [{ consent_type: "SHARING", granted: true }],
      text_version: sharing.text_version,
      given_by_role: "CLIENT",
      proxy_attested: false,
    });
    view.unmount();
  });

  it("'Not now' sends nothing and says the carer was not alerted", async () => {
    const { calls, view } = await openUrgent({ "POST /api/v1/fallguard/alert-carer": reply("024-p-alert-service-consent-only") });
    await press("Alert my carer");
    await screen.findByText("Let Oakly alert your carer?");
    await press("Not now");
    expect(await screen.findByText("We did not alert your carer. Call the emergency number, or someone you trust.")).toBeTruthy();
    expect(calls.filter((c) => c.path === "/api/v1/fallguard/alert-carer")).toHaveLength(1); // only the first press
    expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/fallguard/consents")).toBe(false);
    view.unmount();
  });

  it("calling is recorded, and an event the server cannot take yet is kept on the phone with the dismissal behind it", async () => {
    const { calls: made, view } = await openUrgent({ "POST /api/v1/fallguard/red-flag-events": () => ({ status: 503, body: { detail: "down" } }) });
    await press(/Call the emergency number 112/);
    expect(openURL).toHaveBeenCalledWith("tel:112");
    await waitFor(() => expect(events(made).some((e) => e.action === "CALL_TAPPED")).toBe(true));
    await press("I have read this");
    await waitFor(async () => expect((await eventQueueForTests.load()).map((q) => q.event.action)).toEqual(["CALL_TAPPED", "DISMISSED"]));
    expect(keychainKeys()).toContain(EVENT_QUEUE_KEY);
    view.unmount();
  });
});

describe("the red-flag event queue", () => {
  const ev = (action: "CALL_TAPPED" | "DISMISSED", id: string) => redFlagEvent({ triggered: ["R2"], c5: undefined, action, id });
  beforeEach(async () => {
    await SecureStore.deleteItemAsync(EVENT_QUEUE_KEY);
  });

  it("sends in order, removes what the server stored, and leaves another account's events alone", async () => {
    const sent: string[] = [];
    // account B's event could not be sent (the server was down)
    const failing = routeFetch({ "POST /api/v1/fallguard/red-flag-events": () => ({ status: 503, body: {} }) });
    await queueEvent("user-b", ev("DISMISSED", "00000000-0000-4000-8000-0000000000b1"));
    expect(failing).toHaveLength(2); // sent twice (see queueEvent), kept both times
    routeFetch({
      "POST /api/v1/fallguard/red-flag-events": (call: RecordedCall) => {
        sent.push((call.body as { client_event_id: string }).client_event_id);
        return { status: 201, body: {} };
      },
    });
    await queueEvent("user-a", ev("CALL_TAPPED", "00000000-0000-4000-8000-0000000000a1"));
    await flushEvents("user-a");
    expect(sent).toEqual(["00000000-0000-4000-8000-0000000000a1"]); // only A's, and exactly once
    expect((await eventQueueForTests.load()).map((q) => q.userId)).toEqual(["user-b"]);
    await flushEvents("user-b");
    expect(sent).toContain("00000000-0000-4000-8000-0000000000b1");
    expect(await eventQueueForTests.load()).toEqual([]);
  });

  it("an event the server refuses for good (422) is dropped, not retried forever; a network failure keeps it", async () => {
    routeFetch({ "POST /api/v1/fallguard/red-flag-events": () => ({ status: 422, body: { detail: { code: "INVALID_RED_FLAG" } } }) });
    await queueEvent("user-a", ev("DISMISSED", "00000000-0000-4000-8000-0000000000c1"));
    expect(await eventQueueForTests.load()).toEqual([]);
    routeFetch({
      "POST /api/v1/fallguard/red-flag-events": () => {
        throw new TypeError("Network request failed");
      },
    });
    await queueEvent("user-a", ev("DISMISSED", "00000000-0000-4000-8000-0000000000c2"));
    expect((await eventQueueForTests.load()).map((q) => q.event.client_event_id)).toEqual(["00000000-0000-4000-8000-0000000000c2"]);
  });
});
