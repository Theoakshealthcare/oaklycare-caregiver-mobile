import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { queryClient } from "../src/api/queryClient";
import { monthName } from "../src/domain/slots";
import { capture } from "../test-utils/captures";
import { disableCacheGcForTests, type RecordedCall } from "../test-utils/fakeApi";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
}));

/**
 * Moving ONE visit of a recurring booking, end to end through the real app, answering with the bodies captured from the backend
 * (`series-reschedule/*`, backend capture run). Only the picker bounds are moved to the real clock (the captures hold fixed dates).
 */
const cap = (name: string) => capture(`series-reschedule/${name}`);
const DETAIL_BODY = cap("018-p-booking-view").body;
const ID: string = DETAIL_BODY.id;
const DAYS_BODY = cap("001-p-visit-days").body;
const DAY_ID: string = DAYS_BODY.visit_days[1].id;
const DETAIL = `/api/v1/booking/booking/${ID}`;
const DAYS = `/api/v1/booking/${ID}/visit-days`;
const TERMS = `/api/v1/booking/${ID}/visit-days/${DAY_ID}/reschedule-terms`;
const RESCHEDULE = `/api/v1/booking/${ID}/visit-days/${DAY_ID}/reschedule`;
const LIST = "GET /api/v1/booking/patient/bookings";

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const naive = (d: Date) => d.toISOString().replace("Z", "");
const withWindow = (body: any) => ({ ...body, earliest_new_time: naive(new Date(Date.now() + 13 * 3_600_000)), latest_new_time: naive(new Date(Date.now() + 28 * 86_400_000)) });
const postBody = (calls: RecordedCall[]) => calls.filter((c) => c.method === "POST" && c.path === RESCHEDULE).map((c) => c.body as any);
const detail = (over: object = {}) => ({ ...DETAIL_BODY, ...over });

const chooseNewTime = async (daysAhead = 3) => {
  const target = new Date();
  target.setDate(target.getDate() + daysAhead);
  await press("Choose a new date and time");
  if (target.getMonth() !== new Date().getMonth()) await press("Next month");
  await press(`${monthName(target.getMonth())} ${target.getDate()}`);
  await press("10:00 AM");
  await press("Done");
  return target;
};

interface Setup {
  detailBody?: any;
  days?: any;
  base?: () => any;
  target?: () => any;
  post?: (call: RecordedCall) => any;
}

