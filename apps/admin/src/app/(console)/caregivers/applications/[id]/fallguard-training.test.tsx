import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import captured from "@/test/captures/fallguard-training.json";
import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";
import { IDENTITY_PASSED, NEEDS_REVIEW_ID, detailWith } from "@/test/identity-fixtures";

import { ApplicationDetailView } from "./detail";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const GET = `GET /api/v1/admin/caregivers/${NEEDS_REVIEW_ID}`;
const PUT = `PUT /api/v1/admin/caregivers/${NEEDS_REVIEW_ID}/fallguard-training`;
const DECIDER = ["caregivers.read", "caregivers.approve"];
const READER = ["caregivers.read"];

// The `fallguard` block and the PUT answer are bodies copied from a real run of the backend (backend docs/fe-captures/fallguard-override/).
const BEFORE = captured["admin-detail-before"]; // trained false, a nurse with a verified licence: blocked_by not_trained
const TRAINED = captured["admin-training-set"]; // trained true (this carer is not yet a clinician in that capture: blocked_by not_a_clinician)
const withTraining = (fallguard: unknown) => ({ ...detailWith(IDENTITY_PASSED), fallguard });

describe("caregiver detail: FallGuard training", () => {
  it("shows that training is not done and what is missing, with a button to mark it done", async () => {
    stubFetch({ [GET]: () => jsonResponse(withTraining(BEFORE)) });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    const box = await screen.findByTestId("fallguard-training");
    expect(box).toHaveTextContent("FallGuard training: not done");
    // The API words the reason for the caregiver; the console words it for the admin (blocked_by not_trained here).
    expect(BEFORE.blocked_by).toBe("not_trained");
    expect(screen.getByTestId("fallguard-blocked")).toHaveTextContent("They need FallGuard training from Oakly first.");
    expect(screen.getByTestId("fallguard-blocked")).not.toHaveTextContent(/\bYou\b/);
    expect(screen.getByRole("button", { name: "Mark FallGuard training done" })).toBeInTheDocument();
  });

  it("sends the flag with the reason, then tells the admin it was saved", async () => {
    const calls = stubFetch({
      [GET]: () => jsonResponse(withTraining(BEFORE)),
      [PUT]: () => jsonResponse(TRAINED),
    });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    await userEvent.type(await screen.findByLabelText("Reason (optional)"), "Course completed");
    await userEvent.click(screen.getByRole("button", { name: "Mark FallGuard training done" }));
    expect(await screen.findByText("FallGuard training marked done.")).toBeInTheDocument();
    expect(calls.find((c) => c.key === PUT)?.body).toEqual({ trained: true, reason: "Course completed" });
  });

  it("offers to remove training once it is done, and says the person can review when everything is in place", async () => {
    stubFetch({ [GET]: () => jsonResponse(withTraining({ ...TRAINED, can_review_results: true, clinical_roles: ["nurse"], blocked_by: null, blocked_message: null })) });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    expect(await screen.findByTestId("fallguard-can-review")).toHaveTextContent("Can review clients' FallGuard risk levels (as Nurse).");
    expect(screen.getByRole("button", { name: "Remove FallGuard training" })).toBeInTheDocument();
  });

  it("a reader sees the state but no button", async () => {
    stubFetch({ [GET]: () => jsonResponse(withTraining(BEFORE)) });
    render(withAuth(READER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    expect(await screen.findByTestId("fallguard-training")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /FallGuard training/ })).not.toBeInTheDocument();
  });

  it("an older backend without the block shows no section", async () => {
    stubFetch({ [GET]: () => jsonResponse(detailWith(IDENTITY_PASSED)) });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    await screen.findByRole("heading", { name: "Skills" });
    expect(screen.queryByTestId("fallguard-training")).not.toBeInTheDocument();
  });

  it("shows the server's refusal when saving fails", async () => {
    stubFetch({
      [GET]: () => jsonResponse(withTraining(BEFORE)),
      [PUT]: () => jsonResponse(captured["admin-training-as-finance"], { status: 403 }),
    });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    await userEvent.click(await screen.findByRole("button", { name: "Mark FallGuard training done" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
