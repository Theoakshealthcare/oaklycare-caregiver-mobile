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
 * The reschedule screen end to end through the real app, answering with captured bodies (`booking-reschedule/*`, backend capture
 * run). Only the picker bounds and the booking's own fields are edited: the captures hold fixed dates, the picker needs a window
 * around the real "now", and capture 023 carries only the three reschedule fields (so the full detail is capture 022 plus them).
 */
const cap = (name: string) => capture(`booking-reschedule/${name}`);
const ID = "28724045-ec58-4e31-9f5c-f7beb07f7cd2";
const DETAIL = `/api/v1/booking/booking/${ID}`;
const TERMS = `/api/v1/booking/${ID}/reschedule-terms`;
const RESCHEDULE = `/api/v1/booking/${ID}/reschedule`;
const LIST = "GET /api/v1/booking/patient/bookings";

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const countOf = (calls: RecordedCall[], route: string) => calls.filter((c) => `${c.method} ${c.path}` === route).length;
const naive = (d: Date) => d.toISOString().replace("Z", "");

/** Capture terms with the picker window moved to the real clock (the server sends naive UTC). */
const withWindow = (body: any) => ({ ...body, earliest_new_time: naive(new Date(Date.now() + 13 * 3_600_000)), latest_new_time: naive(new Date(Date.now() + 28 * 86_400_000)) });
const detail = (over: object = {}) => ({ ...capture("022-p-b2-detail-accepted").body, reschedule_count: 0, can_reschedule: true, reschedules_left: 2, ...over });
const listFor = (body: any) => () => ({ status: 200, body: [{ ...capture("023-p-bookings-list-accepted").body[0], id: body.id }] });

/** Day 3 from now, 10:00 AM, through the calendar sheet. */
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
  /** Terms with no target time (the screen's first read). */
  base?: () => any;
  /** Terms for a chosen time. */
  target?: (call: RecordedCall) => any;
  post?: (call: RecordedCall) => any;
}

