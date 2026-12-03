import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ScrollView } from "react-native";

import { queryClient } from "../src/api/queryClient";
import { lagosToday, payByDay, priceChangeSentence, refundStatusText, renewAsIsBody, renewalState } from "../src/domain/packageLifecycle";
import { packageOrderIdOf, parsePushTap, toNotification } from "../src/domain/notifications";
import { EMPTY_PACKAGE_DRAFT } from "../src/domain/packages";
import { usePackageDraft } from "../src/hooks/packageDraft";
import { packagePaymentPolling } from "../src/hooks/usePackagePaymentCheck";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests } from "../test-utils/fakeApi";
import { calls, catalogueReply, order } from "../test-utils/packages";

import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })), dismissBrowser: jest.fn(async () => ({ type: "dismiss" })) }));
const mockOpenBrowser = jest.requireMock("expo-web-browser").openBrowserAsync as jest.Mock;

// Bodies are the backend's own live captures (backend/docs/fe-captures/patient-care-package-renewal/ and -cancel/), copied as
// test-utils/captures/pr-* and pc-*. Only dates are moved, so the tests do not depend on today's date.
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const today = () => Date.parse(`${lagosToday()}T00:00:00Z`);

/** A running paid order whose last day is `daysLeft` from today, its renewal window open, and its renewal (if any) moved along. */
const running = (name: string, daysLeft = 5, edit?: (b: any) => void) =>
  order(name, (b) => {
    b.ends_on = iso(today() + daysLeft * DAY);
    b.renewal_opens_on = iso(today() + (daysLeft - 7) * DAY);
    if (b.renewal) {
      b.renewal.starts_on = iso(today() + (daysLeft + 1) * DAY);
      b.renewal.payment_expires_at = `${b.ends_on}T23:00:00`;
    }
    edit?.(b);
  });

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const SLOW = { timeout: 4000 };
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

beforeAll(() => disableCacheGcForTests(queryClient));
beforeEach(() => {
  queryClient.clear();
  usePackageDraft.setState({ draft: EMPTY_PACKAGE_DRAFT });
});
afterAll(() => queryClient.clear());

