import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";
import { CANCEL_PLACE, CANCEL_PLACE_FORBIDDEN, ORDER_EXTENDED, ORDER_MAKEUP, QUEUE_OVERDUE, UNFILLED_EVERY_PLACE, UNFILLED_ONE_OPEN } from "@/test/unfilled-fixtures";

import { OrderView } from "./orders/order-detail";
import { StaffingQueue } from "./staffing/staffing-queue";

// Every body is a live capture (test/unfilled-fixtures.ts); only the whole-package case reuses the patient's read of a second order.
const API = "/api/v1/admin/packages";
const READER = ["bookings.read"];
const CANCELLER = ["bookings.read", "bookings.cancel"];
const ORDER = `${API}/orders/${ORDER_EXTENDED.id}`;
const OPEN_SLOT = UNFILLED_ONE_OPEN.positions[1].slot_id;

describe("Package staffing queue: overdue places", () => {
  it("filters on overdue and flags an overdue place with its days and the patient's option", async () => {
    const calls = stubFetch({ [`GET ${API}/staffing-queue`]: () => jsonResponse(QUEUE_OVERDUE) });
    const user = userEvent.setup();
    render(withAuth(READER, <StaffingQueue />));
    expect(await screen.findByText("Overdue: 20 days unfilled")).toBeInTheDocument();
    expect(screen.getByText("The patient may now cancel this place for a refund.")).toBeInTheDocument();
    expect(calls[0]!.search).not.toContain("overdue");

    await user.selectOptions(screen.getByLabelText("Overdue"), "Overdue only");
    await waitFor(() => expect(calls.at(-1)!.search).toContain("overdue=true"));
    await user.selectOptions(screen.getByLabelText("Overdue"), "Not overdue");
    await waitFor(() => expect(calls.at(-1)!.search).toContain("overdue=false"));
  });

  it("says no place is overdue when the overdue filter finds none", async () => {
    stubFetch({ [`GET ${API}/staffing-queue`]: () => jsonResponse({ items: [], total: 0, limit: 25, offset: 0 }) });
    const user = userEvent.setup();
    render(withAuth(READER, <StaffingQueue />));
    await screen.findByText("Every package position has a caregiver");
    await user.selectOptions(screen.getByLabelText("Overdue"), "Overdue only");
    expect(await screen.findByText("No place is overdue")).toBeInTheDocument();
  });
});

