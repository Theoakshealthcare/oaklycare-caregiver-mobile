import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApplicationDetail } from "@/lib/caregivers";
import { jsonResponse, stubFetch, withAuth } from "@/test/helpers";
import { IDENTITY_PASSED, NEEDS_REVIEW_ID, QUEUE_ROW, detailWith, queue } from "@/test/identity-fixtures";

import { ApplicationDetailView } from "./[id]/detail";
import { ProvidersView } from "../providers/providers";
import { ApplicationsQueue } from "./queue";

const url = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    search: "",
    listeners,
    set(next: string) {
      url.search = next;
      listeners.forEach((l) => l());
    },
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/caregivers/applications",
  useRouter: () => ({ replace: (to: string) => url.set(to.split("?")[1] ?? "") }),
  useSearchParams: () =>
    new URLSearchParams(
      React.useSyncExternalStore(
        (cb) => {
          url.listeners.add(cb);
          return () => url.listeners.delete(cb);
        },
        () => url.search,
        () => url.search,
      ),
    ),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const LIST = "GET /api/v1/admin/caregivers";
const READER = ["caregivers.read"];
const DECIDER = ["caregivers.read", "caregivers.approve"];
beforeEach(() => url.set(""));

describe("applications queue: role filter", () => {
  it("filters an application tab by the role applied as, and shows the requested roles", async () => {
    const user = userEvent.setup();
    const calls = stubFetch({ [LIST]: () => jsonResponse(queue([{ ...QUEUE_ROW, requested_skills: ["physiotherapist", "caregiver"] }])) });
    render(withAuth(READER, <ApplicationsQueue />));
    expect(await screen.findByTestId("row-roles")).toHaveTextContent("Physiotherapist, Caregiver (requested)");
    await user.selectOptions(screen.getByLabelText("Applied as"), "physiotherapist");
    await waitFor(() => expect(calls.at(-1)?.search).toContain("requested_role=physiotherapist"));
    expect(calls.at(-1)?.search).not.toContain("skill=");
  });

  it("on the approved tab the same filter means approved as, and shows the granted roles", async () => {
    url.set("status=approved");
    const user = userEvent.setup();
    const calls = stubFetch({
      [LIST]: () => jsonResponse(queue([{ ...QUEUE_ROW, profile_status: "approved", skills: ["nutritionist"] }])),
    });
    render(withAuth(READER, <ApplicationsQueue />));
    expect(await screen.findByTestId("row-roles")).toHaveTextContent("Nutritionist / Dietitian");
    await user.selectOptions(screen.getByLabelText("Approved as"), "nutritionist");
    await waitFor(() => expect(calls.at(-1)?.search).toContain("skill=nutritionist"));
    expect(calls.at(-1)?.search).not.toContain("requested_role=");
  });
});

describe("application detail: licence checklist", () => {
  const withChecklist = (): ApplicationDetail => ({
    ...detailWith(IDENTITY_PASSED),
    requested_skills: ["physiotherapist", "caregiver"],
    skills: [{ service_type: "physiotherapist", sub_specialty: null }],
    licence_checklist: [
      {
        service_type: "physiotherapist", label: "Physiotherapist", granted: true, licence_required: true,
        licence_label: "Physiotherapy practising licence", status: "pending", document_ids: ["d1"],
      },
      {
        service_type: "caregiver", label: "Caregiver", granted: false, licence_required: false,
        licence_label: "Care certificate or reference (optional)", status: "not_required", document_ids: [],
      },
    ],
    documents: [
      {
        id: "d1", document_type: "license", document_name: "licence.pdf", mime_type: "application/pdf", file_size: 10,
        verification_status: "pending", rejection_reason: null, expires_on: null, uploaded_at: "2026-11-30T00:22:23",
        verified_at: null, reviewed_by: null, download_url: "/api/v1/caregiver/documents/d1/file",
        service_type: "physiotherapist", issuing_body: "Placeholder Council", reference_number: "PL-0000",
      },
    ],
  });

  it("lists each requested or granted role with its licence and state, and the document says who issued it", async () => {
    stubFetch({ [`GET /api/v1/admin/caregivers/${NEEDS_REVIEW_ID}`]: () => jsonResponse(withChecklist()) });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    const physio = await screen.findByTestId("licence-physiotherapist");
    expect(within(physio).getByText("Physiotherapy practising licence", { exact: false })).toBeInTheDocument();
    expect(within(physio).getByText("Waiting for review")).toBeInTheDocument();
    const carer = screen.getByTestId("licence-caregiver");
    expect(carer).toHaveTextContent("skill not confirmed yet");
    expect(within(carer).getByText("Not required")).toBeInTheDocument();
    expect(screen.getByTestId("doc-licence-facts")).toHaveTextContent("For Physiotherapist · issued by Placeholder Council · number PL-0000");
  });

  it("copes with an older backend that sends no checklist", async () => {
    stubFetch({ [`GET /api/v1/admin/caregivers/${NEEDS_REVIEW_ID}`]: () => jsonResponse(detailWith(IDENTITY_PASSED)) });
    render(withAuth(DECIDER, <ApplicationDetailView id={NEEDS_REVIEW_ID} />));
    await screen.findByRole("heading", { name: "Documents" });
    expect(screen.queryByTestId("licence-checklist")).not.toBeInTheDocument();
  });
});

describe("providers page", () => {
  const SPECIALTIES = { specialties: [
    { service_type: "physiotherapist", label: "Physiotherapist", approved: 3, available_now: 1, applications: 2 },
    { service_type: "nutritionist", label: "Nutritionist / Dietitian", approved: 0, available_now: 0, applications: 0 },
  ] };
  const ROLES = [
    { service_type: "physiotherapist", label: "Physiotherapist", licence_required: true, licence_label: "Physiotherapy practising licence" },
    { service_type: "caregiver", label: "Caregiver", licence_required: false, licence_label: "Care certificate or reference (optional)" },
  ];

  it("shows providers per specialty with links into the filtered queue", async () => {
    stubFetch({
      "GET /api/v1/admin/caregivers/specialties": () => jsonResponse(SPECIALTIES),
      "GET /api/v1/admin/provider-roles": () => jsonResponse(ROLES),
    });
    render(withAuth(READER, <ProvidersView />));
    const row = await screen.findByTestId("specialty-physiotherapist");
    expect(within(row).getByRole("link", { name: "3" })).toHaveAttribute("href", "/caregivers/applications?status=approved&role=physiotherapist");
    expect(within(row).getByRole("link", { name: "2" })).toHaveAttribute("href", "/caregivers/applications?status=under_review&role=physiotherapist");
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument(); // a reader cannot edit
  });

  it("lets an approver require a licence for carers and rename it", async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      "GET /api/v1/admin/caregivers/specialties": () => jsonResponse(SPECIALTIES),
      "GET /api/v1/admin/provider-roles": () => jsonResponse(ROLES),
      "PUT /api/v1/admin/provider-roles/caregiver": () =>
        jsonResponse({ ...ROLES[1], licence_required: true, licence_label: "Care certificate" }),
    });
    render(withAuth(DECIDER, <ProvidersView />));
    const rule = await screen.findByTestId("rule-caregiver");
    await user.click(within(rule).getByRole("checkbox"));
    const input = within(rule).getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Care certificate");
    await user.click(within(rule).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === "PUT /api/v1/admin/provider-roles/caregiver")?.body).toEqual({
        licence_required: true,
        licence_label: "Care certificate",
      }),
    );
    expect(await within(rule).findByRole("status")).toHaveTextContent("Saved.");
  });
});