describe("renewal and cancel, the rules", () => {
  it("reads the renewal state from the order, never from the phone's own sums", () => {
    const now = Date.parse("2026-12-26T09:00:00Z");
    const pending = order("pr-006-order-with-its-renewal");
    expect(renewalState(pending, now)).toMatchObject({ kind: "pay" });
    expect(renewalState(order("pr-014-order-with-its-expired-renewal"), now)).toMatchObject({ kind: "renew_again" });
    expect(renewalState(order("pr-003-order-before-the-window"), Date.parse("2026-12-10T09:00:00Z"))).toEqual({ kind: "none" });
    // Inside the window with no renewal: the plan is no longer sold.
    expect(renewalState(order("pr-003-order-before-the-window"), now)).toEqual({ kind: "unavailable" });
    // A renewal whose pay-by time has passed reads as run out, even before the sweep marks it.
    const lapsed = { ...pending, renewal: { ...pending.renewal, payment_expires_at: "2026-12-20T10:00:00" } };
    expect(renewalState(lapsed, now)).toMatchObject({ kind: "renew_again" });
    // Cancelled or past its last day: nothing to renew.
    expect(renewalState(order("pc-014-order-after-cancel"), now)).toEqual({ kind: "none" });
    expect(renewalState(pending, Date.parse("2027-01-02T09:00:00Z"))).toEqual({ kind: "none" });
  });

  it("says how the price moved, and the last day to pay in Lagos", () => {
    expect(priceChangeSentence(order("pr-007-renewal-order").renewal_of)).toBe("The monthly price has gone up by ₦10,000 since you last paid.");
    expect(priceChangeSentence({ monthly_change_kobo: -500000, price_changed: true })).toBe("The monthly price has gone down by ₦5,000 since you last paid.");
    expect(priceChangeSentence({ monthly_change_kobo: 0, price_changed: false })).toBe("The monthly price is the same as before.");
    // 23:00 UTC is midnight in Lagos: the last day to pay is the 1st.
    expect(payByDay("2027-01-01T23:00:00")).toBe("1 Jan 2027");
  });

  it("renews as it is: same tier, term, tasks, extras, picks and address, and this order's id", () => {
    const o = order("pr-014-order-with-its-expired-renewal");
    const body = renewAsIsBody(o, "key-placeholder-0001")!;
    expect(body).toMatchObject({ idempotency_key: "key-placeholder-0001", tier: o.tier, term_months: o.term_months, task_codes: o.task_codes, renews_order_id: o.id });
    expect(body).not.toHaveProperty("starts_on");
    expect(body).not.toHaveProperty("expected_total_kobo");
    expect(renewAsIsBody({ ...o, patient_latitude: null })).toBeNull();
  });

  it("never says refunded before the server does", () => {
    expect(refundStatusText({ status: "pending_approval", refunded_kobo: 0 })).toBe("We are reviewing your refund.");
    expect(refundStatusText({ status: "processing", refunded_kobo: 0 })).toMatch(/on its way/);
    expect(refundStatusText({ status: "needs_attention", refunded_kobo: 0 })).toMatch(/bank details/);
    expect(refundStatusText({ status: "succeeded", refunded_kobo: 21500000 })).toBe("Refunded ₦215,000 to the card you paid with.");
    expect(refundStatusText({ status: "rejected", refunded_kobo: 0 })).toMatch(/contact Oakly support/);
    expect(refundStatusText({ status: "something_new", refunded_kobo: 0 })).toBe("Oakly is checking your refund.");
  });

  it("opens the package from the renewal, cancel and refund notices, in the feed and from a push", () => {
    const renewal = capture("pr-008-notifications").body.items[0];
    expect(toNotification(renewal).packageOrderId).toBe(renewal.data.order_id);
    for (const row of capture("pc-022-notifications").body.items) expect(toNotification(row).packageOrderId).toBe(row.data.order_id);
    // The renewal push has `type` and `order_id` but no `target` (renewal guide, 005).
    expect(parsePushTap({ type: "package_renewal", order_id: "00000000-0000-4000-8000-0000000000aa" })).toEqual({ destination: "package_order", orderId: "00000000-0000-4000-8000-0000000000aa", notificationId: null });
    expect(packageOrderIdOf({ target: "booking_detail", order_id: "x" })).toBeNull();
    expect(packageOrderIdOf({ type: "something_else", order_id: "x" })).toBeNull();
  });
});

