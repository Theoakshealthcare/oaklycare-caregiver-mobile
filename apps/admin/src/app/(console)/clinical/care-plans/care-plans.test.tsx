import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";

import { CarePlanView } from "./care-plan-detail";
import { CarePlansList } from "./care-plans-list";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PLAN_ID = "9f000000-0000-4000-8000-0000000000a1";
const MED_ID = "9f000000-0000-4000-8000-0000000000b1";
const LIST = "GET /api/v1/admin/care-plans";
const DETAIL = `GET /api/v1/admin/care-plans/${PLAN_ID}`;
const RECORD = `GET /api/v1/admin/care-plans/${PLAN_ID}/medication-record`;
const NOTICE =
  "This is a record of what the prescriber ordered. Oakly does not check doses or interactions and does not remind anyone to give medicines. Follow the prescriber's instructions. For a question about a medicine, call the family doctor or the designated doctor.";

const medicine = (over: Record<string, unknown> = {}) => ({
  id: MED_ID,
  name: "Placeholder medicine A",
  strength: "500 mg",
  dose_amount: "1",
  dose_unit: "tablet",
  route: "oral",
  reason: "Placeholder reason",
  prescribed_by: "Placeholder prescriber",
  note: "Placeholder note",
  frequency: "twice_daily",
  times_of_day: ["08:00", "20:00"],
  start_date: "2026-11-25",
  end_date: null,
  status: "active",
  stopped_at: null,
  ...over,
});

const plan = (medications: unknown[]) => ({
  id: PLAN_ID,
  version: 3,
  status: "active",
  subject: { kind: "patient", id: "9f000000-0000-4000-8000-0000000000c1" },
  client: { full_name: "Placeholder Client", age: 71, gender: "female" },
  diagnosis: "Placeholder diagnosis",
  risk_level: "low",
  start_date: "2026-11-25",
  duration_days: 30,
  review_every_days: null,
  review_due_on: null,
  template: null,
  author: { name: "Placeholder Nurse", kind: "caregiver" },
  allergies: [],
  special_instructions: [],
  goals: [],
  medications,
  tasks: [],
  created_at: "2026-11-25T09:00:00",
  updated_at: "2026-11-26T09:00:00",
});

const revision = (over: Record<string, unknown> = {}) => ({
  id: "9f000000-0000-4000-8000-0000000000d1",
  medication_id: MED_ID,
  action: "update",
  actor: { type: "caregiver", id: "9f000000-0000-4000-8000-0000000000e1", name: "Placeholder Caregiver" },
  supervisor_confirmed: true,
  changed_fields: ["dose_amount"],
  before: medicine({ dose_amount: "1" }),
  after: medicine({ dose_amount: "2" }),
  created_at: "2026-11-26T09:00:00",
  ...over,
});

const record = (over: Record<string, unknown> = {}) => ({
  plan_id: PLAN_ID,
  notice: NOTICE,
  ai_check_enabled: false,
  ai_check: null,
  history: [revision()],
  ...over,
});

describe("CarePlansList", () => {
  it("lists plans with the client, the status and the number of active medicines, linking to the plan", async () => {
    stubFetch({
      [LIST]: () =>
        jsonResponse({
          items: [
            {
              id: PLAN_ID,
              version: 3,
              status: "active",
              subject: { kind: "patient", id: "9f000000-0000-4000-8000-0000000000c1" },
              client: { full_name: "Placeholder Client", age: 71, gender: "female" },
              risk_level: "low",
              start_date: "2026-11-25",
              duration_days: 30,
              author: { name: "Placeholder Nurse", kind: "caregiver" },
              goal_count: 1,
              task_count: 2,
              medication_count: 2,
              updated_at: "2026-11-26T09:00:00",
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        }),
    });
    render(withAuth(["careplans.read"], <CarePlansList />));
    const link = await screen.findByRole("link", { name: "Placeholder Client" });
    expect(link).toHaveAttribute("href", `/clinical/care-plans/${PLAN_ID}`);
    const row = link.closest("tr")!;
    expect(row).toHaveTextContent("Active");
    expect(within(row).getByText("2")).toBeInTheDocument();
  });

  it("sends the name search and says so when nothing matches", async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ [LIST]: () => jsonResponse({ items: [], total: 0, limit: 20, offset: 0 }) });
    render(withAuth(["careplans.read"], <CarePlansList />));
    expect(await screen.findByText("No care plans yet.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Client name"), "Nobody");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("No care plan matches.")).toBeInTheDocument();
    await waitFor(() => expect(calls.at(-1)?.search).toContain("q=Nobody"));
  });
});