const open = async ({ detailBody = detail(), days = DAYS_BODY, base, target, post }: Setup = {}) => {
  const rendered = await renderSignedIn({
    [LIST]: () => ({ status: 200, body: [{ ...capture("023-p-bookings-list-accepted").body[0], id: ID }] }),
    [`GET ${DETAIL}`]: () => ({ status: 200, body: detailBody }),
    [`GET ${DAYS}`]: () => ({ status: 200, body: days }),
    [`GET ${TERMS}`]: (call) =>
      call.search.includes("new_scheduled_date")
        ? (target ?? (() => ({ status: 200, body: withWindow(cap("003-p-terms-with-target").body) })))()
        : (base ?? (() => ({ status: 200, body: withWindow(cap("002-p-terms").body) })))(),
    ...(post ? { [`POST ${RESCHEDULE}`]: post } : {}),
  });
  await fireEvent.press(await screen.findByRole("tab", { name: "Booking" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Booking Details" }));
  return rendered;
};
const openDays = async (setup: Setup = {}) => {
  const rendered = await open(setup);
  await fireEvent.press(await screen.findByRole("button", { name: "View visit days" }));
  await screen.findByText("Only the visit you choose moves. Your other visits stay as they are.");
  await screen.findByText("Visit 1"); // the sheet opens on "Loading…": wait for the days (a slow runner needs this)
  return rendered;
};
const openScreen = async (setup: Setup = {}, title: string | null = "Reschedule this visit") => {
  const rendered = await openDays(setup);
  const buttons = await screen.findAllByRole("button", { name: "Reschedule this visit" });
  await fireEvent.press(buttons[1]); // visit 2: the one the captured terms are about
  if (title) await screen.findByText(title);
  return rendered;
};

describe("moving one visit of a recurring booking", () => {
  beforeAll(() => {
    disableCacheGcForTests(queryClient);
    queryClient.setDefaultOptions({ ...queryClient.getDefaultOptions(), queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  });
  afterAll(() => queryClient.clear());

  describe("the booking detail", () => {
    it("shows where the series is and a View visit days button, and no whole-booking Reschedule or 'Need a different time?'", async () => {
      const { view } = await open();
      expect(await screen.findByText("Recurring booking")).toBeTruthy();
      expect(screen.getByText("Visit 1 of 5. 0 completed.")).toBeTruthy();
      expect(screen.getByText("You can move one visit at a time. To change or cancel the whole booking, please contact support.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "View visit days" })).toBeTruthy();
      // The server refuses to cancel a series (409): the app sends the person to support instead of offering a dead-end button.
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
      expect(screen.queryByText("Need a different time?")).toBeNull();
      view.unmount();
    });

    it("a care-package visit shows no amount of its own (its money is on the package order)", async () => {
      const { view } = await open({ detailBody: detail({ total_amount: 0, package: { kind: "carer", month_index: 1, months_total: 1 } }) });
      expect(await screen.findByText("Included in your package")).toBeTruthy();
      expect(screen.queryByText("₦0")).toBeNull();
      view.unmount();
    });

    it("an ordinary booking shows none of it", async () => {
      const { recurrence, visit_day, ...ordinary } = detail();
      void recurrence; void visit_day;
      const { view } = await open({ detailBody: ordinary });
      await screen.findByRole("button", { name: "Cancel booking" });
      expect(screen.queryByText("Recurring booking")).toBeNull();
      expect(screen.queryByRole("button", { name: "View visit days" })).toBeNull();
      view.unmount();
    });
  });

  describe("a paid booking nobody was found for (SP-09)", () => {
    it("says the money is safe and offers Contact support and Cancel for a full refund, instead of the plain Cancel booking", async () => {
      const { recurrence, visit_day, ...ordinary } = detail();
      void recurrence; void visit_day;
      const { view } = await open({
        detailBody: { ...ordinary, status: "pending", payment_status: "paid", dispatch_state: "unmatched", caregiver_id: null, caregiver: null, visit_code: null },
      });
      expect(await screen.findByText("We couldn't find a caregiver for this time. Your money is safe.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      await press("Cancel for a full refund");
      expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
      view.unmount();
    });

    it("Contact support opens Contact Us over the booking, so Back returns to the booking, not Home (SP2-08)", async () => {
      const { recurrence, visit_day, ...ordinary } = detail();
      void recurrence; void visit_day;
      const { view } = await open({
        detailBody: { ...ordinary, status: "pending", payment_status: "paid", dispatch_state: "unmatched", caregiver_id: null, caregiver: null, visit_code: null },
      });
      await screen.findByText("We couldn't find a caregiver for this time. Your money is safe.");
      await press("Contact support");
      expect(await screen.findByText("Contact Us")).toBeTruthy();
      await press("Go back");
      expect(await screen.findByText("We couldn't find a caregiver for this time. Your money is safe.")).toBeTruthy();
      expect(screen.queryByText("Contact Us")).toBeNull();
      view.unmount();
    });
  });

  describe("the visit days", () => {
    it("lists every visit with its date and time, 'Reschedule this visit' on the ones the server allows, and the reason on the others", async () => {
      const days = {
        ...DAYS_BODY,
        visit_days: DAYS_BODY.visit_days.map((d: any, i: number) =>
          i === 0 ? { ...d, can_reschedule: false, reason: "reschedule_window_closed", message: "A visit can only be rescheduled more than 12 hours before it starts. You can ask support to change it." }
          : i === 4 ? { ...d, status: "completed", can_reschedule: false, reason: "visit_day_not_reschedulable", message: "This visit is already completed, so it cannot be rescheduled." }
          : d),
      };
      const { view } = await openDays({ days });
      expect(screen.getByText("Visit 1")).toBeTruthy();
      expect(screen.getByText("Visit 5")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: "Reschedule this visit" }).length).toBe(3);
      expect(screen.getByText("A visit can only be rescheduled more than 12 hours before it starts. You can ask support to change it.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy(); // the 12 hour wall is a support case
      expect(screen.getByText("Completed")).toBeTruthy();
      expect(screen.queryByText("This visit is already completed, so it cannot be rescheduled.")).toBeNull(); // a finished visit needs no explanation
      view.unmount();
    });
  });

  describe("the reschedule screen", () => {
    it("a care-package visit says it is included in the package and names no amount (SP2-03)", async () => {
      const { view } = await openScreen({ detailBody: detail({ total_amount: 0, package: { kind: "carer", month_index: 1, months_total: 1 } }) });
      await chooseNewTime();
      expect(await screen.findByText("Included in your package")).toBeTruthy();
      expect(screen.getByText("Moving it costs nothing extra.")).toBeTruthy();
      expect(screen.queryByText("You paid for this booking")).toBeNull();
      expect(screen.queryByText("Your price stays the same")).toBeNull();
      expect(screen.queryByText("₦100,000")).toBeNull();
      view.unmount();
    });

    it("says only this visit moves, shows the price staying the same, and sends a UTC Z time, a request_id and the price it showed", async () => {
      const { view, calls } = await openScreen({ post: () => cap("006-p-reschedule") });
      expect(screen.getByText("Only this visit moves. Your other visits stay as they are. It costs nothing.")).toBeTruthy();
      expect(screen.getByText("2 free reschedules left")).toBeTruthy();
      expect(screen.getByText(/on a day when this booking has no other visit/)).toBeTruthy();
      expect(screen.getByText(/Your caregiver stays on this booking and is told\. We check when you confirm/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(true);

      const target = await chooseNewTime();
      expect(await screen.findByText("Your price stays the same")).toBeTruthy();
      expect(screen.getByText("Moving a visit never changes what you paid.")).toBeTruthy();
      expect(screen.getByText("₦100,000")).toBeTruthy();
      expect(postBody(calls).length).toBe(0); // nothing moves before the confirm
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      expect(screen.getByText("Only this visit moved")).toBeTruthy();
      expect(screen.getByText(/Your caregiver stays on this booking and has been told/)).toBeTruthy();
      expect(screen.getByText("1 free reschedule left")).toBeTruthy();
      const [body] = postBody(calls);
      expect(body.new_scheduled_date).toMatch(/Z$/);
      expect(new Date(body.new_scheduled_date).getTime()).toBe(new Date(target.getFullYear(), target.getMonth(), target.getDate(), 10, 0).getTime());
      expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(body.accepted_total_kobo).toBe(10_000_000);
      await press("Back to visit days");
      expect(await screen.findByText("Visit days")).toBeTruthy();
      view.unmount();
    });

    it("a replayed request (already_rescheduled) is a success, not an error", async () => {
      const { view } = await openScreen({ post: () => cap("008-p-reschedule-replay") });
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      expect(screen.queryByText("Could not reschedule")).toBeNull();
      view.unmount();
    });

    it("a time the preview refuses (another visit that day) shows the server's message beside the picker and keeps confirm off", async () => {
      const { view } = await openScreen({ target: () => ({ status: 200, body: withWindow(cap("004-p-terms-target-another-visit-that-day").body) }) });
      await chooseNewTime();
      expect(await screen.findByText("This booking already has a visit on that day. Please choose a day without a visit.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(true);
      view.unmount();
    });

    it("the caregiver's own visits are only checked at confirm: the refusal shows beside the picker, nothing moved, and the next try is a NEW attempt", async () => {
      const { view, calls } = await openScreen({ post: () => cap("013-p-reschedule-caregiver-unavailable") });
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Your caregiver cannot make that time. Please choose another time, or contact support.")).toBeTruthy();
      expect(screen.queryByText("Visit rescheduled")).toBeNull();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      await waitFor(() => expect(postBody(calls).length).toBe(2));
      const [first, second] = postBody(calls);
      expect(second.request_id).not.toBe(first.request_id); // a definite refusal is not retried under the same id
      view.unmount();
    });

    it("the limit reached at confirm offers Contact support", async () => {
      const { view } = await openScreen({ post: () => cap("012-p-reschedule-limit-reached") });
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("This visit has used its 2 free reschedules. Please contact support to move it again.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      view.unmount();
    });

    it("a visit that can no longer move says why and offers the days list, plus support for the 12 hour wall", async () => {
      const { view } = await openScreen({ base: () => ({ status: 200, body: withWindow(cap("014-p-terms-window-closed").body) }) }, null);
      expect(await screen.findByText("This visit can't be rescheduled in the app")).toBeTruthy();
      expect(screen.getByText("A visit can only be rescheduled more than 12 hours before it starts. You can ask support to change it.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Back to visit days" })).toBeTruthy();
      view.unmount();
    });
  });
});
