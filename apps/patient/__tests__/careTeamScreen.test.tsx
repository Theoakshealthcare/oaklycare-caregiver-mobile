import { fireEvent, screen } from "@testing-library/react-native";

import { queryClient } from "../src/api/queryClient";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { disableCacheGcForTests } from "../test-utils/fakeApi";
import { catalogueReply, order } from "../test-utils/packages";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })), dismissBrowser: jest.fn(async () => ({ type: "dismiss" })) }));

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const LIST = "GET /api/v1/packages/orders";

/** Opens My packages, then the one package, answering the detail with `body` (a real captured order, edited on a copy where said). */
const open = async (body: any) => {
  const rendered = await renderSignedIn({
    [LIST]: () => ({ status: 200, body: { items: [body], total: 1, limit: 100, offset: 0 } }),
    [`GET /api/v1/packages/orders/${body.id}`]: () => ({ status: 200, body }),
    "GET /api/v1/packages/catalogue": catalogueReply,
  });
  await press("My Packages");
  fireEvent.press(await screen.findByRole("button", { name: /^Carers Basic/ }));
  await screen.findByText("What you bought");
  return rendered;
};

describe("Your care team, on the My package detail", () => {
  beforeAll(() => disableCacheGcForTests(queryClient));
  beforeEach(() => {
    queryClient.clear();
    usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
  });
  afterAll(() => queryClient.clear());

  it("paid, nobody has accepted: two positions being found, no names", async () => {
    const { view } = await open(order("ps-003-get-order-paid"));
    expect(screen.getByText("Your care team")).toBeTruthy();
    expect(screen.getByText("Finding your team")).toBeTruthy();
    expect(screen.getAllByText("Finding your carer...")).toHaveLength(2);
    expect(screen.getByText("Carer 1")).toBeTruthy();
    expect(screen.getByText("Carer 2")).toBeTruthy();
    view.unmount();
  });

  it("partly staffed: the first name and role of the one who accepted, the other still being found", async () => {
    const { view } = await open(order("ps-009-get-order-partly-staffed"));
    expect(screen.getByText("Partly staffed")).toBeTruthy();
    expect(screen.getByText("1 of 2 in place. We are still finding the rest.")).toBeTruthy();
    expect(screen.getByText("Placeholder")).toBeTruthy();
    expect(screen.queryByText(/Placeholder Carer One/)).toBeNull();
    expect(screen.getAllByText("Finding your carer...")).toHaveLength(1);
    view.unmount();
  });

  it("fully staffed", async () => {
    const { view } = await open(order("ps-012-get-order-fully-staffed"));
    expect(screen.getByText("Fully staffed")).toBeTruthy();
    expect(screen.getByText("Everyone on your care team is in place.")).toBeTruthy();
    expect(screen.queryByText(/Finding your/)).toBeNull();
    view.unmount();
  });

  it("unfilled: a person is sorting it out, said plainly, with no refund or cancel button", async () => {
    const { view } = await open(order("ps-016-get-order-unfilled"));
    expect(screen.getAllByText("Arranging your carer")).toHaveLength(2);
    expect(screen.getAllByText(/A member of our team is sorting it out for you/)).toHaveLength(2);
    // The care team offers no refund or cancel of its own; the package-wide "Cancel package" (backend #116) is a separate action.
    expect(screen.queryByRole("button", { name: /refund|cancel(?! package$)/i })).toBeNull();
    view.unmount();
  });

  it("replacing (an edited copy of a captured entry: the live run never had a drop-out)", async () => {
    const body = order("ps-009-get-order-partly-staffed", (b) => {
      b.care_team[1].status = "replacing";
    });
    const { view } = await open(body);
    expect(screen.getByText("Replacing your carer...")).toBeTruthy();
    expect(screen.getByText("We are finding someone to take over.")).toBeTruthy();
    view.unmount();
  });

  it("paid with an empty team is being set up, not an error", async () => {
    const body = order("ps-003-get-order-paid", (b) => {
      b.care_team = [];
      b.staffing = "unstaffed";
    });
    const { view } = await open(body);
    expect(screen.getByText("We are setting up your care team. This usually takes a moment.")).toBeTruthy();
    view.unmount();
  });
});
