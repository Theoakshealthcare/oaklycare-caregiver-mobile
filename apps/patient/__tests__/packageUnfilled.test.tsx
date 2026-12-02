import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";

import { queryClient } from "../src/api/queryClient";
import { toNotification } from "../src/domain/notifications";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { extensionSentence, mayHaveUnfilledPlaces, positionLines, showUnfilled, unfilledTitle, wholeOrderSentence } from "../src/domain/packageUnfilled";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests } from "../test-utils/fakeApi";
import { calls, catalogueReply, order } from "../test-utils/packages";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

// Bodies are the backend's own live captures (backend/docs/fe-captures/care-package-unfilled-slot/), copied as test-utils/captures/pu-*.
// The passing of time was simulated in that run (see the guide); the screens read the server's dates and never work them out.
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const LIST = "GET /api/v1/packages/orders";
const list = (...items: unknown[]) => () => ({ status: 200, body: { items, total: items.length, limit: 100, offset: 0 } });

async function openOrder(body: any, extra = {}) {
  const rendered = await renderSignedIn({
    [LIST]: list(body),
    [`GET /api/v1/packages/orders/${body.id}`]: () => ({ status: 200, body }),
    "GET /api/v1/packages/catalogue": catalogueReply,
    ...extra,
  });
  await press("My Packages");
  await fireEvent.press(await screen.findByRole("button", { name: new RegExp(`^${body.plan.display_name}`) }));
  await screen.findByText("What you bought");
  return rendered;
}

/** The one-month Carers Basic nobody ever came to, as it was before the whole-package cancel (from the cancel's own answer). */
const nobodyCame = () =>
  order("pu-015-cancel-whole-order", (b) => {
    Object.assign(b, b.order);
    delete b.outcome;
    delete b.order;
    b.status = "active";
    b.cancellation = null;
    b.ends_on = "2027-01-01";
    b.extension_days = 20;
    b.staffing = "unstaffed";
  });

beforeAll(() => disableCacheGcForTests(queryClient));
beforeEach(() => {
  queryClient.clear();
  usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
});
afterAll(() => queryClient.clear());

describe("a place nobody fills, the rules", () => {
  it("says why the end date moved, from the server's own dates", () => {
    const u = capture("pu-003-patient-unfilled-slots").body;
    expect(extensionSentence(u)).toBe(
      "Your package now ends on 1 Mar 2027 instead of 9 Feb 2027, because a carer place waited 20 days. The missed days are added at the end as make-up care, at no extra cost.",
    );
    expect(extensionSentence({ ...u, extension_days: 0 })).toBeNull();
    expect(unfilledTitle(u)).toBe("Your carer places");
    expect(showUnfilled(u)).toBe(true);
  });

  it("a taken place says nothing, an empty one says what is next: wait, cancel from a date, or cancel now", () => {
    const [taken, waiting] = capture("pu-003-patient-unfilled-slots").body.positions;
    expect(positionLines(taken)).toBeNull();
    expect(positionLines(waiting)).toEqual({
      heading: "Carer place 2: still unfilled",
      sentence:
        "Nobody has taken this place yet (20 days so far). We are still looking. You can keep waiting, or cancel this place and get up to ₦255,000 back, once Oakly approves it.",
    });
    const early = capture("pu-018-patient-unfilled-first-week").body.positions[0];
    expect(positionLines(early)?.sentence).toMatch(/If it is still unfilled on 10 Dec 2026, you can cancel it and get its share of the price back\.$/);
    expect(positionLines({ ...waiting, can_cancel: false, refund_kobo: null, blocked_code: "refund_in_progress" })?.sentence).toMatch(
      /once the refund we are reviewing for this package is done\.$/,
    );
    // The last empty place goes only with the whole package; while a refund is reviewed, that waits too.
    const last = { ...waiting, can_cancel: false, refund_kobo: null, blocked_code: "last_position" };
    expect(positionLines(last, { can_cancel: false, blocked_code: "refund_in_progress" })?.sentence).toMatch(
      /It is your last place, so it can only be cancelled with the whole package, once the refund we are reviewing for this package is done\.$/,
    );
    expect(positionLines(last, { can_cancel: true, blocked_code: null })?.sentence).toMatch(/only be cancelled with the whole package \(below\)\.$/);
    const cancelled = capture("pu-010-cancel-place").body.unfilled.positions[1];
    expect(positionLines(cancelled)).toEqual({
      heading: "Carer place 2: cancelled",
      sentence: "You cancelled this place. Oakly is reviewing its refund and will tell you when it is sent.",
    });
  });

  it("offers the whole package only when the server does, with its refund", () => {
    expect(wholeOrderSentence(capture("pu-003-patient-unfilled-slots").body.whole_order)).toBeNull();
    expect(wholeOrderSentence(capture("pu-014-patient-unfilled-every-place").body.whole_order)).toBe(
      "Nobody has taken any place in your package yet. You can cancel the whole package and get up to ₦170,000 back, once Oakly approves it.",
    );
  });

  it("reads the places on every running paid package, and never on a cancelled or unpaid one", () => {
    const o = order("pu-002-patient-order-extended");
    expect(mayHaveUnfilledPlaces(o)).toBe(true);
    // A place cancelled earlier leaves the order fully staffed with no extension: still read, its refund is being reviewed.
    expect(mayHaveUnfilledPlaces({ ...o, extension_days: 0, staffing: "full" })).toBe(true);
    expect(mayHaveUnfilledPlaces({ ...o, status: "cancelled" })).toBe(false);
    expect(mayHaveUnfilledPlaces({ ...o, payment_status: "pending" })).toBe(false);
  });

  it("the staffing notices open the package", () => {
    for (const row of capture("pu-004-patient-notices").body.items.filter((n: any) => n.type === "package_staffing")) {
      expect(toNotification(row).packageOrderId).toBe(row.data.order_id);
    }
  });
});