const open = async ({ detailBody = detail(), base = () => ({ status: 200, body: withWindow(cap("001-p-terms").body) }), target, post }: Setup = {}) => {
  const rendered = await renderSignedIn({
    [LIST]: listFor(detailBody),
    [`GET ${DETAIL}`]: () => ({ status: 200, body: detailBody }),
    [`GET ${TERMS}`]: (call) => (call.search.includes("new_scheduled_date") ? (target ?? (() => ({ status: 200, body: withWindow(cap("002-p-terms-with-target").body) })))(call) : base()),
    ...(post ? { [`POST ${RESCHEDULE}`]: post } : {}),
  });
  await fireEvent.press(await screen.findByRole("tab", { name: "Booking" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Booking Details" }));
  return rendered;
};
const openDialog = async (setup: Setup = {}) => {
  const rendered = await open(setup);
  await fireEvent.press(await screen.findByRole("button", { name: "Reschedule" }));
  return rendered;
};
const openScreen = async (setup: Setup = {}) => {
  const rendered = await openDialog(setup);
  await screen.findByText("Reschedule your visit");
  return rendered;
};
const postBody = (calls: RecordedCall[]) => calls.filter((c) => c.method === "POST" && c.path === RESCHEDULE).map((c) => c.body as any);

describe("patient reschedule screens", () => {
  beforeAll(() => {
    disableCacheGcForTests(queryClient);
    queryClient.setDefaultOptions({ ...queryClient.getDefaultOptions(), queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  });
  afterAll(() => queryClient.clear());

  describe("the booking detail", () => {
    it("offers Reschedule with the free reschedules left when the server says it is allowed", async () => {
      const { view } = await open();
      expect(await screen.findByRole("button", { name: "Reschedule" })).toBeTruthy();
      expect(screen.getByText("2 free reschedules left")).toBeTruthy();
      view.unmount();
    });

    it("says who to ask (support) instead of offering it when it is too close to the visit", async () => {
      const { view } = await open({ detailBody: detail({ can_reschedule: false }) });
      expect(await screen.findByText("Need a different time?")).toBeTruthy();
      expect(screen.getByText("It is too close to the visit to move it in the app. Please contact support and we will help.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      view.unmount();
    });

    it("says the free reschedules are used when none are left", async () => {
      const { view } = await open({ detailBody: detail({ can_reschedule: false, reschedule_count: 2, reschedules_left: 0 }) });
      expect(await screen.findByText("You have used all of your free reschedules for this visit. To move it again, please contact support.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
      view.unmount();
    });

    it("shows neither the button nor the note when the API sent no reschedule fields, or the visit is over", async () => {
      const { reschedule_count, can_reschedule, reschedules_left, ...bare } = detail();
      void reschedule_count; void can_reschedule; void reschedules_left;
      const none = await open({ detailBody: bare });
      await screen.findByRole("button", { name: "Cancel booking" });
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
      expect(screen.queryByText("Need a different time?")).toBeNull();
      none.view.unmount();

      const over = await open({ detailBody: detail({ status: "in_progress", can_reschedule: false }) });
      expect(await screen.findAllByText("Visit in progress")).toBeTruthy();
      expect(screen.queryByText("Need a different time?")).toBeNull();
      over.view.unmount();
    });
  });

  describe("choosing a time and the price", () => {
    it("same price: confirm stays off until a time is picked, then shows 'Your price stays the same' and sends a UTC Z time, a request_id and the price it showed", async () => {
      const { view, calls } = await openScreen({ post: () => cap("004-p-reschedule-unassigned") });
      expect(screen.getByText("Moving a paid visit to another time costs nothing.")).toBeTruthy();
      expect(screen.getByText("2 free reschedules left")).toBeTruthy();
      expect(screen.getByText(/The new time must be more than 12 hours from now and no later than/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(true);
      expect(screen.queryByText("Your price stays the same")).toBeNull(); // no quote before a time is chosen

      const target = await chooseNewTime();
      expect(await screen.findByText("Your price stays the same")).toBeTruthy();
      expect(screen.getByText("Price at the new time")).toBeTruthy();
      expect(screen.getAllByText("₦44,000").length).toBe(2);
      expect(calls.some((c) => c.path === TERMS && c.search.includes("new_scheduled_date"))).toBe(true);
      expect(countOf(calls, `POST ${RESCHEDULE}`)).toBe(0); // nothing moves before the confirm
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));

      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      expect(screen.getByText("We are finding a caregiver for the new time")).toBeTruthy();
      expect(screen.getByText("1 free reschedule left")).toBeTruthy();
      const [body] = postBody(calls);
      expect(body.new_scheduled_date).toMatch(/Z$/);
      expect(new Date(body.new_scheduled_date).getTime()).toBe(new Date(target.getFullYear(), target.getMonth(), target.getDate(), 10, 0).getTime());
      expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(body.accepted_total_kobo).toBe(4400000);
      view.unmount();
    });

    it("lower price: shows the refund-after-the-visit sentence BEFORE confirming and sends the price shown", async () => {
      const { view, calls } = await openScreen({
        base: () => ({ status: 200, body: withWindow(cap("016-p-terms-lower-price").body) }),
        target: () => ({ status: 200, body: withWindow({ ...cap("016-p-terms-lower-price").body, new_time_ok: true }) }),
        post: () => cap("018-p-reschedule-lower-price-credit"),
      });
      await chooseNewTime();
      expect(await screen.findByText("Your price for the new time is lower")).toBeTruthy();
      expect(screen.getByText("You paid ₦50,000; the price now is ₦44,000. We will refund the ₦6,000 difference after your visit.")).toBeTruthy();
      expect(countOf(calls, `POST ${RESCHEDULE}`)).toBe(0);
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      expect(screen.getByText("You paid ₦50,000; the price now is ₦44,000. We will refund the ₦6,000 difference after your visit.")).toBeTruthy();
      expect(postBody(calls)[0].accepted_total_kobo).toBe(4400000);
      view.unmount();
    });

    it("tells the family a caregiver will be released when one is assigned, and confirms the release afterwards", async () => {
      const { view } = await openScreen({
        base: () => ({ status: 200, body: withWindow({ ...cap("001-p-terms").body, caregiver_assigned: true }) }),
        target: () => ({ status: 200, body: withWindow({ ...cap("002-p-terms-with-target").body, caregiver_assigned: true }) }),
        post: () => cap("006-p-reschedule-caregiver-released"),
      });
      expect(screen.getByText(/Your caregiver will be released and told/)).toBeTruthy();
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Your previous caregiver has been released and told.")).toBeTruthy();
      view.unmount();
    });

    it("a replayed request (already_rescheduled) is a success, not an error", async () => {
      const { view } = await openScreen({ post: () => cap("005-p-reschedule-replay") });
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      expect(screen.queryByText("Could not reschedule")).toBeNull();
      view.unmount();
    });

    it("a time the server refuses (new_time_ok false) shows its message beside the picker and keeps confirm off", async () => {
      const { view } = await openScreen({ target: () => ({ status: 200, body: withWindow(cap("003-p-terms-target-too-far").body) }) });
      await chooseNewTime();
      expect(await screen.findByText("The new time can be at most 28 days from now. Please contact support to book further ahead.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(true);
      expect(screen.queryByText("Your price stays the same")).toBeNull();
      view.unmount();
    });

    it("only offers days inside the window: the day after the last allowed day is disabled", async () => {
      const { view } = await openScreen();
      await press("Choose a new date and time");
      const latest = new Date(Date.now() + 28 * 86_400_000);
      const beyond = new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() + 1);
      const now = new Date();
      // Walk to the month of the LAST ALLOWED day. The calendar never pages past it, so when
      // the last allowed day is a month's final day (e.g. today 3 Dec + 28 days = 31 Dec), the
      // day after sits in a month the picker cannot reach: that is the rule, not a failure.
      let steps = (latest.getFullYear() - now.getFullYear()) * 12 + latest.getMonth() - now.getMonth();
      while (steps-- > 0) await press("Next month");
      expect(screen.getByRole("button", { name: `${monthName(latest.getMonth())} ${latest.getDate()}` }).props.accessibilityState.disabled).toBe(false);
      expect(screen.getByRole("button", { name: "Next month" }).props.accessibilityState.disabled).toBe(true); // the last month has no month after it
      if (beyond.getMonth() === latest.getMonth()) {
        expect(screen.getByRole("button", { name: `${monthName(beyond.getMonth())} ${beyond.getDate()}` }).props.accessibilityState.disabled).toBe(true);
      } else {
        expect(screen.queryByRole("button", { name: `${monthName(beyond.getMonth())} ${beyond.getDate()}` })).toBeNull();
      }
      view.unmount();
    });
  });

  describe("when it cannot be done", () => {
    it.each([
      ["the visit is inside the window (011)", () => withWindow(cap("011-p-terms-window-closed").body), true],
      ["the price is now higher (019)", () => withWindow(cap("019-p-terms-higher-price").body), true],
    ])("%s: shows the server's sentence and Contact support, and no picker", async (_name, body, support) => {
      const terms = body();
      const { view } = await openDialog({ base: () => ({ status: 200, body: terms }) });
      expect(await screen.findByText("This visit can't be rescheduled in the app")).toBeTruthy();
      expect(screen.getByText(terms.message)).toBeTruthy();
      expect(!!screen.queryByRole("button", { name: "Contact support" })).toBe(support);
      expect(screen.queryByRole("button", { name: "Choose a new date and time" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Confirm move" })).toBeNull();
      view.unmount();
    });

    it("the free reschedules are used (limit reached): says so with Contact support", async () => {
      const message = cap("010-p-reschedule-limit-reached").body.detail.message;
      const { view } = await openDialog({ base: () => ({ status: 200, body: withWindow({ ...cap("001-p-terms").body, can_reschedule: false, reason: "reschedule_limit_reached", message, reschedules_left: 0, reschedules_used: 2 }) }) });
      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Contact support" })).toBeTruthy();
      view.unmount();
    });

    it("an unpaid booking says to pay first and offers no support button", async () => {
      const message = cap("021-p-reschedule-unpaid").body.detail.message;
      const { view } = await openDialog({ base: () => ({ status: 200, body: withWindow({ ...cap("001-p-terms").body, can_reschedule: false, reason: "booking_unpaid", message }) }) });
      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Contact support" })).toBeNull();
      view.unmount();
    });

    it("a failed read of the terms says so and can be retried", async () => {
      let first = true;
      const { view } = await open({ base: () => (first ? ((first = false), { status: 503, body: null }) : { status: 200, body: withWindow(cap("001-p-terms").body) }) });
      await fireEvent.press(await screen.findByRole("button", { name: "Reschedule" }));
      expect(await screen.findByText("Something went wrong on our side. Please try again in a moment.")).toBeTruthy();
      await press("Try again");
      expect(await screen.findByText("Reschedule your visit")).toBeTruthy();
      view.unmount();
    });
  });

  describe("a refused confirm", () => {
    const confirmWith = async (post: Setup["post"], setup: Setup = {}) => {
      const rendered = await openScreen({ ...setup, post });
      await chooseNewTime();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      return rendered;
    };

    it.each([
      ["010-p-reschedule-limit-reached", true],
      ["012-p-reschedule-window-closed", true],
      ["020-p-reschedule-price-increase-refused", true],
      ["021-p-reschedule-unpaid", false],
      ["022-p-reschedule-not-your-booking", false],
    ])("%s: a dialog with the server's sentence (Contact support: %s)", async (name, support) => {
      const { view } = await confirmWith(() => cap(name));
      expect(await screen.findByText("Could not reschedule")).toBeTruthy();
      expect(screen.getByText(cap(name).body.detail.message)).toBeTruthy();
      expect(!!screen.queryByRole("button", { name: "Contact support" })).toBe(support);
      view.unmount();
    });

    it.each([
      ["013-p-reschedule-too-far"],
      ["014-p-reschedule-same-time"],
      ["015-p-reschedule-too-soon"],
    ])("%s: the message sits beside the picker, no dialog, the picker stays open", async (name) => {
      const { view } = await confirmWith(() => cap(name));
      expect(await screen.findByText(cap(name).body.detail.message)).toBeTruthy();
      expect(screen.queryByText("Could not reschedule")).toBeNull();
      expect(screen.getByRole("button", { name: "Choose a new date and time" })).toBeTruthy();
      view.unmount();
    });

    it("price_changed (017): nothing is applied, the new price is shown with a notice, and the next confirm sends the NEW price", async () => {
      let attempts = 0;
      const { view, calls } = await confirmWith(
        () => (++attempts === 1 ? cap("017-p-reschedule-price-changed") : cap("018-p-reschedule-lower-price-credit")),
        {
          base: () => ({ status: 200, body: withWindow(cap("001-p-terms").body) }), // the person first saw 44,000 (same price)
          target: () => ({ status: 200, body: withWindow(attempts === 0 ? cap("002-p-terms-with-target").body : { ...cap("016-p-terms-lower-price").body, new_time_ok: true }) }),
        },
      );
      expect(await screen.findByText("The price has changed")).toBeTruthy();
      expect(screen.queryByText("Could not reschedule")).toBeNull();
      expect(await screen.findByText("Your price for the new time is lower")).toBeTruthy();
      expect(screen.queryByText("Visit rescheduled")).toBeNull();
      await waitFor(() => expect(screen.getByRole("button", { name: "Confirm move" }).props.accessibilityState.disabled).toBe(false));
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      const bodies = postBody(calls);
      expect(bodies).toHaveLength(2);
      expect(bodies[1].accepted_total_kobo).toBe(4400000);
      view.unmount();
    });

    it("a network failure keeps the same request_id for the retry; a definite refusal makes a new one", async () => {
      let n = 0;
      const { view, calls } = await confirmWith(() => {
        n++;
        if (n === 1) throw new TypeError("Network request failed");
        if (n === 2) return cap("014-p-reschedule-same-time");
        return cap("004-p-reschedule-unassigned");
      });
      expect(await screen.findByText("Could not reschedule")).toBeTruthy();
      expect(screen.getByText("Can't reach Oakly. Check your internet connection and try again.")).toBeTruthy();
      await press("OK");
      await press("Confirm move");
      expect(await screen.findByText(cap("014-p-reschedule-same-time").body.detail.message)).toBeTruthy();
      await press("Confirm move");
      expect(await screen.findByText("Visit rescheduled")).toBeTruthy();
      const ids = postBody(calls).map((b) => b.request_id);
      expect(ids).toHaveLength(3);
      expect(ids[1]).toBe(ids[0]); // after the network failure the same attempt is repeated
      expect(ids[2]).not.toBe(ids[1]); // after a definite refusal it is a new one
      view.unmount();
    });
  });
});
