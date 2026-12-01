import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { queryClient } from "../src/api/queryClient";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests } from "../test-utils/fakeApi";
import { catalogueReply, order, payableFor } from "../test-utils/packages";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })), dismissBrowser: jest.fn(async () => ({ type: "dismiss" })) }));

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const SLOW = { timeout: 4000 };
const LIST = "GET /api/v1/packages/orders";
const list = (...items: unknown[]) => () => ({ status: 200, body: { items, total: items.length, limit: 100, offset: 0 } });
const goldListItem = () => order("po-013-list-orders", (b) => b.items.splice(1)).items[0];

describe("My packages", () => {
  beforeAll(() => disableCacheGcForTests(queryClient));
  beforeEach(() => {
    queryClient.clear();
    usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
  });
  afterAll(() => queryClient.clear());

  it("lists the patient's packages with what each is, its status and its dates", async () => {
    const waiting = order("po-013-list-orders").items[0];
    waiting.payment_expires_at = new Date(Date.now() + 5 * 3_600_000).toISOString().replace("Z", "");
    const paid = order("po-021-get-order-paid");
    const { view } = await renderSignedIn({ [LIST]: list(waiting, paid), "GET /api/v1/packages/catalogue": catalogueReply });
    await press("My Packages");
    expect(await screen.findByText("Carers Gold")).toBeTruthy();
    expect(screen.getByText("Waiting for payment")).toBeTruthy();
    expect(screen.getByText("Paid")).toBeTruthy();
    expect(screen.getByText("2 carers · 6 months")).toBeTruthy();
    expect(screen.getByText("7 Dec 2026 to 6 Jun 2027")).toBeTruthy();
    expect(screen.getByText("₦1,610,000")).toBeTruthy();
    expect(screen.getByText(/^Pay within \d+ hours?$/)).toBeTruthy();
    view.unmount();
  });

  it("says so, and offers to browse, when the patient has no package", async () => {
    const { view } = await renderSignedIn({ [LIST]: list(), "GET /api/v1/packages/catalogue": catalogueReply });
    await press("My Packages");
    expect(await screen.findByText("You do not have a care package yet")).toBeTruthy();
    await press("Browse care packages");
    expect(await screen.findByRole("button", { name: "Who is the care for?" }, SLOW)).toBeTruthy();
    view.unmount();
  });

  it("shows a retry when the list cannot be read, and recovers", async () => {
    let attempt = 0;
    const { view } = await renderSignedIn({ [LIST]: () => (++attempt <= 3 ? { status: 500, body: { detail: "boom" } } : list(goldListItem())()) });
    await press("My Packages");
    expect(await screen.findByText("We couldn't load your packages", {}, { timeout: 5000 })).toBeTruthy();
    await press("Try again");
    expect(await screen.findByText("Carers Gold", {}, SLOW)).toBeTruthy();
    view.unmount();
  });

  describe("the detail of one package", () => {
    const open = async (body: any, extra = {}) => {
      const item = { ...body };
      const rendered = await renderSignedIn({
        [LIST]: list(item),
        [`GET /api/v1/packages/orders/${item.id}`]: () => ({ status: 200, body: item }),
        "GET /api/v1/packages/catalogue": catalogueReply,
        ...extra,
      });
      await press("My Packages");
      fireEvent.press(await screen.findByRole("button", { name: new RegExp(`^${item.plan.display_name}`) }));
      await screen.findByText("What you bought");
      return rendered;
    };

    it("waiting for payment: what was bought, the price lines, Pay now, and the place for the care team", async () => {
      const { view } = await open(order("po-005-create-gold-six-months-addon", payableFor()));
      expect(screen.getByText("Waiting for payment")).toBeTruthy();
      expect(screen.getByText("Your package starts once you have paid.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Pay now" })).toBeTruthy();
      // What was bought, from the order's snapshot and the catalogue's labels.
      expect(screen.getByText("1 Physiotherapist visit a month")).toBeTruthy();
      expect(screen.getByText("Monthly doctor visit, ₦50,000 a month")).toBeTruthy();
      expect(screen.getByText("Bathing and grooming assistance, Laundry services")).toBeTruthy();
      expect(screen.getByText("Diabetes")).toBeTruthy();
      expect(screen.getByText("6 months")).toBeTruthy();
      expect(screen.getByText("-₦10,000")).toBeTruthy();
      expect(screen.getByText("₦1,610,000")).toBeTruthy();
      expect(screen.getByText("PKG-HFV9BIT9")).toBeTruthy();
      // Staffing does not exist yet: a clean place, no invented team or visits.
      expect(screen.getByText("Care team and visits")).toBeTruthy();
      expect(screen.getByText("Your care team and visit dates will show here once the package is paid and arranged.")).toBeTruthy();
      expect(screen.queryByText(/Visit \d|Caregiver:|assigned to/i)).toBeNull();
      view.unmount();
    });

    it("paid: Paid, no Pay now, and the honest next step", async () => {
      const { view } = await open(order("po-021-get-order-paid"));
      expect(screen.getAllByText("Paid").length).toBeGreaterThan(0);
      expect(screen.getByText("Your package is confirmed and paid. Oakly will contact you to arrange your care.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
      expect(screen.getByText("Oakly will contact you to arrange your care. Your care team and visit dates will show here when they are ready.")).toBeTruthy();
      view.unmount();
    });

    it("expired: no Pay now, and a new package can be started", async () => {
      const { view } = await open(order("po-029-get-order-expired"));
      expect(screen.getByText("The time to pay for this package ran out. You can start a new one.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
      await press("Start a new package");
      expect(await screen.findByRole("button", { name: "Who is the care for?" }, SLOW)).toBeTruthy();
      view.unmount();
    });

    it("a payment the backend could not match, and money after expiry: under review, support will contact you, never a pay button", async () => {
      const unmatched = await open(order("po-018-get-order-after-wrong-amount", payableFor()));
      expect(screen.getByText("Payment under review")).toBeTruthy();
      expect(screen.getByText("We received a payment we could not match to this package. Oakly support will contact you.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
      unmatched.view.unmount();
      queryClient.clear();
      const late = await open(order("po-032-get-order-paid-after-expiry"));
      expect(screen.getByText("We received your payment after this package expired. Oakly support will contact you.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Pay now" })).toBeNull();
      expect(screen.queryByText(/refund/i)).toBeNull();
      late.view.unmount();
    });

    it("Pay now opens the payment screen and the order's own checkout link", async () => {
      const WebBrowser = jest.requireMock("expo-web-browser") as { openBrowserAsync: jest.Mock };
      WebBrowser.openBrowserAsync.mockClear();
      const body = order("po-005-create-gold-six-months-addon", payableFor());
      const { view } = await open(body);
      await press("Pay now");
      await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalled(), SLOW);
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(capture("po-005-create-gold-six-months-addon").body.payment_url, expect.anything());
      view.unmount();
    });
  });
});