describe("My package: renewal", () => {
  it("shows the new term, the total, the price change and the last day to pay, and pays the renewal's own link", async () => {
    const o = running("pr-006-order-with-its-renewal");
    const renewal = order("pr-007-renewal-order", (b) => {
      b.id = o.renewal.id;
      b.payment_expires_at = o.renewal.payment_expires_at;
    });
    const { view } = await openOrder(o, { [`GET /api/v1/packages/orders/${renewal.id}`]: () => ({ status: 200, body: renewal }) });
    expect(screen.getByText("Time to renew")).toBeTruthy();
    expect(screen.getByText("₦180,000")).toBeTruthy();
    expect(await screen.findByText("The monthly price has gone up by ₦10,000 since you last paid.")).toBeTruthy();
    expect(screen.getByText(/Nothing is charged unless you pay\. If you don't, your package simply ends on/)).toBeTruthy();
    mockOpenBrowser.mockClear();
    await press("Renew and pay");
    // The payment screen opens the RENEWAL's own checkout link, not the running order's.
    await waitFor(() => expect(mockOpenBrowser).toHaveBeenCalled(), SLOW);
    expect(mockOpenBrowser.mock.calls[0][0]).toBe(renewal.payment_url);
    view.unmount();
  });

  it("after paying a renewal, View my package then Back goes to the package list, not Home (SP2-07)", async () => {
    packagePaymentPolling.intervalMs = 0;
    const o = running("pr-006-order-with-its-renewal");
    const renewal = order("pr-007-renewal-order", (b) => {
      b.id = o.renewal.id;
      b.payment_expires_at = o.renewal.payment_expires_at;
    });
    const paid = { ...renewal, status: "active", payment_status: "paid", paid_at: "2026-12-03T09:00:00", paid_kobo: renewal.price.total_kobo };
    const { view } = await openOrder(o, {
      [`GET /api/v1/packages/orders/${renewal.id}`]: () => ({ status: 200, body: paid }),
      [`POST /api/v1/packages/orders/${renewal.id}/verify-payment`]: () => ({ status: 200, body: { outcome: "paid", order: paid } }),
    });
    await press("Renew and pay");
    expect(await screen.findByText(/Payment Successful\./, {}, SLOW)).toBeTruthy();
    await press("View my package");
    expect(await screen.findByText("What you bought")).toBeTruthy();
    await press("Go back");
    // The list of the patient's packages (titled "My packages"; Home only has the "My Packages" tile), not Home.
    expect(await screen.findByText("My packages")).toBeTruthy();
    packagePaymentPolling.intervalMs = 3_000;
    view.unmount();
  });

  it("a paid renewal: says the next term is booked and opens it", async () => {
    const o = running("pr-006-order-with-its-renewal", 5, (b) => {
      b.renewal.status = "active";
      b.renewal.payment_status = "paid";
      b.renewal.payment_url = null;
    });
    const { view } = await openOrder(o);
    expect(screen.getByText("Renewed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "See your next term" })).toBeTruthy();
    view.unmount();
  });

  it("a renewal that ran out: Renew sends the same package with this order's id, and the new renewal shows before paying", async () => {
    const o = running("pr-014-order-with-its-expired-renewal");
    const created = order("pr-018-checkout-renewal");
    const { calls: all, view } = await openOrder(o, { "POST /api/v1/packages/orders": () => ({ status: 201, body: created }) });
    expect(screen.getByText("Your renewal was not paid in time")).toBeTruthy();
    await press("Renew");
    await waitFor(() => expect(calls(all, "POST", "/api/v1/packages/orders")).toHaveLength(1));
    expect(calls(all, "POST", "/api/v1/packages/orders")[0].body).toMatchObject({ renews_order_id: o.id, tier: o.tier, term_months: o.term_months });
    // The running order is read again (its `renewal` now points at the new one).
    await waitFor(() => expect(calls(all, "GET", `/api/v1/packages/orders/${o.id}`).length).toBeGreaterThan(1));
    view.unmount();
  });

  it("shows the server's sentence when renewing is refused", async () => {
    const o = running("pr-014-order-with-its-expired-renewal");
    const tooEarly = capture("pr-017-checkout-renewal-too-early");
    const { view } = await openOrder(o, { "POST /api/v1/packages/orders": () => tooEarly });
    await press("Renew");
    expect(await screen.findByText("You can renew from 25 Dec 2026.")).toBeTruthy();
    view.unmount();
  });

  it("an expired renewal points back to the package it continues, not to a new package", async () => {
    // Seen on the simulator: the renewal notice opens the renewal itself, which may have run out.
    const r = order("pr-007-renewal-order", (b) => {
      b.status = "expired";
      b.payment_url = null;
    });
    const { view } = await openOrder(r);
    expect(screen.getByText("This renewal was not paid in time. You can still renew from your current package until its last day.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go to your current package" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start a new package" })).toBeNull();
    view.unmount();
  });

  it("the renewal order itself says what it continues and how the price moved", async () => {
    const r = order("pr-007-renewal-order", (b) => {
      b.payment_expires_at = new Date(Date.now() + 20 * 3_600_000).toISOString().replace("Z", "");
    });
    const { view } = await openOrder(r);
    expect(screen.getByText("Renewal")).toBeTruthy();
    expect(screen.getByText("PKG-T5TMA7AA")).toBeTruthy();
    expect(screen.getByText("The monthly price has gone up by ₦10,000 since you last paid.")).toBeTruthy();
    view.unmount();
  });
});

describe("My package: cancel", () => {
  const preview = (name: string) => () => capture(name);

  it("shows the preview: when care ends, months used and cancelled, the working of the suggested refund; confirm sends the cancel", async () => {
    const o = order("pc-011-order-before-cancel");
    const after = capture("pc-013-cancel-in-month-two");
    let cancelled = false;
    const { calls: all, view } = await openOrder(o, {
      // The server's order as it is now: the running one until the cancel is sent, the cancelled one after.
      [`GET /api/v1/packages/orders/${o.id}`]: () => ({ status: 200, body: cancelled ? after.body.order : o }),
      [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: preview("pc-012-preview-in-month-two"),
      [`POST /api/v1/packages/orders/${o.id}/cancel`]: () => {
        cancelled = true;
        return after;
      },
    });
    await press("Cancel package");
    expect(await screen.findByText("Your care continues until the end of the month that has started. The months after it are cancelled.")).toBeTruthy();
    expect(screen.getByText("6 Dec 2026")).toBeTruthy();
    expect(screen.getByText("2 months")).toBeTruthy();
    expect(screen.getByText("1 month")).toBeTruthy();
    expect(screen.getByText("₦220,000")).toBeTruthy();
    expect(screen.getByText("-₦5,000")).toBeTruthy();
    expect(screen.getByText("₦215,000")).toBeTruthy();
    expect(screen.getByText(/Oakly reviews this refund and may approve a different amount, never more/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Why are you cancelling? (optional)"), "Moving abroad");
    await press("Cancel package");
    expect(await screen.findByText("Cancel this package?")).toBeTruthy();
    const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
    scrollTo.mockClear();
    await press("Yes, cancel");
    await waitFor(() => expect(calls(all, "POST", `/api/v1/packages/orders/${o.id}/cancel`)).toHaveLength(1));
    expect(calls(all, "POST", `/api/v1/packages/orders/${o.id}/cancel`)[0].body).toEqual({ reason: "Moving abroad" });
    // Back on My package (the cancel screen closes), the answer's order shows at once: cancelled, the refund under review, never "refunded".
    await waitFor(() => expect(screen.queryByText("What happens")).toBeNull(), SLOW);
    expect(await screen.findByText("Cancellation", {}, SLOW)).toBeTruthy();
    expect(screen.getByText("We are reviewing your refund.")).toBeTruthy();
    expect(screen.getByText("₦215,000 (Oakly approves the amount)")).toBeTruthy();
    expect(screen.queryByText(/^Refunded/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel package" })).toBeNull();
    // The page goes back to the top, where the new status is said: it was left scrolled at the Cancel button (SP2-06).
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
    view.unmount();
  });

  it("before the term starts: no 'care ends' date and no started month; the whole payment is the suggestion", async () => {
    // Seen on the simulator: the server's `effective_on` is today when nothing has started, so the screen must not call it the end of care.
    const o = order("pc-011-order-before-cancel");
    const { view } = await openOrder(o, { [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: () => capture("pc-003-preview-before-the-start") });
    await press("Cancel package");
    expect(await screen.findByText(/Nothing has started yet/)).toBeTruthy();
    expect(screen.queryByText("Care ends")).toBeNull();
    expect(screen.queryByText(/The month that has started is not refunded/)).toBeNull();
    expect(screen.getAllByText("₦655,000").length).toBeGreaterThan(0);
    await press("Cancel package");
    expect(await screen.findByText("Your care has not started, so no visits will happen. Oakly will review your refund and tell you when it is sent.")).toBeTruthy();
    await press("No, keep it");
    view.unmount();
  });

  it("an unpaid order says once that nothing is charged (the server's sentence), with no refund working", async () => {
    // Shape from the backend's preview for an unpaid order (care_package_cancel.preview, kind "unpaid"); seen live on the simulator.
    const o = order("pc-011-order-before-cancel");
    const unpaid = { can_cancel: true, kind: "unpaid", effective_on: "2026-12-02", refund_kobo: 0, needs_approval: false,
      message: "This order is not paid, so cancelling it only closes it. Nothing is charged." };
    const { view } = await openOrder(o, { [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: () => ({ status: 200, body: unpaid }) });
    await press("Cancel package");
    expect(await screen.findByText(unpaid.message)).toBeTruthy();
    expect(screen.queryByText(/Nothing has been paid for this package/)).toBeNull();
    expect(screen.queryByText("What happens")).toBeNull();
    await press("Cancel package");
    expect(await screen.findByText("This order will be closed. Nothing is charged.")).toBeTruthy();
    await press("No, keep it");
    view.unmount();
  });

  it("keep my package goes back without cancelling", async () => {
    const o = order("pc-011-order-before-cancel");
    const { calls: all, view } = await openOrder(o, { [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: preview("pc-012-preview-in-month-two") });
    await press("Cancel package");
    await fireEvent.press(await screen.findByRole("button", { name: "Keep my package" }));
    expect(await screen.findByText("What you bought")).toBeTruthy();
    expect(calls(all, "POST", `/api/v1/packages/orders/${o.id}/cancel`)).toHaveLength(0);
    view.unmount();
  });

  it("a package that can't be cancelled says why, with no cancel button", async () => {
    const o = order("pc-011-order-before-cancel");
    const { view } = await openOrder(o, {
      [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: () => ({ status: 200, body: { ...capture("pc-007-preview-of-a-cancelled-order").body } }),
    });
    await press("Cancel package");
    expect(await screen.findByText("This order is already cancelled.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yes, cancel" })).toBeNull();
    view.unmount();
  });

  it("a refused cancel shows the server's sentence; a paid renewal offers to open it", async () => {
    const o = order("pc-011-order-before-cancel");
    const renewalId = "00000000-0000-4000-8000-0000000000bb";
    const { view } = await openOrder(o, {
      [`GET /api/v1/packages/orders/${o.id}/cancellation-preview`]: preview("pc-012-preview-in-month-two"),
      // Shape from the guide's error table (renewal_paid is backend-tested, not captured); the id is a placeholder.
      [`POST /api/v1/packages/orders/${o.id}/cancel`]: () => ({ status: 409, body: { detail: { code: "renewal_paid", message: "Cancel the renewal first.", renewal_order_id: renewalId } } }),
    });
    await press("Cancel package");
    await screen.findByText("What happens");
    await press("Cancel package");
    await press("Yes, cancel");
    expect(await screen.findByText("Cancel the renewal first.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open the renewal" })).toBeTruthy();
    view.unmount();
  });

  it("a package cancelled before it started says no visits will happen, not 'care continues until'", async () => {
    const o = order("pc-014-order-after-cancel", (b) => {
      b.cancellation = { ...b.cancellation, months_used: 0 };
    });
    const { view } = await openOrder(o);
    expect(screen.getByText("Cancelled before your care started, so no visits will happen.")).toBeTruthy();
    expect(screen.queryByText(/Your care continues until/)).toBeNull();
    view.unmount();
  });

  it("a refunded package says how much went back, only once the server says succeeded", async () => {
    const o = order("pc-014-order-after-cancel", (b) => {
      b.cancellation = capture("pc-021-order-refunded").body.cancellation;
    });
    const { view } = await openOrder(o);
    expect(screen.getByText("Refunded ₦215,000 to the card you paid with.")).toBeTruthy();
    expect(screen.getByText("₦215,000")).toBeTruthy();
    view.unmount();
  });
});
