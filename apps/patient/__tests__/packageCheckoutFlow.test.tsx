import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Linking, ScrollView } from "react-native";

import { session } from "../src/auth";
import { theme } from "../src/constants/theme";
import { queryClient } from "../src/api/queryClient";
import { addressKey } from "../src/domain/visitLocation";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { usePackageCheckout } from "../src/hooks/packageCheckout";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { packagePaymentPolling } from "../src/hooks/usePackagePaymentCheck";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests, type RecordedCall } from "../test-utils/fakeApi";
import { calls as callsTo, catalogueReply, order, payableFor, quoteReply } from "../test-utils/packages";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })), dismissBrowser: jest.fn(async () => ({ type: "dismiss" })) }));
jest.mock("expo-location", () => ({
  Accuracy: { Low: 2, Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: "undetermined", canAskAgain: true })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getLastKnownPositionAsync: jest.fn(async () => null),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted", canAskAgain: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 6.4474, longitude: 3.4723 } })),
  reverseGeocodeAsync: jest.fn(async () => []),
  geocodeAsync: jest.fn(async () => []),
}));

const WebBrowser = jest.requireMock("expo-web-browser") as { openBrowserAsync: jest.Mock; dismissBrowser: jest.Mock };

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const tick = (name: string) => fireEvent.press(screen.getByRole("checkbox", { name }));
const radio = (name: string | RegExp) => fireEvent.press(screen.getByRole("radio", { name }));
const SLOW = { timeout: 4000 };

const CREATE = "POST /api/v1/packages/orders";
const created = (edit?: (body: any) => void) => order("po-001-create-carers-basic", (b) => (payableFor()(b), edit?.(b)));
const ORDER_ID = created().id as string;
const GET_ORDER = `GET /api/v1/packages/orders/${ORDER_ID}`;
const VERIFY = `POST /api/v1/packages/orders/${ORDER_ID}/verify-payment`;
const LINK = `POST /api/v1/packages/orders/${ORDER_ID}/payment-link`;
const verified = (outcome: string, orderBody = order("po-021-get-order-paid")) => ({ status: 200, body: { outcome, order: orderBody } });

/** The address and a saved position typed into the checkout store (the location card has its own tests): not stale, so it is accepted. */
const fillPlace = () => act(async () => {
  const place = { state: "Lagos", city: "Ikeja", address: "12 Placeholder Street" };
  usePackageCheckout.getState().patch({ ...place, latitude: 6.6018, longitude: 3.3515, locationSource: "address", locationLabel: "12 Placeholder Street, Ikeja, Lagos", locationKey: addressKey(place) });
});

/** Home to the checkout screen: tile, who, tasks, skip conditions, pick a plan, Continue. */
async function toCheckout({ nurse = false } = {}) {
  await press("Care Packages");
  await screen.findByRole("button", { name: "Who is the care for?" });
  await press("Who is the care for?");
  await press("Mother");
  if (nurse) {
    await press("Nursing care (done by a nurse)");
    await tick("Wound dressing");
  } else {
    await press("Everyday care (done by a carer)");
    await tick("Laundry services");
  }
  await press(/^Done/);
  await press(/^Continue/);
  await press("Skip this step");
  await screen.findByRole("radio", { name: nurse ? "Nurses Basic" : "Carers Basic" });
  await radio(nurse ? "Nurses Gold" : "Carers Basic");
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy());
  await press("Continue");
  await screen.findByText("Your package");
}

const baseRoutes = (extra: Record<string, (call: RecordedCall) => { status: number; body?: unknown }> = {}) => ({
  "GET /api/v1/packages/catalogue": catalogueReply,
  "POST /api/v1/packages/quote": quoteReply,
  [GET_ORDER]: () => ({ status: 200, body: created() }),
  [VERIFY]: () => verified("paid"),
  ...extra,
});

