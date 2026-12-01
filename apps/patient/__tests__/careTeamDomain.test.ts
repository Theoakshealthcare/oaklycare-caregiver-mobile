import { careTeamPending, careTeamView } from "../src/domain/careTeam";
import { order } from "../test-utils/packages";

const paid = (name: string, edit?: (body: any) => void) => order(name, edit);
const slot = (over: Record<string, unknown>) => ({ month_index: 1, provider_kind: "carer", ordinal: 1, status: "open", caregiver_name: null, booking_id: "b", ...over });

describe("careTeamView (captured orders from the backend's own live run)", () => {
  it("an unpaid order has no people on it and says when the team is chosen", () => {
    const view = careTeamView(order("ps-001-create-order-unpaid"));
    expect(view).toEqual({ month: null, summary: null, rows: [], note: "Your care team will be chosen once the package is paid." });
  });

  it("paid, nobody has accepted: one waiting row per position, never a name", () => {
    const view = careTeamView(paid("ps-003-get-order-paid"))!;
    expect(view.summary).toEqual({ chip: "Finding your team", tone: "neutral", sentence: "We are finding the carers and nurses for your package." });
    expect(view.rows.map((r) => [r.role, r.title, r.tone, r.initial])).toEqual([
      ["Carer 1", "Finding your carer...", "waiting", null],
      ["Carer 2", "Finding your carer...", "waiting", null],
    ]);
    expect(view.month).toBeNull(); // a one-month term needs no "Month 1 of 1"
  });

  it("partly staffed: the caregiver by FIRST NAME, the other still being found", () => {
    const view = careTeamView(paid("ps-009-get-order-partly-staffed"))!;
    expect(view.summary).toEqual({ chip: "Partly staffed", tone: "warning", sentence: "1 of 2 in place. We are still finding the rest." });
    expect(view.rows[0]).toMatchObject({ role: "Carer 1", title: "Placeholder", tone: "placed", initial: "P", label: "Carer 1: Placeholder" });
    expect(view.rows[1]).toMatchObject({ title: "Finding your carer...", tone: "waiting" });
    expect(JSON.stringify(view)).not.toContain("Carer One"); // the surname part never reaches the screen
  });

  it("fully staffed", () => {
    const view = careTeamView(paid("ps-012-get-order-fully-staffed"))!;
    expect(view.summary).toEqual({ chip: "Fully staffed", tone: "success", sentence: "Everyone on your care team is in place." });
    expect(view.rows.every((r) => r.tone === "placed")).toBe(true);
  });

  it("unfilled is arranged by a person, never shown as a failure, refund or cancel", () => {
    const view = careTeamView(paid("ps-016-get-order-unfilled"))!;
    expect(view.rows[0]).toMatchObject({ title: "Arranging your carer", tone: "waiting" });
    expect(view.rows[0].detail).toBe("Nobody nearby has taken this yet. A member of our team is sorting it out for you. You do not need to do anything.");
    expect(JSON.stringify(view)).not.toMatch(/fail|refund|cancel|sorry|error/i);
  });
});

describe("careTeamView (states the backend could not be made to show live: shaped like the captured entries)", () => {
  const base = { status: "active", payment_status: "paid", staffing: "partial", term_months: 6 };

  it("replacing: the position is empty while a replacement is found", () => {
    const view = careTeamView({ ...base, care_team: [slot({ status: "filled", caregiver_name: "Ada Obi" }), slot({ ordinal: 2, status: "replacing" })] } as any)!;
    expect(view.rows[1]).toMatchObject({ role: "Carer 2", title: "Replacing your carer...", detail: "We are finding someone to take over.", tone: "waiting" });
    expect(view.month).toBe("Month 1 of 6");
  });

  it("a nurse and a carer are named by role, a single position has no number, void is hidden", () => {
    const view = careTeamView({
      ...base,
      staffing: "unstaffed",
      care_team: [slot({}), slot({ provider_kind: "nurse", ordinal: 1 }), slot({ provider_kind: "nurse", ordinal: 2, status: "void" })],
    } as any)!;
    expect(view.rows.map((r) => [r.role, r.title])).toEqual([
      ["Carer", "Finding your carer..."],
      ["Nurse", "Finding your nurse..."],
    ]);
  });

  it("done: a name and a plain line; only the current month is listed", () => {
    const view = careTeamView({
      ...base,
      staffing: "full",
      care_team: [slot({ status: "done", caregiver_name: "Dr. Ada Obi" }), slot({ month_index: 2, status: "filled", caregiver_name: "Bola Ade" })],
    } as any)!;
    expect(view.month).toBe("Month 2 of 6");
    expect(view.rows).toHaveLength(1);
    expect(view.rows[0]).toMatchObject({ title: "Bola" });
    const finished = careTeamView({ ...base, care_team: [slot({ status: "done", caregiver_name: "Dr. Ada Obi" })] } as any)!;
    expect(finished.rows[0]).toMatchObject({ title: "Ada", detail: "This month's visits are finished." }); // the title "Dr." is dropped like everywhere else
  });

  it("paid with an empty team is being set up, not an error", () => {
    expect(careTeamView({ ...base, staffing: "unstaffed", care_team: [] } as any)).toMatchObject({ rows: [], note: "We are setting up your care team. This usually takes a moment." });
  });

  it("an expired or cancelled order with no team draws nothing", () => {
    expect(careTeamView({ status: "expired", payment_status: "pending", staffing: null, care_team: [], term_months: 1 })).toBeNull();
    expect(careTeamView({ status: "cancelled", payment_status: "pending", staffing: null, care_team: [], term_months: 1 })).toBeNull();
  });

  it("never mentions a specialist or a visit", () => {
    const view = careTeamView({ ...base, care_team: [slot({ status: "filled", caregiver_name: "Ada Obi" })] } as any)!;
    expect(JSON.stringify(view)).not.toMatch(/specialist|physio|doctor|nutrition|visit date/i);
  });
});

describe("careTeamPending (drives the 45 s re-read)", () => {
  it("waits for a paid order with an empty or unfinished team, not for a complete one or an unpaid one", () => {
    const o = (status: string, pay: string, team: unknown[]) => ({ status, payment_status: pay, care_team: team }) as any;
    expect(careTeamPending(o("active", "paid", []))).toBe(true);
    expect(careTeamPending(o("active", "paid", [slot({ status: "filled" }), slot({ status: "open" })]))).toBe(true);
    expect(careTeamPending(o("active", "paid", [slot({ status: "replacing" })]))).toBe(true);
    expect(careTeamPending(o("active", "paid", [slot({ status: "filled" }), slot({ status: "void" })]))).toBe(false);
    expect(careTeamPending(o("pending_payment", "pending", []))).toBe(false);
    expect(careTeamPending(undefined)).toBe(false);
  });
});
