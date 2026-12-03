import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { CANDIDATES } from "@/test/booking-fixtures";
import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";
import { CATALOGUE, ORDER_CANCELLED_FIELDS, ORDER_DETAIL, STAFFING } from "@/test/package-fixtures";

import { CatalogueView } from "./catalogue/catalogue";
import CataloguePage from "./catalogue/page";
import { OrderView } from "./orders/order-detail";
import { OrdersList } from "./orders/orders-list";
import PayWeightsPage from "./pay-weights/page";
import { PayWeightsView } from "./pay-weights/pay-weights";
import { StaffingQueue } from "./staffing/staffing-queue";

const API = "/api/v1/admin/packages";
const WRITER = ["bookings.read", "pricing.write"];
const READER = ["bookings.read"];
const catalogue = () => ({ [`GET ${API}/catalogue`]: () => jsonResponse(CATALOGUE) });
const carerBasic = CATALOGUE.plans.find((p) => p.family === "carer" && p.tier === "basic")!;

async function reasonAndSave(user: ReturnType<typeof userEvent.setup>, reasonLabel: string, button: string, reason = "Owner asked for it") {
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText(reasonLabel), reason);
  await user.click(dialog.getByRole("button", { name: button }));
  return dialog;
}

describe("who may open the catalogue and pay weights (ADM2-03)", () => {
  it("shows the no-access page to an admin with bookings.read but not pricing.read (Support, Clinical Reviewer, Analyst)", () => {
    const { unmount } = render(withAuth(READER, <CataloguePage />));
    expect(screen.getByRole("alert")).toHaveTextContent("You don't have access to this page");
    unmount();
    render(withAuth(READER, <PayWeightsPage />));
    expect(screen.getByRole("alert")).toHaveTextContent("You don't have access to this page");
  });

  it("opens both pages with pricing.read", async () => {
    stubFetch({ "GET /api/v1/admin/packages/catalogue": () => jsonResponse(CATALOGUE) });
    const { unmount } = render(withAuth(["pricing.read"], <CataloguePage />));
    expect(screen.queryByText("You don't have access to this page")).not.toBeInTheDocument();
    unmount();
    render(withAuth(["pricing.read"], <PayWeightsPage />));
    expect(screen.queryByText("You don't have access to this page")).not.toBeInTheDocument();
  });
});