describe("care packages: checkout and payment", () => {
  beforeAll(() => disableCacheGcForTests(queryClient));
  beforeEach(() => {
    // Every test uses the same order id: a cached answer of an earlier test must not stand in.
    queryClient.clear();
    usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
    usePackageCheckout.getState().reset();
    WebBrowser.openBrowserAsync.mockClear();
    packagePaymentPolling.intervalMs = 0;
    packagePaymentPolling.attempts = 3;
  });
  afterAll(() => {
    queryClient.clear();
    packagePaymentPolling.intervalMs = 3_000;
    packagePaymentPolling.attempts = 10;
  });

  it("signing out forgets the checkout form: the care address and position do not wait for the next person on the phone", async () => {
    await fillPlace();
    expect(usePackageCheckout.getState().form.address).toBe("12 Placeholder Street");
    await session.signOut();
    expect(usePackageCheckout.getState().form).toMatchObject({ address: "", city: "", latitude: null, longitude: null });
  });

  it("shows the package and its total, and asks for the address before it makes any order", async () => {
    const { calls, view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }) }));
    await toCheckout();
    expect(screen.getByText("Carers Basic, 1 month")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pay ₦170,000" })).toBeTruthy();
    await press("Pay ₦170,000");
    expect(screen.getByText("State is required")).toBeTruthy();
    expect(screen.getByText("City is required")).toBeTruthy();
    expect(screen.getByText("House address is required")).toBeTruthy();
    // The fields can be far above the pinned Pay button: it says so itself.
    expect(screen.getByText("Check the fields marked in red.")).toBeTruthy();
    expect(screen.getByText(/Tap “Find this address”/)).toBeTruthy();
    expect(callsTo(calls, "POST", "/api/v1/packages/orders")).toHaveLength(0);
    view.unmount();
  });

  it("keeps the space of an error that clears while typing, so the page does not jump under the finger (SP-20)", async () => {
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }) }));
    await toCheckout();
    await press("Pay ₦170,000");
    expect(screen.getByText("City is required")).toBeTruthy();
    const spaces = () => screen.queryAllByTestId("error-space", { includeHiddenElements: true }).length;
    const blanksBefore = spaces();
    await fireEvent.changeText(screen.getByPlaceholderText("e.g. Ikeja"), "Ikeja");
    expect(screen.queryByText("City is required")).toBeNull();
    // The message went; a blank line of the same height holds its place.
    expect(spaces()).toBe(blanksBefore + 1);
    view.unmount();
  });

  it("makes the order with what was chosen (no price field), opens Paystack, asks the backend until it says paid, and confirms the package", async () => {
    let asked = 0;
    const { calls, view } = await renderSignedIn(
      baseRoutes({
        [CREATE]: () => ({ status: 201, body: created() }),
        [VERIFY]: () => (++asked < 2 ? verified("pending", created()) : verified("paid")),
      }),
    );
    await toCheckout();
    await fillPlace();
    await radio("Card Payment");
    await press("Pay ₦170,000");

    expect(await screen.findByText(/Payment Successful\./, {}, SLOW)).toBeTruthy();
    expect(screen.getByText("Your package is confirmed and paid. Your care team is shown below.")).toBeTruthy();
    const body = callsTo(calls, "POST", "/api/v1/packages/orders")[0].body as Record<string, unknown>;
    expect(body).toMatchObject({
      task_codes: ["laundry"],
      condition_codes: [],
      term_months: 1,
      tier: "basic",
      addon_codes: [],
      specialist_choices: [],
      expected_total_kobo: 17_000_000,
      patient_address: "12 Placeholder Street",
      patient_city: "Ikeja",
      patient_state: "Lagos",
      patient_latitude: 6.6018,
      patient_longitude: 3.3515,
      booking_for: "Mother",
      channels: ["card"],
    });
    expect(String(body.idempotency_key)).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(Object.keys(body)).not.toEqual(expect.arrayContaining(["total_kobo", "price", "status", "patient_id"]));
    // The checkout link is the one the order carries, opened once; a closed browser is not a payment result.
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
    expect(WebBrowser.openBrowserAsync.mock.calls[0][0]).toBe("https://checkout.paystack.com/ac_b27c59cbab48");
    expect(callsTo(calls, "POST", `/api/v1/packages/orders/${ORDER_ID}/verify-payment`)).toHaveLength(2);
    view.unmount();
  });

  it("an order under 'Pay' with no link from Paystack asks for the Pay-now link, then opens it", async () => {
    const noLink = created((b) => {
      b.payment_url = null;
      b.payment_error = "Paystack is unavailable";
    });
    const { calls, view } = await renderSignedIn(
      baseRoutes({
        [CREATE]: () => ({ status: 201, body: noLink }),
        [GET_ORDER]: () => ({ status: 200, body: { ...noLink, payment_url: null } }),
        [LINK]: () => ({ status: 200, body: created() }),
      }),
    );
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalled(), SLOW);
    expect(callsTo(calls, "POST", `/api/v1/packages/orders/${ORDER_ID}/payment-link`)).toHaveLength(1);
    expect(WebBrowser.openBrowserAsync.mock.calls[0][0]).toBe("https://checkout.paystack.com/ac_b27c59cbab48");
    view.unmount();
  });

  it("a price that changed is shown first; nothing is charged, and paying again is a new checkout with a new key", async () => {
    const changed = capture("po-004-error-price-changed");
    let attempt = 0;
    const { calls, view } = await renderSignedIn(
      baseRoutes({ [CREATE]: () => (++attempt === 1 ? { status: changed.status, body: changed.body } : { status: 201, body: created() }) }),
    );
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    expect(await screen.findByText("The price has changed")).toBeTruthy();
    expect(screen.getByText("The total is now ₦170,000. Nothing was charged. Please check the new price before you pay.")).toBeTruthy();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    await press("Show the new price");
    await press("Pay ₦170,000");
    await waitFor(() => expect(callsTo(calls, "POST", "/api/v1/packages/orders")).toHaveLength(2), SLOW);
    const keys = callsTo(calls, "POST", "/api/v1/packages/orders").map((c) => (c.body as { idempotency_key: string }).idempotency_key);
    expect(keys[1]).not.toBe(keys[0]);
    view.unmount();
  });

  it("a retry of the same checkout (a refused order) keeps its key", async () => {
    const refused = capture("po-006-error-choice-required");
    let attempt = 0;
    const { calls, view } = await renderSignedIn(
      baseRoutes({ [CREATE]: () => (++attempt === 1 ? { status: 500, body: { detail: "boom" } } : { status: 201, body: created() }) }),
    );
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    await screen.findByText("Could not start your package", {}, SLOW);
    await press("OK");
    await press("Pay ₦170,000");
    await waitFor(() => expect(callsTo(calls, "POST", "/api/v1/packages/orders").length).toBeGreaterThanOrEqual(2), SLOW);
    const keys = new Set(callsTo(calls, "POST", "/api/v1/packages/orders").map((c) => (c.body as { idempotency_key: string }).idempotency_key));
    expect(keys.size).toBe(1);
    expect(refused.status).toBe(422);
    view.unmount();
  });

  it("an either/or specialist visit must be chosen, and the choice is sent", async () => {
    const { calls, view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }) }));
    await toCheckout({ nurse: true });
    expect(screen.getAllByText("Choose your specialist visit").length).toBeGreaterThan(0);
    await fillPlace();
    await press(/^Pay ₦/);
    expect(screen.getAllByText("Choose your specialist visit").length).toBeGreaterThan(1);
    expect(callsTo(calls, "POST", "/api/v1/packages/orders")).toHaveLength(0);
    await radio("Physiotherapist");
    await press(/^Pay ₦/);
    await waitFor(() => expect(callsTo(calls, "POST", "/api/v1/packages/orders")).toHaveLength(1), SLOW);
    expect((callsTo(calls, "POST", "/api/v1/packages/orders")[0].body as any).specialist_choices).toEqual([{ kinds: ["nutritionist", "physiotherapist"], kind: "physiotherapist" }]);
    view.unmount();
  });

  it("a failed Pay scrolls to the first field with an error, so the specialist error is not left behind the pinned footer (SP2-04)", async () => {
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }) }));
    await toCheckout({ nurse: true });
    await fillPlace();
    // Jest lays nothing out: give the form and the fields the positions a phone would (points from the top of the form).
    const layout = (testID: string, y: number) =>
      fireEvent(screen.getAllByTestId(testID).at(-1)!, "layout", { nativeEvent: { layout: { x: 0, y, width: 335, height: 120 } } });
    await layout("auth-page-form", 140);
    await layout("checkout-field-picks", 620);
    await layout("checkout-field-state", 900);
    const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
    scrollTo.mockClear();
    await press(/^Pay ₦/);
    expect(scrollTo).toHaveBeenCalledWith({ y: 140 + 620 - theme.spacing.md, animated: true });
    // Once the specialist is chosen, a Pay with the address missing goes to the address instead.
    await radio("Physiotherapist");
    await act(async () => usePackageCheckout.getState().patch({ address: "" }));
    await layout("checkout-field-address", 1100);
    scrollTo.mockClear();
    await press(/^Pay ₦/);
    expect(scrollTo).toHaveBeenCalledWith({ y: 140 + 1100 - theme.spacing.md, animated: true });
    view.unmount();
  });

  it("a payment the backend could not match is 'under review': no pay button, support will contact you", async () => {
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }), [VERIFY]: () => verified("amount_mismatch", created()) }));
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    expect(await screen.findByText("Payment under review", {}, SLOW)).toBeTruthy();
    expect(screen.getByText("We received a payment we could not match to this package. Oakly support will contact you.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
    view.unmount();
  });

  it("money that arrives after the order expired says support will contact you, with no refund promise", async () => {
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }), [VERIFY]: () => verified("paid_after_expiry", order("po-032-get-order-paid-after-expiry")) }));
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    expect(await screen.findByText("We received your payment after this package expired. Oakly support will contact you.", {}, SLOW)).toBeTruthy();
    expect(screen.queryByText(/refund/i)).toBeNull();
    view.unmount();
  });

  it("a payment still pending after the cap is 'not confirmed yet', never paid, with a way to check again", async () => {
    const verify = jest.fn(() => verified("pending", created()));
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }), [VERIFY]: verify }));
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    expect(await screen.findByText("Payment not confirmed yet", {}, SLOW)).toBeTruthy();
    expect(verify).toHaveBeenCalledTimes(packagePaymentPolling.attempts);
    expect(screen.queryByText(/Payment Successful/)).toBeNull();
    expect(screen.getByRole("button", { name: "Pay now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    view.unmount();
  });

  it("the payment return link (oaklypatient://payment-complete) on the payment screen asks the backend", async () => {
    const urlListeners: ((event: { url: string }) => void)[] = [];
    const linkSpy = jest.spyOn(Linking, "addEventListener").mockImplementation(((_name: string, cb: (event: { url: string }) => void) => {
      urlListeners.push(cb);
      return { remove: jest.fn() };
    }) as never);
    // The browser stays open (Android Custom Tab): only the link brings the person back.
    WebBrowser.openBrowserAsync.mockResolvedValueOnce({ type: "opened" });
    const verify = jest.fn(() => verified("paid"));
    const { view } = await renderSignedIn(baseRoutes({ [CREATE]: () => ({ status: 201, body: created() }), [VERIFY]: verify }));
    await toCheckout();
    await fillPlace();
    await press("Pay ₦170,000");
    await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalled(), SLOW);
    expect(verify).not.toHaveBeenCalled();
    await act(async () => urlListeners.at(-1)?.({ url: "oaklypatient://payment-complete" }));
    expect(await screen.findByText(/Payment Successful\./, {}, SLOW)).toBeTruthy();
    expect(verify).toHaveBeenCalled();
    view.unmount();
    linkSpy.mockRestore();
  });
});
