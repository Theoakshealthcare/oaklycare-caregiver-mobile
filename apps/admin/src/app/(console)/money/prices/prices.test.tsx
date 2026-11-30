import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { CATALOG, NO_PRICE_DETAIL, SUPERSEDED_DETAIL, V1, V2 } from "@/test/price-fixtures";
import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";

import Page from "./page";
import { PricesView } from "./prices";

const LATEST = "/api/v1/booking-settings/latest";
const LIST = "/api/v1/booking-settings/";
const CAT = "/api/v1/admin/service-catalog";
const PUT = `/api/v1/booking-settings/${V2.id}`;
const WRITER = ["bookings.read", "pricing.write"];

const readHandlers = (latest: unknown = V2) => ({
  [`GET ${LATEST}`]: () => (latest === null ? jsonResponse({ detail: "Booking settings not found" }, { status: 404 }) : jsonResponse(latest)),
  [`GET ${LIST}`]: () => jsonResponse(latest === null ? [] : [V2, V1]),
  [`GET ${CAT}`]: () => jsonResponse(CATALOG),
});

const service = (name: string) => within(screen.getByTestId(`service-${name}`));

async function fillReasonAndConfirm(user: ReturnType<typeof userEvent.setup>, label = "Publish prices", reason = "Placeholder: owner's launch prices") {
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText("Why are the prices changing?"), reason);
  await user.click(dialog.getByRole("button", { name: label }));
  return dialog;
}