describe("My package: a place nobody fills", () => {
  const o = order("pu-002-patient-order-extended");
  const UNFILLED = `GET /api/v1/packages/orders/${o.id}/unfilled-slots`;

  it("shows the longer end date and the waiting place; cancelling it shows the refund, confirms, and comes back to 'reviewing'", async () => {
    let cancelled = false;
    const { calls: all, view } = await openOrder(o, {
      // After the cancel the order reads as the server then says: fully staffed, no extension (place 2 is void).
      [`GET /api/v1/packages/orders/${o.id}`]: () => ({ status: 200, body: cancelled ? { ...o, staffing: "full", extension_days: 0, ends_on: "2027-02-09" } : o }),
      [UNFILLED]: () => (cancelled ? { status: 200, body: capture("pu-010-cancel-place").body.unfilled } : capture("pu-003-patient-unfilled-slots")),
      [`POST /api/v1/packages/orders/${o.id}/slots/90ff76eb-6602-47b7-bdbb-dca02c752a27/cancel`]: () => {
        cancelled = true;
        return capture("pu-010-cancel-place");
      },
    });
    expect(await screen.findByText("Your carer places")).toBeTruthy();
    expect(screen.getByTestId("unfilled-extension")).toHaveTextContent(/now ends on 1 Mar 2027 instead of 9 Feb 2027/);
    expect(screen.getByText("1 Mar 2027 (20 days added, no extra cost)")).toBeTruthy();
    expect(within(screen.getByTestId("unfilled-place-2")).getByText("Carer place 2: still unfilled")).toBeTruthy();
    expect(screen.queryByTestId("unfilled-place-1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel the whole package" })).toBeNull();

    await press("Cancel carer place 2");
    expect(await screen.findByText("Up to ₦255,000")).toBeTruthy();
    expect(screen.getByText(/Carer place 2 is cancelled for the rest of your package\. It does not come back/)).toBeTruthy();
    expect(screen.getByText("20 days")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Why are you cancelling? (optional)"), "Waited too long");
    await press("Cancel this place");
    expect(await screen.findByText("This place will not come back. Oakly will review your refund of up to ₦255,000 and tell you when it is sent.")).toBeTruthy();
    await press("Yes, cancel the place");

    await waitFor(() => expect(calls(all, "POST", `/api/v1/packages/orders/${o.id}/slots/90ff76eb-6602-47b7-bdbb-dca02c752a27/cancel`)).toHaveLength(1));
    expect(calls(all, "POST", `/api/v1/packages/orders/${o.id}/slots/90ff76eb-6602-47b7-bdbb-dca02c752a27/cancel`)[0].body).toEqual({ reason: "Waited too long" });
    expect(await screen.findByText("Carer place 2: cancelled")).toBeTruthy();
    expect(screen.getByText("You cancelled this place. Oakly is reviewing its refund and will tell you when it is sent.")).toBeTruthy();
    expect(screen.queryByText(/refunded/i)).toBeNull();
    // The end date can move back: the order is read again.
    await waitFor(() => expect(calls(all, "GET", `/api/v1/packages/orders/${o.id}`).length).toBeGreaterThan(1));
    view.unmount();
  });

  it("shows the server's sentence when the cancel is refused", async () => {
    const { view } = await openOrder(o, {
      [UNFILLED]: () => capture("pu-003-patient-unfilled-slots"),
      [`POST /api/v1/packages/orders/${o.id}/slots/90ff76eb-6602-47b7-bdbb-dca02c752a27/cancel`]: () => capture("pu-019-cancel-place-too-early"),
    });
    await screen.findByRole("button", { name: "Cancel carer place 2" });
    await press("Cancel carer place 2");
    await screen.findByText("Up to ₦255,000");
    await press("Cancel this place");
    await screen.findByRole("button", { name: "Yes, cancel the place" });
    await press("Yes, cancel the place");
    expect(await screen.findByText("You can cancel this place from 10 Dec if it is still unfilled.")).toBeTruthy();
    view.unmount();
  });

  it("before the option opens: says from when, and offers no cancel", async () => {
    const early = order("pu-002-patient-order-extended", (b) => {
      b.extension_days = 6;
    });
    const { view } = await openOrder(early, { [UNFILLED]: () => capture("pu-018-patient-unfilled-first-week") });
    expect(await screen.findByText("Your carer places")).toBeTruthy();
    expect(screen.getAllByText(/If it is still unfilled on 10 Dec 2026, you can cancel it/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Cancel carer place/ })).toBeNull();
    view.unmount();
  });

  it("every place empty: cancels the whole package, then shows the cancellation under review", async () => {
    const whole = nobodyCame();
    const after = capture("pu-015-cancel-whole-order");
    let cancelled = false;
    const { calls: all, view } = await openOrder(whole, {
      [`GET /api/v1/packages/orders/${whole.id}`]: () => ({ status: 200, body: cancelled ? after.body.order : whole }),
      [`GET /api/v1/packages/orders/${whole.id}/unfilled-slots`]: () => capture("pu-014-patient-unfilled-every-place"),
      [`POST /api/v1/packages/orders/${whole.id}/cancel-unfilled`]: () => {
        cancelled = true;
        return after;
      },
    });
    expect(await screen.findByText(/You can cancel the whole package and get up to ₦170,000 back/)).toBeTruthy();
    await press("Cancel the whole package");
    expect(await screen.findByText("Up to ₦170,000")).toBeTruthy();
    expect(screen.getByText("Your package is cancelled today and no more visits will happen.")).toBeTruthy();
    await press("Cancel the whole package");
    await screen.findByRole("button", { name: "Yes, cancel the package" });
    await press("Yes, cancel the package");
    await waitFor(() => expect(calls(all, "POST", `/api/v1/packages/orders/${whole.id}/cancel-unfilled`)).toHaveLength(1));
    expect(calls(all, "POST", `/api/v1/packages/orders/${whole.id}/cancel-unfilled`)[0].body).toEqual({});
    expect(await screen.findByText("Cancellation")).toBeTruthy();
    expect(screen.getByText("Cancelled on 2 Dec 2026. No more visits will happen.")).toBeTruthy();
    expect(screen.getByTestId("refund-status")).toHaveTextContent("We are reviewing your refund.");
    expect(screen.queryByText("Your carer places")).toBeNull();
    view.unmount();
  });
});
