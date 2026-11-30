import { screen } from "@testing-library/react-native";
import React from "react";

import DocumentsChecklist, { documentStatusLabel } from "../src/components/setup/DocumentsChecklist";
import { mapHome } from "../src/home/homeModel";
import { caregiverService, buildDocumentForm } from "../src/services/caregiver.service";
import { serviceName } from "../src/utils/labels";
import { renderWithClient } from "../test-utils/carePlanHarness";
import { session } from "../src/auth";

describe("role names", () => {
  it("names each provider's visit with the catalogue's words, never 'Nurse' for another role", () => {
    expect(serviceName("nurse")).toBe("Nurse visit");
    expect(serviceName("doctor")).toBe("Doctor visit");
    expect(serviceName("physiotherapist")).toBe("Physiotherapy visit");
    expect(serviceName("nutritionist")).toBe("Nutritionist / Dietitian visit");
    expect(serviceName("caregiver")).toBe("Caregiver visit");
    expect(serviceName("speech_therapist")).toBe("Speech therapist visit"); // an unknown type still reads
  });

  it("carries the granted roles from the home response (empty before approval or from an older backend)", () => {
    const base = {
      profile_status: "approved",
      is_available: false,
      location_updated_at: null,
      today_visits: [],
      upcoming_visits: [],
      open_offers: [],
      wallet_balance_naira: 0,
      currency: "NGN",
      can_author_care_plans: false,
    };
    const withRoles = { ...base, roles: [{ service_type: "physiotherapist", label: "Physiotherapist" }] };
    expect(mapHome(withRoles as never, Date.now()).roleLabels).toEqual(["Physiotherapist"]);
    expect(mapHome(base as never, Date.now()).roleLabels).toEqual([]);
  });
});

describe("licence upload form", () => {
  it("adds the role, issuing body and number when given, and nothing when blank", () => {
    const append = jest.spyOn(FormData.prototype, "append");
    buildDocumentForm({ uri: "file:///c/l.pdf", name: "l.pdf", mimeType: "application/pdf" }, "license", {
      serviceType: "doctor",
      issuingBody: "  Placeholder Council ",
      referenceNumber: "   ",
    });
    expect(append).toHaveBeenCalledWith("service_type", "doctor");
    expect(append).toHaveBeenCalledWith("issuing_body", "Placeholder Council");
    expect(append).not.toHaveBeenCalledWith("reference_number", expect.anything());
    append.mockRestore();
  });
});

describe("documents checklist", () => {
  beforeEach(async () => {
    await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await session.signOut();
  });

  it("says where each role's licence stands and why a document was refused", async () => {
    jest.spyOn(caregiverService, "getMyDocuments").mockResolvedValue({
      documents: [
        { id: "d1", document_type: "license", document_name: "blurry.pdf", verification_status: "rejected", rejection_reason: "Unreadable" },
      ],
      requirements: [
        { service_type: "physiotherapist", label: "Physiotherapist", licence_required: true, licence_label: "Physiotherapy practising licence", status: "rejected" },
        { service_type: "caregiver", label: "Caregiver", licence_required: false, licence_label: "Care certificate or reference (optional)", status: "not_required" },
      ],
    } as never);
    await renderWithClient(<DocumentsChecklist />);
    expect(await screen.findByText("Physiotherapy practising licence")).toBeTruthy();
    expect(screen.getByText("Physiotherapist: Not accepted: upload it again")).toBeTruthy();
    expect(screen.getByText("Caregiver: Not needed")).toBeTruthy();
    expect(screen.getByText("blurry.pdf: Unreadable")).toBeTruthy();
  });

  it("has words for every status", () => {
    expect(["verified", "pending", "rejected", "missing", "not_required"].map(documentStatusLabel)).toEqual([
      "Verified",
      "Waiting for review",
      "Not accepted: upload it again",
      "Not uploaded yet",
      "Not needed",
    ]);
  });
});