describe("PricesView: reading", () => {
  it("shows the latest version, each service's price per hour, and enabled and bookable status", async () => {
    stubFetch(readHandlers());
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    expect(screen.getByLabelText("Base fee per hour (naira)")).toHaveValue("6500");
    expect(screen.getByLabelText("Platform fee (percent)")).toHaveValue("10");
    expect(screen.getByLabelText("Surge multiplier")).toHaveValue("1.5");
    expect(screen.getByRole("checkbox", { name: "Surge pricing on" })).toBeChecked();

    expect(service("nurse").getByLabelText("Nurse multiplier")).toHaveValue("1");
    expect(service("nurse").getByLabelText("Nurse price per hour")).toHaveTextContent("₦6,500 / hour");
    expect(service("nurse").getByText("Bookable")).toBeInTheDocument();
    expect(service("nurse").getByRole("switch")).toBeChecked();

    expect(service("doctor").getByLabelText("Doctor price per hour")).toHaveTextContent("₦13,000 / hour");
    expect(service("doctor").getByText("Priced")).toBeInTheDocument();
    expect(service("doctor").getByText("Not bookable")).toBeInTheDocument(); // priced but switched off
    expect(service("doctor").getByRole("switch")).not.toBeChecked();

    expect(service("caregiver").getByLabelText("Caregiver price per hour")).toHaveTextContent("No price");
    expect(service("caregiver").getByText("Not priced")).toBeInTheDocument();
  });

  it("updates the price per hour as the admin types, and a blank multiplier is 'No price'", async () => {
    stubFetch(readHandlers());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "0.6");
    expect(service("caregiver").getByLabelText("Caregiver price per hour")).toHaveTextContent("₦3,900 / hour");
    await user.clear(service("doctor").getByLabelText("Doctor multiplier"));
    expect(service("doctor").getByLabelText("Doctor price per hour")).toHaveTextContent("No price");
    await user.clear(service("nurse").getByLabelText("Nurse multiplier"));
    expect(service("nurse").getByLabelText("Nurse price per hour")).toHaveTextContent("₦6,500 / hour"); // nurse falls back to 1.0
  });

  it("lists the version history, newest first, read-only", async () => {
    stubFetch(readHandlers());
    render(withAuth(WRITER, <PricesView />));
    const history = within(await screen.findByRole("region", { name: "Version history" }));
    const rows = history.getAllByRole("row");
    expect(rows).toHaveLength(3); // header + two versions
    expect(within(rows[1]!).getByText("Current")).toBeInTheDocument();
    expect(rows[1]!).toHaveTextContent("₦6,500");
    expect(rows[1]!).toHaveTextContent("On, 1.5x");
    expect(rows[2]!).toHaveTextContent("₦5,000");
    expect(rows[2]!).toHaveTextContent("Doctor 2x");
  });

  it("explains that nothing is published yet and starts the first version blank", async () => {
    stubFetch(readHandlers(null));
    render(withAuth(WRITER, <PricesView />));
    await screen.findByText(/No prices have been published yet/);
    expect(screen.getByLabelText("Base fee per hour (naira)")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Review and publish first version" })).toBeDisabled();
  });

  it("shows an error with a retry when the prices can't be loaded", async () => {
    stubFetch({ ...readHandlers(), [`GET ${LATEST}`]: () => jsonResponse({ detail: "boom" }, { status: 500 }) });
    render(withAuth(WRITER, <PricesView />));
    expect(await screen.findByText(/We couldn't load the prices/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("PricesView: permission gating", () => {
  it("is read-only with bookings.read only: inputs disabled, no save button, no switches, a plain note", async () => {
    stubFetch(readHandlers());
    render(withAuth(["bookings.read"], <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    expect(screen.getByLabelText("Base fee per hour (naira)")).toBeDisabled();
    expect(service("doctor").getByLabelText("Doctor multiplier")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Review and/ })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(service("nurse").getByText("Switched on")).toBeInTheDocument();
    expect(screen.getByText(/needs the pricing.write permission/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Version history" })).toBeInTheDocument();
  });

  it("the page itself shows 'no access' and makes no request without bookings.read", () => {
    const calls = stubFetch({});
    render(withAuth(["payments.read", "pricing.write"], <Page />));
    expect(screen.getByRole("alert")).toHaveTextContent("You don't have access to this page");
    expect(calls).toHaveLength(0);
  });

  it("the page opens for bookings.read", async () => {
    stubFetch(readHandlers());
    render(withAuth(["bookings.read"], <Page />));
    expect(await screen.findByRole("heading", { level: 1, name: "Prices" })).toBeInTheDocument();
  });
});

describe("PricesView: validation", () => {
  it("shows the backend's rules next to the field and blocks the save until every field is valid", async () => {
    const calls = stubFetch(readHandlers());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    const save = screen.getByRole("button", { name: "Review and save new version" });
    expect(save).toBeDisabled(); // nothing changed yet
    expect(screen.getByText("No changes to save.")).toBeInTheDocument();

    const baseFee = screen.getByLabelText("Base fee per hour (naira)");
    for (const [typed, message] of [
      ["0", /at least 0.01/],
      ["12.345", /2 decimal places/],
      ["1000001", /at most 1,000,000/],
      ["abc", /Enter a number/],
      ["", /Enter the base fee/],
    ] as const) {
      await user.clear(baseFee);
      if (typed) await user.type(baseFee, typed);
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(baseFee).toHaveAttribute("aria-invalid", "true");
      expect(save).toBeDisabled();
    }
    await user.clear(baseFee);
    await user.type(baseFee, "7000");
    expect(save).toBeEnabled();

    await user.clear(screen.getByLabelText("Discount (percent)"));
    await user.type(screen.getByLabelText("Discount (percent)"), "101");
    expect(screen.getByText("Must be at most 100.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    await user.clear(screen.getByLabelText("Discount (percent)"));
    await user.type(screen.getByLabelText("Discount (percent)"), "5");

    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "11");
    expect(service("caregiver").getByText("Must be at most 10.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    await user.clear(service("caregiver").getByLabelText("Caregiver multiplier"));
    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "0");
    expect(service("caregiver").getByText("Must be above 0.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Surge multiplier"));
    await user.type(screen.getByLabelText("Surge multiplier"), "6");
    expect(screen.getByText("Must be from 1 to 5.")).toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith("PUT") || c.key.startsWith("POST"))).toBe(false);
  });

  it("disables the surge multiplier while surge is off and does not validate it", async () => {
    stubFetch(readHandlers());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.click(screen.getByRole("checkbox", { name: "Surge pricing on" }));
    expect(screen.getByLabelText("Surge multiplier")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Review and save new version" })).toBeEnabled();
  });
});

describe("PricesView: confirm dialog and save", () => {
  it("shows old and new numbers, requires a reason, then PUTs a new version on the latest id", async () => {
    let latest = V2;
    const calls = stubFetch({
      ...readHandlers(),
      [`GET ${LATEST}`]: () => jsonResponse(latest),
      [`PUT ${PUT}`]: () => {
        latest = { ...V2, base_fee: 7000, id: "99999999-0000-4000-8000-000000000000", multipliers: { nurse: 1, doctor: 3, caregiver: 0.6 } };
        return jsonResponse(latest);
      },
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.clear(screen.getByLabelText("Base fee per hour (naira)"));
    await user.type(screen.getByLabelText("Base fee per hour (naira)"), "7000");
    await user.clear(service("doctor").getByLabelText("Doctor multiplier"));
    await user.type(service("doctor").getByLabelText("Doctor multiplier"), "3");
    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "0.6");
    await user.click(screen.getByRole("button", { name: "Review and save new version" }));

    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Publish a new price version?")).toBeInTheDocument();
    const table = within(dialog.getByRole("table", { name: "Old and new prices" }));
    const rowFor = (label: string) => within(table.getByRole("row", { name: new RegExp(label) }));
    expect(rowFor("Base fee per hour").getByText("₦6,500")).toBeInTheDocument();
    expect(rowFor("Base fee per hour").getByText("₦7,000")).toBeInTheDocument();
    expect(rowFor("Doctor multiplier").getByText("2x (₦13,000 / hour)")).toBeInTheDocument();
    expect(rowFor("Doctor multiplier").getByText("3x (₦21,000 / hour)")).toBeInTheDocument();
    expect(rowFor("Caregiver multiplier").getByText("No price (No price)")).toBeInTheDocument();
    expect(rowFor("Caregiver multiplier").getByText("0.6x (₦4,200 / hour)")).toBeInTheDocument();
    expect(rowFor("Platform fee").getByText("No change")).toBeInTheDocument();

    expect(dialog.getByRole("button", { name: "Publish prices" })).toBeDisabled(); // a reason is required
    await user.type(dialog.getByLabelText("Why are the prices changing?"), "   ");
    expect(dialog.getByRole("button", { name: "Publish prices" })).toBeDisabled(); // blank is not a reason
    await user.type(dialog.getByLabelText("Why are the prices changing?"), "Placeholder: owner's launch prices");
    await user.click(dialog.getByRole("button", { name: "Publish prices" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const put = calls.find((c) => c.key === `PUT ${PUT}`);
    expect(put?.body).toEqual({
      base_fee: 7000,
      platform_fee_percent: 10,
      multipliers: { nurse: 1, doctor: 3, caregiver: 0.6 },
      surge_pricing: true,
      surge_multiplier: 1.5,
      discount: 0,
      reason: "Placeholder: owner's launch prices",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("The new prices are live");
    expect(await screen.findByLabelText("Base fee per hour (naira)")).toHaveValue("7000");
  });

  it("Cancel sends nothing", async () => {
    const calls = stubFetch(readHandlers());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "0.6");
    await user.click(screen.getByRole("button", { name: "Review and save new version" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith("PUT") || c.key.startsWith("POST"))).toBe(false);
  });

  it("publishes the first version with POST when none exists", async () => {
    const calls = stubFetch({
      ...readHandlers(null),
      [`POST ${LIST}`]: () => jsonResponse(V1),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByText(/No prices have been published yet/);
    await user.type(screen.getByLabelText("Base fee per hour (naira)"), "5000");
    await user.type(screen.getByLabelText("Platform fee (percent)"), "10");
    await user.type(service("doctor").getByLabelText("Doctor multiplier"), "2");
    await user.click(screen.getByRole("button", { name: "Review and publish first version" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Publish the first price version?")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Why are the prices changing?"), "Opening price list");
    await user.click(dialog.getByRole("button", { name: "Publish prices" }));
    await waitFor(() => expect(calls.some((c) => c.key === `POST ${LIST}`)).toBe(true));
    expect(calls.find((c) => c.key === `POST ${LIST}`)?.body).toEqual({
      base_fee: 5000,
      platform_fee_percent: 10,
      multipliers: { doctor: 2 },
      surge_pricing: false,
      surge_multiplier: 1,
      discount: 0,
      reason: "Opening price list",
    });
  });
});

describe("PricesView: the backend's errors", () => {
  async function openDialogWith(handlers: Parameters<typeof stubFetch>[0]) {
    const calls = stubFetch({ ...readHandlers(), ...handlers });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.type(service("caregiver").getByLabelText("Caregiver multiplier"), "0.6");
    await user.click(screen.getByRole("button", { name: "Review and save new version" }));
    return { user, calls };
  }

  it("422 field errors stay in the dialog as 'Field: message' and nothing is lost", async () => {
    const { user } = await openDialogWith({
      [`PUT ${PUT}`]: () =>
        jsonResponse(
          { detail: [{ type: "less_than_equal", loc: ["body", "platform_fee_percent"], msg: "Input should be less than or equal to 100", input: 150 }] },
          { status: 422 },
        ),
    });
    const dialog = await fillReasonAndConfirm(user);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Platform fee: Input should be less than or equal to 100");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("403 tells the admin which permission is missing", async () => {
    const { user } = await openDialogWith({
      [`PUT ${PUT}`]: () => jsonResponse({ detail: "Access denied. Missing permission: pricing.write" }, { status: 403 }),
    });
    const dialog = await fillReasonAndConfirm(user);
    expect(await dialog.findByRole("alert")).toHaveTextContent("You need the pricing.write permission to change prices");
  });

  it("409 superseded explains it and reloads the newer version underneath", async () => {
    let latestCalls = 0;
    const newer = { ...V2, id: "11111111-2222-4333-8444-555555555555", base_fee: 9000 };
    const { user } = await openDialogWith({
      [`GET ${LATEST}`]: () => jsonResponse(latestCalls++ === 0 ? V2 : newer),
      [`PUT ${PUT}`]: () => jsonResponse(SUPERSEDED_DETAIL, { status: 409 }),
    });
    const dialog = await fillReasonAndConfirm(user);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Someone else published a newer price list");
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByLabelText("Base fee per hour (naira)")).toHaveValue("9000");
  });
});

describe("PricesView: enabling a service", () => {
  it("refuses an unpriced service with the server's own message and leaves it off", async () => {
    const calls = stubFetch({
      ...readHandlers(),
      [`PUT ${CAT}/caregiver`]: () => jsonResponse(NO_PRICE_DETAIL, { status: 422 }),
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.click(service("caregiver").getByRole("switch", { name: "Caregiver switched on" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Switch on Caregiver visit?")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Why are you changing it?"), "Placeholder: launch caregivers");
    await user.click(dialog.getByRole("button", { name: "Switch on" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "This service has no price yet. Set its multiplier in Pricing first, then enable it.",
    );
    expect(service("caregiver").getByRole("switch", { hidden: true })).not.toBeChecked(); // behind the open dialog
    expect(calls.find((c) => c.key === `PUT ${CAT}/caregiver`)?.body).toEqual({
      enabled: true,
      display_name: "Caregiver visit",
      mode: "home",
      min_minutes: 60,
      step_minutes: 30,
      max_minutes: 1440,
      sort_order: 40,
      reason: "Placeholder: launch caregivers",
    });
  });

  it("switches a priced service on, sending its whole catalogue row, and shows it bookable after", async () => {
    let doctor = CATALOG.find((r) => r.service_type === "doctor")!;
    const calls = stubFetch({
      ...readHandlers(),
      [`GET ${CAT}`]: () => jsonResponse(CATALOG.map((r) => (r.service_type === "doctor" ? doctor : r))),
      [`PUT ${CAT}/doctor`]: () => {
        doctor = { ...doctor, enabled: true, bookable: true };
        return jsonResponse(doctor);
      },
    });
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.click(service("doctor").getByRole("switch"));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Why are you changing it?"), "Placeholder: launch doctors");
    await user.click(dialog.getByRole("button", { name: "Switch on" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls.find((c) => c.key === `PUT ${CAT}/doctor`)?.body).toMatchObject({ enabled: true, display_name: "Doctor visit", sort_order: 20 });
    await waitFor(() => expect(service("doctor").getByText("Bookable")).toBeInTheDocument());
    expect(service("doctor").getByRole("switch")).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Doctor visit is now switched on");
  });

  it("switching off asks for a reason too", async () => {
    stubFetch(readHandlers());
    const user = userEvent.setup();
    render(withAuth(WRITER, <PricesView />));
    await screen.findByRole("heading", { level: 1, name: "Prices" });
    await user.click(service("nurse").getByRole("switch"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Switch off Nurse visit?")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Switch off" })).toBeDisabled();
  });
});