describe("Package catalogue", () => {
  it("lists every plan with its price and shows a reader no edit buttons", async () => {
    stubFetch(catalogue());
    render(withAuth(READER, <CatalogueView />));
    await screen.findByRole("heading", { level: 1, name: "Package catalogue" });
    const row = within(screen.getByTestId("plan-carer-basic"));
    expect(row.getByText("₦170,000")).toBeInTheDocument();
    expect(row.getByText("Never edited")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit/ })).not.toBeInTheDocument();
    expect(screen.getByText(/needs the pricing.write permission/)).toBeInTheDocument();
  });

  it("shows old and new numbers, needs a reason of 3 characters, and sends the version it was shown", async () => {
    const calls = stubFetch({
      ...catalogue(),
      [`PUT ${API}/plans/${carerBasic.id}`]: () => jsonResponse({ ...carerBasic, monthly_price_kobo: 18_000_000 }),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <CatalogueView />));
    await user.click(await screen.findByRole("button", { name: "Edit Carers Basic" }));
    const dialog = within(await screen.findByRole("dialog"));
    const price = dialog.getByLabelText("Price each month (naira)");
    await user.clear(price);
    await user.type(price, "180000");
    const table = within(dialog.getByRole("table", { name: "Old and new plan values" }));
    expect(table.getByText("₦170,000 a month")).toBeInTheDocument();
    expect(table.getByText("₦180,000 a month")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Why is it changing?"), "ab");
    expect(dialog.getByRole("button", { name: "Save change" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Why is it changing?"), "c");
    await user.click(dialog.getByRole("button", { name: "Save change" }));
    await screen.findByText(/Carers Basic is saved/);
    const put = calls.find((c) => c.key.startsWith("PUT"))!;
    expect(put.body).toMatchObject({ monthly_price_kobo: 18_000_000, version: carerBasic.version, reason: "abc", enabled: true });
  });

  it("refuses a price that is not whole naira or kobo, and an unchanged form", async () => {
    stubFetch(catalogue());
    const user = userEvent.setup();
    render(withAuth(WRITER, <CatalogueView />));
    await user.click(await screen.findByRole("button", { name: "Edit Carers Basic" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Why is it changing?"), "Owner asked");
    expect(dialog.getByRole("button", { name: "Save change" })).toBeDisabled(); // nothing changed yet
    const price = dialog.getByLabelText("Price each month (naira)");
    await user.clear(price);
    await user.type(price, "17000O");
    expect(dialog.getByText(/Type an amount in naira/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Save change" })).toBeDisabled();
  });

  it("shows the server's own words when a rule refuses the edit, and stays open", async () => {
    stubFetch({
      ...catalogue(),
      [`PUT ${API}/plans/${carerBasic.id}`]: () =>
        jsonResponse({ detail: { code: "price_order", message: "Carers Gold must cost more than Carers Basic (₦300,000 a month)." } }, { status: 422 }),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <CatalogueView />));
    await user.click(await screen.findByRole("button", { name: "Edit Carers Basic" }));
    const dialog = within(await screen.findByRole("dialog"));
    const price = dialog.getByLabelText("Price each month (naira)");
    await user.clear(price);
    await user.type(price, "300000");
    await reasonAndSave(user, "Why is it changing?", "Save change");
    expect(await dialog.findByRole("alert")).toHaveTextContent("Carers Gold must cost more than Carers Basic");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes the dialog and warns on the page when somebody else changed it first, then reloads", async () => {
    const calls = stubFetch({
      ...catalogue(),
      [`PUT ${API}/plans/${carerBasic.id}`]: () =>
        jsonResponse({ detail: { code: "stale_version", message: "x", current_version: "newer" } }, { status: 409 }),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <CatalogueView />));
    await user.click(await screen.findByRole("button", { name: "Edit Carers Basic" }));
    const dialog = within(await screen.findByRole("dialog"));
    const price = dialog.getByLabelText("Price each month (naira)");
    await user.clear(price);
    await user.type(price, "180000");
    await reasonAndSave(user, "Why is it changing?", "Save change");
    expect(await screen.findByText(/Someone else changed this after you opened it/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(calls.filter((c) => c.key === `GET ${API}/catalogue`).length).toBeGreaterThan(1));
  });

  it("edits the discount ladder as a whole, refusing a longer term with a smaller discount", async () => {
    const calls = stubFetch({
      ...catalogue(),
      [`PUT ${API}/discounts`]: () => jsonResponse(CATALOGUE.discounts),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <CatalogueView />));
    await user.click(await screen.findByRole("tab", { name: "Discounts" }));
    await user.click(screen.getByRole("button", { name: "Edit discounts" }));
    const dialog = within(await screen.findByRole("dialog"));
    const first = dialog.getByLabelText("Discount (naira)", { selector: "#amount-0" });
    await user.clear(first);
    await user.type(first, "20000"); // 3 months now beats 6 months
    expect(dialog.getByText(/can't get a smaller discount/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Save discounts" })).toBeDisabled();
    await user.clear(first);
    await user.type(first, "6000");
    await reasonAndSave(user, "Why are the discounts changing?", "Save discounts");
    await screen.findByText(/discounts are saved/);
    expect(calls.find((c) => c.key.startsWith("PUT"))!.body).toMatchObject({
      tiers: [{ min_months: 3, discount_kobo: 600_000 }, { min_months: 6, discount_kobo: 1_000_000 }, { min_months: 9, discount_kobo: 1_500_000 }],
      version: CATALOGUE.discounts.version,
    });
  });

  it("shows an error with a retry when the catalogue can't be loaded", async () => {
    stubFetch({ [`GET ${API}/catalogue`]: () => jsonResponse({ detail: "boom" }, { status: 500 }) });
    render(withAuth(READER, <CatalogueView />));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load the package catalogue");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Provider pay weights", () => {
  const previewShares = CATALOGUE.pay.plan_shares.map((s) => ({ ...s, shares: s.shares.map((x) => ({ ...x, each_kobo: x.each_kobo + 1 })) }));

  it("previews the new pay beside the current pay, then saves all five weights with the version", async () => {
    const calls = stubFetch({
      ...catalogue(),
      [`POST ${API}/pay-weights/preview`]: () => jsonResponse({ cut_percent: 20, weights: [], plan_shares: previewShares }),
      [`PUT ${API}/pay-weights`]: () => jsonResponse(CATALOGUE.pay),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PayWeightsView />));
    await screen.findByRole("heading", { level: 1, name: "Provider pay weights" });
    expect(screen.getByRole("button", { name: "Review and save" })).toBeDisabled();
    const nurse = screen.getByLabelText("Nurse");
    await user.clear(nurse);
    await user.type(nurse, "1.5");
    await screen.findByText("Pay with the new weights");
    await waitFor(() => expect(screen.getByRole("button", { name: "Review and save" })).toBeEnabled());
    expect(calls.find((c) => c.key.includes("preview"))!.body).toEqual({
      weights: { carer: "1.000", nurse: "1.500", nutritionist: "1.000", physiotherapist: "1.000", doctor: "1.000" },
    });
    await user.click(screen.getByRole("button", { name: "Review and save" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/what carers, nurses and specialists will be paid/)).toBeInTheDocument();
    expect(within(dialog.getByRole("table", { name: "Old and new weights" })).getByText("1.500")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Why are the weights changing?"), "Nurses carry more risk");
    await user.click(dialog.getByRole("button", { name: "Save weights" }));
    await screen.findByText(/new weights are saved/);
    expect(calls.find((c) => c.key.startsWith("PUT"))!.body).toMatchObject({
      weights: { carer: "1.000", nurse: "1.500", nutritionist: "1.000", physiotherapist: "1.000", doctor: "1.000" },
      version: CATALOGUE.pay.version,
      reason: "Nurses carry more risk",
    });
  });

  it("flags a weight of zero and offers no save", async () => {
    stubFetch(catalogue());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PayWeightsView />));
    const doctor = await screen.findByLabelText("Doctor");
    await user.clear(doctor);
    await user.type(doctor, "0");
    expect(screen.getByText("Fix the highlighted weights first.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review and save" })).toBeDisabled();
  });

  it("is read-only without pricing.write", async () => {
    stubFetch(catalogue());
    render(withAuth(READER, <PayWeightsView />));
    expect(await screen.findByLabelText("Carer")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Review and save" })).not.toBeInTheDocument();
  });
});

describe("Package orders", () => {
  const row = {
    id: ORDER_DETAIL.id,
    order_code: ORDER_DETAIL.order_code,
    patient_id: ORDER_DETAIL.patient_id,
    patient_name: "Placeholder P.",
    patient_masked: true,
    family: "carer",
    tier: "basic",
    term_months: 1,
    total_kobo: 17_000_000,
    status: "active",
    payment_status: "paid",
    paid_at: "2026-12-01T18:08:00",
    refund_required: true,
    created_at: "2026-12-01T18:08:00",
  };

  it("lists orders with the masked patient, the price sold at and a give-back flag", async () => {
    stubFetch({ [`GET ${API}/orders`]: () => jsonResponse({ items: [row], total: 1, limit: 25, offset: 0 }) });
    render(withAuth(READER, <OrdersList />));
    expect(await screen.findByRole("link", { name: row.order_code })).toHaveAttribute("href", `/packages/orders/${row.id}`);
    expect(screen.getByText("masked")).toBeInTheDocument();
    expect(screen.getByText("Carers Basic")).toBeInTheDocument();
    expect(screen.getByText("₦170,000")).toBeInTheDocument();
    expect(screen.getAllByText("Money to give back").length).toBeGreaterThan(0);
  });

  it("filters by status and by money to give back, and says plainly when nothing matches", async () => {
    const calls = stubFetch({ [`GET ${API}/orders`]: () => jsonResponse({ items: [], total: 0, limit: 25, offset: 0 }) });
    const user = userEvent.setup();
    render(withAuth(READER, <OrdersList />));
    await screen.findByText("No package orders match");
    await user.selectOptions(screen.getByLabelText("Status"), "pending_payment");
    await user.click(screen.getByLabelText("Money to give back only"));
    await waitFor(() => expect(calls.at(-1)!.search).toContain("status=pending_payment"));
    expect(calls.at(-1)!.search).toContain("refund_required=true");
    expect(await screen.findByText("Try clearing a filter.")).toBeInTheDocument();
  });
});

describe("Package order detail", () => {
  const path = `${API}/orders/${ORDER_DETAIL.id}`;

  it("lists slots by month with the unfilled ones assignable, the price it was sold at and the pay terms", async () => {
    stubFetch({ [`GET ${path}`]: () => jsonResponse(ORDER_DETAIL) });
    render(withAuth([...READER, "bookings.assign"], <OrderView id={ORDER_DETAIL.id} />));
    expect(await screen.findByRole("heading", { level: 1, name: new RegExp(ORDER_DETAIL.order_code) })).toBeInTheDocument();
    const month = within(screen.getByRole("table", { name: "Positions in month 1" }));
    expect(month.getAllByRole("button", { name: "Assign caregiver" })).toHaveLength(ORDER_DETAIL.slots.length);
    expect(month.getAllByText("Unfilled").length).toBeGreaterThan(0);
    expect(screen.getByText("Price when it was sold")).toBeInTheDocument();
    expect(screen.getByText(/Oakly's cut was 20%/)).toBeInTheDocument();
  });

  it("hides the assign button from someone who can't assign", async () => {
    stubFetch({ [`GET ${path}`]: () => jsonResponse(ORDER_DETAIL) });
    render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    await screen.findByRole("table", { name: "Positions in month 1" });
    expect(screen.queryByRole("button", { name: "Assign caregiver" })).not.toBeInTheDocument();
  });

  it("warns about money to give back and about a staffed month", async () => {
    stubFetch({
      [`GET ${path}`]: () =>
        jsonResponse({ ...ORDER_DETAIL, refund_required: true, refund_required_reason: "Money arrived after it expired.", refund_needs_finance_review: true, staffed_months: [1] }),
    });
    render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    expect(await screen.findByText(/Money arrived after it expired/)).toBeInTheDocument();
    expect(screen.getByText(/Ask Finance before any refund/)).toBeInTheDocument();
  });

  it("explains an unpaid order has no positions yet", async () => {
    stubFetch({ [`GET ${path}`]: () => jsonResponse({ ...ORDER_DETAIL, status: "pending_payment", payment_status: "pending", staffing: null, slots: [] }) });
    render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    expect(await screen.findByText(/There are no positions yet/)).toBeInTheDocument();
    expect(screen.getByText(/the order is not paid yet/)).toBeInTheDocument();
  });

  it("shows a read-only cancellation section with the refund request (capture 027), and no cancel button", async () => {
    stubFetch({ [`GET ${path}`]: () => jsonResponse({ ...ORDER_DETAIL, ...ORDER_CANCELLED_FIELDS }) });
    render(withAuth([...READER, "bookings.cancel"], <OrderView id={ORDER_DETAIL.id} />));
    const section = await screen.findByRole("region", { name: "Cancellation" });
    expect(section).toHaveTextContent("Cancelled byAdmin");
    expect(section).toHaveTextContent("ReasonPatient phoned to cancel");
    expect(section).toHaveTextContent("Care ends2 Dec 2026");
    expect(section).toHaveTextContent("Months used0");
    expect(section).toHaveTextContent("Pending approval");
    expect(section).toHaveTextContent("Suggested₦655,000");
    expect(section).toHaveTextContent("ApprovedNot approved yet");
    expect(section).toHaveTextContent("Refunded so far₦0");
    expect(within(section).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel/i })).not.toBeInTheDocument();
  });

  it("says nothing was refundable when the cancellation has no refund, and shows no section on a running order", async () => {
    stubFetch({
      [`GET ${path}`]: () =>
        jsonResponse({ ...ORDER_DETAIL, ...ORDER_CANCELLED_FIELDS, cancellation: { ...ORDER_CANCELLED_FIELDS.cancellation, refund: null } }),
    });
    const { unmount } = render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    expect(await screen.findByRole("region", { name: "Cancellation" })).toHaveTextContent("Nothing was refundable");
    unmount();
    stubFetch({ [`GET ${path}`]: () => jsonResponse(ORDER_DETAIL) });
    render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("region", { name: "Cancellation" })).not.toBeInTheDocument();
  });

  it("shows an error with a retry when the order can't be loaded", async () => {
    stubFetch({ [`GET ${path}`]: () => jsonResponse({ detail: { code: "not_found", message: "Order not found." } }, { status: 404 }) });
    render(withAuth(READER, <OrderView id={ORDER_DETAIL.id} />));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load this order");
  });
});

describe("Package staffing queue", () => {
  const first = STAFFING.items[0]!;

  it("lists positions that need a caregiver, with the order, the place and the pay for the month", async () => {
    stubFetch({ [`GET ${API}/staffing-queue`]: () => jsonResponse(STAFFING) });
    render(withAuth([...READER, "bookings.assign"], <StaffingQueue />));
    expect(await screen.findAllByRole("button", { name: "Assign caregiver" })).toHaveLength(STAFFING.items.length);
    expect(screen.getAllByRole("link", { name: "Open booking" })[0]).toHaveAttribute("href", `/bookings/${first.booking_id}`);
    expect(screen.getAllByText("Unfilled").length).toBeGreaterThan(0);
  });

  it("lets the filter row wrap, so it does not push the page wider than a phone screen", async () => {
    stubFetch({ [`GET ${API}/staffing-queue`]: () => jsonResponse(STAFFING) });
    render(withAuth(READER, <StaffingQueue />));
    await screen.findAllByText("Unfilled");
    expect(screen.getByLabelText("Status").parentElement).toHaveClass("flex-wrap");
  });

  it("offers the slot to a chosen caregiver with a reason, through the booking assign action, never forced", async () => {
    const calls = stubFetch({
      [`GET ${API}/staffing-queue`]: () => jsonResponse(STAFFING),
      [`GET /api/v1/admin/bookings/${first.booking_id}/candidates`]: () => jsonResponse({ items: CANDIDATES }),
      [`POST /api/v1/admin/bookings/${first.booking_id}/assign`]: () => jsonResponse({ ok: true }),
    });
    const user = userEvent.setup();
    render(withAuth([...READER, "bookings.assign"], <StaffingQueue />));
    await user.click((await screen.findAllByRole("button", { name: "Assign caregiver" }))[0]!);
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Offer to caregiver" })).toBeDisabled();
    await user.click(await dialog.findByRole("radio", { name: /Placeholder Nurse One/ }));
    await user.type(dialog.getByLabelText("Why are you assigning by hand?"), "Nobody accepted");
    await user.click(dialog.getByRole("button", { name: "Offer to caregiver" }));
    await screen.findByText(/Waiting for them to accept/);
    expect(calls.find((c) => c.key.startsWith("POST"))!.body).toEqual({ caregiver_id: CANDIDATES[0]!.caregiver_id, reason: "Nobody accepted", force: false });
  });

  it("says when nothing needs staffing, and which status has none", async () => {
    stubFetch({ [`GET ${API}/staffing-queue`]: () => jsonResponse({ items: [], total: 0, limit: 25, offset: 0 }) });
    const user = userEvent.setup();
    render(withAuth(READER, <StaffingQueue />));
    expect(await screen.findByText("Every package position has a caregiver")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Status"), "replacing");
    expect(await screen.findByText("No positions are replacing")).toBeInTheDocument();
  });
});
