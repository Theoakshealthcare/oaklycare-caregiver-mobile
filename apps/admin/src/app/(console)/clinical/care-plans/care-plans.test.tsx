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