describe("Package order: places nobody took", () => {
  it("shows the extension on the term and each slot's wait and alert", async () => {
    stubFetch({ [`GET ${ORDER}`]: () => jsonResponse(ORDER_EXTENDED), [`GET ${ORDER}/unfilled-slots`]: () => jsonResponse(UNFILLED_ONE_OPEN) });
    render(withAuth(READER, <OrderView id={ORDER_EXTENDED.id} />));
    expect(await screen.findByText(/extended by 20 days for places nobody took; no charge/)).toBeInTheDocument();
    const slots = within(screen.getByRole("table", { name: "Positions in month 1" }));
    expect(slots.getByText("Waited 20 days")).toBeInTheDocument();
    expect(slots.getByText(/^Alerted /)).toBeInTheDocument();
    expect(slots.getByText(/^First taken /)).toBeInTheDocument();
  });

  it("shows the make-up days a one-month package adds to the child that waited, with no pay added", async () => {
    const path = `${API}/orders/${ORDER_MAKEUP.id}`;
    stubFetch({ [`GET ${path}`]: () => jsonResponse(ORDER_MAKEUP), [`GET ${path}/unfilled-slots`]: () => jsonResponse(UNFILLED_ONE_OPEN) });
    render(withAuth(READER, <OrderView id={ORDER_MAKEUP.id} />));
    const slots = within(await screen.findByRole("table", { name: "Positions in month 1" }));
    expect(slots.getAllByText("Make-up: 6 days, no pay added")).toHaveLength(2);
    expect(slots.getAllByText("Never taken")).toHaveLength(2);
  });

  it("lists the places with the refund each would suggest; a reader sees no cancel button", async () => {
    stubFetch({ [`GET ${ORDER}`]: () => jsonResponse(ORDER_EXTENDED), [`GET ${ORDER}/unfilled-slots`]: () => jsonResponse(UNFILLED_ONE_OPEN) });
    render(withAuth(READER, <OrderView id={ORDER_EXTENDED.id} />));
    const card = within(await screen.findByRole("region", { name: "Places nobody has taken" }));
    expect(await card.findByText(/The term was extended by/)).toHaveTextContent("it now ends 1 Mar 2027 instead of 9 Feb 2027");
    const rows = within(card.getByRole("table", { name: "Month-1 places and the unfilled rule" })).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Carer 1");
    expect(rows[1]).toHaveTextContent("A caregiver took it");
    expect(rows[2]).toHaveTextContent("Carer 2");
    expect(rows[2]).toHaveTextContent("20 days");
    expect(rows[2]).toHaveTextContent("Open since 26 Nov 2026");
    expect(rows[2]).toHaveTextContent("₦255,000");
    expect(screen.queryByRole("button", { name: /^Cancel carer/ })).not.toBeInTheDocument();
    expect(card.getByText(/needs the bookings.cancel permission/)).toBeInTheDocument();
  });

  it("cancels a place for the patient with a required reason, and says a different admin approves the refund", async () => {
    const calls = stubFetch({
      [`GET ${ORDER}`]: () => jsonResponse(ORDER_EXTENDED),
      [`GET ${ORDER}/unfilled-slots`]: () => jsonResponse(UNFILLED_ONE_OPEN),
      [`POST ${ORDER}/slots/${OPEN_SLOT}/cancel`]: () => jsonResponse(CANCEL_PLACE),
    });
    const user = userEvent.setup();
    render(withAuth(CANCELLER, <OrderView id={ORDER_EXTENDED.id} />));
    await user.click(await screen.findByRole("button", { name: "Cancel carer 2" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/A refund of up to ₦255,000 is requested\. The refund is requested as staff, so a different admin approves it/)).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/^Why\?/), "ab");
    expect(dialog.getByRole("button", { name: "Cancel the place" })).toBeDisabled();
    await user.type(dialog.getByLabelText(/^Why\?/), "c phoned");
    await user.click(dialog.getByRole("button", { name: "Cancel the place" }));
    expect(await screen.findByText(/Carer 2 is cancelled for the rest of the term\. Refund of up to ₦255,000 requested\./)).toBeInTheDocument();
    expect(calls.find((c) => c.key.startsWith("POST"))!.body).toEqual({ reason: "abc phoned" });
  });

  it("keeps the dialog open with the server's answer when the cancel is refused", async () => {
    stubFetch({
      [`GET ${ORDER}`]: () => jsonResponse(ORDER_EXTENDED),
      [`GET ${ORDER}/unfilled-slots`]: () => jsonResponse(UNFILLED_ONE_OPEN),
      [`POST ${ORDER}/slots/${OPEN_SLOT}/cancel`]: () => jsonResponse(CANCEL_PLACE_FORBIDDEN, { status: 403 }),
    });
    const user = userEvent.setup();
    render(withAuth(CANCELLER, <OrderView id={ORDER_EXTENDED.id} />));
    await user.click(await screen.findByRole("button", { name: "Cancel carer 2" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/^Why\?/), "Patient phoned");
    await user.click(dialog.getByRole("button", { name: "Cancel the place" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Access denied. Missing permission: bookings.cancel");
  });

  it("every place empty: offers the whole-package cancel with its refund and sends the reason", async () => {
    const id = UNFILLED_EVERY_PLACE.order_id;
    const path = `${API}/orders/${id}`;
    const calls = stubFetch({
      [`GET ${path}`]: () => jsonResponse({ ...ORDER_MAKEUP, id, extension_days: 20 }),
      [`GET ${path}/unfilled-slots`]: () => jsonResponse(UNFILLED_EVERY_PLACE),
      [`POST ${path}/cancel-unfilled`]: () => jsonResponse({ outcome: "cancelled", order: { ...ORDER_MAKEUP, id } }),
    });
    const user = userEvent.setup();
    render(withAuth(CANCELLER, <OrderView id={id} />));
    expect(await screen.findByText(/Nobody ever took any place\. Cancelling the whole package suggests a refund of/)).toHaveTextContent("₦170,000");
    await user.click(screen.getByRole("button", { name: "Cancel the whole package" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/^Why\?/), "Nobody came");
    await user.click(dialog.getByRole("button", { name: "Cancel the package" }));
    expect(await screen.findByText(/The package is cancelled\. Refund of up to ₦170,000 requested\./)).toBeInTheDocument();
    expect(calls.find((c) => c.key === `POST ${path}/cancel-unfilled`)!.body).toEqual({ reason: "Nobody came" });
  });

  it("after a place is cancelled, says the last place goes only with the whole package, which waits for the refund", async () => {
    // Seen on the simulator pass (order with both places empty, one cancelled by an admin): the server answers place 2
    // `last_position` and the whole package `refund_in_progress`. Edited from the captured view to that state.
    const [p1, p2] = UNFILLED_EVERY_PLACE.positions;
    const after = {
      ...UNFILLED_EVERY_PLACE,
      positions: [
        { ...p1, status: "void", position_cancelled_at: "2026-12-02T11:51:00", can_cancel: false, blocked_code: "already_cancelled", refund_kobo: null },
        { ...p2, can_cancel: false, blocked_code: "last_position", refund_kobo: null },
      ],
      whole_order: { ...UNFILLED_EVERY_PLACE.whole_order, can_cancel: false, blocked_code: "refund_in_progress", refund_kobo: null },
    };
    const id = UNFILLED_EVERY_PLACE.order_id;
    const path = `${API}/orders/${id}`;
    const voided = ORDER_MAKEUP.slots.map((s, i) => (i === 0 ? { ...s, status: "void", position_cancelled_at: "2026-12-02T11:51:00" } : s));
    stubFetch({ [`GET ${path}`]: () => jsonResponse({ ...ORDER_MAKEUP, id, slots: voided }), [`GET ${path}/unfilled-slots`]: () => jsonResponse(after) });
    render(withAuth(CANCELLER, <OrderView id={id} />));
    const card = within(await screen.findByRole("region", { name: "Places nobody has taken" }));
    expect(await card.findByText("The only place left: only the whole package can be cancelled")).toBeInTheDocument();
    expect(card.getByText(/The whole package can't be cancelled under this rule now: another refund of this order is being reviewed\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel (carer|the whole)/ })).not.toBeInTheDocument();
    // The voided slot's make-up will never be worked: not shown; the live one keeps its line.
    expect(within(screen.getByRole("table", { name: "Positions in month 1" })).getAllByText("Make-up: 6 days, no pay added")).toHaveLength(1);
  });

  it("reads nothing more on an order that was never alerted or extended", async () => {
    const quiet = { ...ORDER_EXTENDED, extension_days: 0, slots: ORDER_EXTENDED.slots.map((s) => ({ ...s, unstaffed_alerted_at: null })) };
    const calls = stubFetch({ [`GET ${ORDER}`]: () => jsonResponse(quiet) });
    render(withAuth(CANCELLER, <OrderView id={ORDER_EXTENDED.id} />));
    await screen.findByRole("table", { name: "Positions in month 1" });
    expect(screen.queryByRole("region", { name: "Places nobody has taken" })).not.toBeInTheDocument();
    expect(calls.map((c) => c.key)).toEqual([`GET ${ORDER}`]);
  });
});