describe("CarePlanView: the plan", () => {
  it("shows the diagnosis, risk, dates, review, allergies, goals and tasks, read only", async () => {
    stubFetch({
      [DETAIL]: () =>
        jsonResponse({
          ...plan([]),
          risk_level: "high",
          review_every_days: 14,
          review_due_on: "2026-12-09",
          allergies: ["Placeholder allergy"],
          special_instructions: ["Placeholder instruction"],
          goals: [{ id: "9f000000-0000-4000-8000-0000000000f1", title: "Placeholder goal", target: "Placeholder target", frequency: "daily", status: "active" }],
          tasks: [
            { id: "9f000000-0000-4000-8000-0000000000f2", title: "Placeholder task", time_slot: "morning", time_of_day: "08:00", days_of_week: [1, 3, 5] },
            { id: "9f000000-0000-4000-8000-0000000000f3", title: "Placeholder daily task", time_slot: "evening", time_of_day: null, days_of_week: [1, 2, 3, 4, 5, 6, 7] },
          ],
        }),
      [RECORD]: () => jsonResponse(record({ history: [] })),
    });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    const section = within(await screen.findByRole("region", { name: "Plan" }));
    const value = (label: string) => section.getByText(label).nextElementSibling;
    expect(value("Diagnosis")).toHaveTextContent("Placeholder diagnosis");
    expect(value("Risk level")).toHaveTextContent("High");
    expect(value("Starts")).toHaveTextContent("25 Nov 2026");
    // 30 days from 25 Nov, both days counted, as the backend does.
    expect(value("Duration")).toHaveTextContent("30 days, to 24 Dec 2026");
    expect(value("Review due")).toHaveTextContent("9 Dec 2026 (every 14 days)");
    expect(value("Allergies")).toHaveTextContent("Placeholder allergy");
    expect(value("Special instructions")).toHaveTextContent("Placeholder instruction");
    expect(section.getByRole("listitem", { name: "Goal Placeholder goal" })).toHaveTextContent("Daily · Target: Placeholder target");
    expect(section.getByRole("listitem", { name: "Task Placeholder task" })).toHaveTextContent("Morning, 08:00 · Mon, Wed, Fri");
    expect(section.getByRole("listitem", { name: "Task Placeholder daily task" })).toHaveTextContent("Evening · Every day");
    expect(screen.queryByRole("button", { name: /add|edit|stop/i })).toBeNull();
  });

  it("says when a plan has no goals, tasks, allergies or review date", async () => {
    stubFetch({ [DETAIL]: () => jsonResponse(plan([])), [RECORD]: () => jsonResponse(record({ history: [] })) });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    const section = within(await screen.findByRole("region", { name: "Plan" }));
    expect(section.getByText("No goals recorded.")).toBeInTheDocument();
    expect(section.getByText("No tasks recorded.")).toBeInTheDocument();
    expect(section.getByText("None recorded")).toBeInTheDocument();
    expect(section.getByText("Not set")).toBeInTheDocument();
  });
});

describe("CarePlanView: medications", () => {
  it("shows the notice, the active and stopped medicines and nothing that edits them", async () => {
    stubFetch({
      [DETAIL]: () => jsonResponse(plan([medicine(), medicine({ id: "9f000000-0000-4000-8000-0000000000b2", name: "Placeholder medicine B", status: "stopped", stopped_at: "2026-11-27T10:00:00" })])),
      [RECORD]: () => jsonResponse(record()),
    });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    expect(await screen.findByTestId("medication-notice")).toHaveTextContent(NOTICE);
    const active = screen.getByRole("list", { name: "Active medicines" });
    expect(within(active).getByRole("listitem", { name: "Medicine Placeholder medicine A" })).toHaveTextContent("500 mg · 1 tablet · oral");
    const stopped = screen.getByRole("list", { name: "Stopped medicines" });
    expect(within(stopped).getByRole("listitem", { name: "Medicine Placeholder medicine B" })).toHaveTextContent("Stopped");
    expect(screen.queryByRole("button", { name: /add|edit|stop/i })).toBeNull();
  });

  it("shows the notice even when no medicine is recorded", async () => {
    stubFetch({ [DETAIL]: () => jsonResponse(plan([])), [RECORD]: () => jsonResponse(record({ history: [] })) });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    expect(await screen.findByTestId("medication-notice")).toHaveTextContent(NOTICE);
    expect(screen.getByTestId("medications-empty")).toBeInTheDocument();
    expect(screen.getByText("No changes recorded since the history began.")).toBeInTheDocument();
  });

  it("shows who changed what, when, with before and after and the supervisor statement", async () => {
    stubFetch({ [DETAIL]: () => jsonResponse(plan([medicine()])), [RECORD]: () => jsonResponse(record()) });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    const item = await screen.findByRole("listitem", { name: "Edited by Placeholder Caregiver" });
    expect(item).toHaveTextContent("26 Nov 2026, 10:00 WAT");
    expect(item).toHaveTextContent("Changed: dose amount");
    expect(item).toHaveTextContent("Caregiver states they spoke to the Clinical/Nursing Supervisor");
    expect(item).toHaveTextContent("Before");
    expect(item).toHaveTextContent("After");
  });

  it("says the AI check is off when it is, and sends nothing about it", async () => {
    stubFetch({ [DETAIL]: () => jsonResponse(plan([medicine()])), [RECORD]: () => jsonResponse(record()) });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    expect(await screen.findByTestId("ai-check-off")).toHaveTextContent("switched off");
    expect(screen.queryByTestId("ai-check")).toBeNull();
  });

  it("shows the AI findings labelled for clinician review when the check is on", async () => {
    const label = "For clinician review. Automated and advisory: not a medical instruction, and it does not change any medicine.";
    stubFetch({
      [DETAIL]: () => jsonResponse(plan([medicine()])),
      [RECORD]: () =>
        jsonResponse(
          record({
            ai_check_enabled: true,
            ai_check: {
              id: "9f000000-0000-4000-8000-0000000000f1",
              status: "flagged",
              provider: "gemini",
              medication_count: 2,
              findings: [{ kind: "interaction", medications: ["Placeholder A", "Placeholder B"], text: "Placeholder finding." }],
              label,
              checked_at: "2026-11-26T09:05:00",
            },
          }),
        ),
    });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    const box = await screen.findByTestId("ai-check");
    expect(box).toHaveTextContent(label);
    expect(box).toHaveTextContent("Possible interaction");
    expect(box).toHaveTextContent("Placeholder A + Placeholder B");
    expect(box).toHaveTextContent("Placeholder finding.");
  });

  it("shows a failure with a retry when the plan cannot be loaded", async () => {
    stubFetch({ [DETAIL]: () => jsonResponse({ detail: "Care plan not found" }, { status: 404 }), [RECORD]: () => jsonResponse(record()) });
    render(withAuth(["careplans.read"], <CarePlanView id={PLAN_ID} />));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
