import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";

import { session } from "../src/auth";
import CaregiverSetupStep2 from "../src/screens/setup/CaregiverSetupStep2";
import { authService } from "../src/services/auth.service";
import { caregiverService, FALLBACK_ROLES, parseFormOptions } from "../src/services/caregiver.service";
import { renderWithClient } from "../test-utils/carePlanHarness";

const mockNavigate = jest.fn();
const mockReset = jest.fn();
// Where step 2 sits in the setup stack: 1 when step 1 is under it, 0 when the app reloaded straight onto step 2.
const mockStackIndex = { value: 1 };
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({
    navigation: { navigate: mockNavigate, reset: mockReset, goBack: jest.fn(), getState: () => ({ routeNames: ["ConsentScreen"] }) },
  }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: mockStackIndex.value }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

// As the server sends it (docs/fe-captures/specialist-providers/010-form-options.json), then parsed like the app does.
const licenced = (value: string, label: string, licence_label: string) => ({
  value,
  label,
  licence_required: true,
  licence_label,
  issuing_body_label: "Issuing body",
  reference_number_label: "Licence number",
});
const rawOptions = {
  specializations: ["Elderly Care"],
  service_areas: ["Personal Care"],
  work_hours: ["Flexible Hours"],
  states: ["Lagos"],
  roles: [
    licenced("nurse", "Nurse", "Nursing practising licence"),
    licenced("doctor", "Doctor", "Medical practising licence"),
    licenced("physiotherapist", "Physiotherapist", "Physiotherapy practising licence"),
    {
      ...licenced("caregiver", "Caregiver", "Care certificate or reference (optional)"),
      licence_required: false,
    },
    licenced("nutritionist", "Nutritionist / Dietitian", "Dietetics / nutrition practising licence"),
  ],
};
const options = parseFormOptions(rawOptions);

const profile = (applyingAs: string[] | null) =>
  ({ id: "cg1", applying_as: applyingAs, profile_completion_step: 1 }) as unknown as Awaited<
    ReturnType<typeof caregiverService.getProfile>
  >;

beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  jest.spyOn(authService, "getMe").mockResolvedValue({ user_type: "caregiver", is_verified: true } as never);
  jest.spyOn(caregiverService, "getFormOptions").mockResolvedValue(options);
  jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(null));
  jest.spyOn(caregiverService, "getMyDocuments").mockResolvedValue({ documents: [], requirements: [] } as never);
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

/** The server already holds a licence for these roles (uploaded in an earlier session), in `GET /caregiver/documents` shape. */
const serverLicences = (...roles: string[]) =>
  jest.spyOn(caregiverService, "getMyDocuments").mockResolvedValue({
    documents: roles.map((role, i) => ({
      id: `d${i}`, document_type: "license", document_name: `${role}.pdf`, service_type: role, verification_status: "pending", uploaded_at: "2026-12-02T09:00:00",
    })),
    requirements: [],
  } as never);
afterEach(async () => {
  jest.restoreAllMocks();
  mockNavigate.mockClear();
  mockReset.mockClear();
  mockStackIndex.value = 1;
  await session.signOut();
});

describe("setup step 2: Back after a reload (CG-G)", () => {
  it("with no step 1 under it, Back still shows and opens step 1", async () => {
    mockStackIndex.value = 0;
    await renderWithClient(<CaregiverSetupStep2 />);
    await fireEvent.press(await screen.findByText("Back"));
    expect(mockReset).toHaveBeenCalledWith({ index: 0, routes: [{ name: "CaregiverSetupStep1" }] });
  });
});

/** Fills every field except "I apply as". */
async function fillTheRest() {
  await fireEvent.press(await screen.findByText("Select your Specialization"));
  await fireEvent.press(await screen.findByText("Elderly Care"));
  await fireEvent.press(screen.getByText("Select Experience"));
  await fireEvent.press(await screen.findByText("3 years"));
  await fireEvent.press(screen.getByText("Select Work Hours"));
  await fireEvent.press(await screen.findByText("Flexible Hours"));
  await fireEvent.press(screen.getByText("Select Service Areas"));
  await fireEvent.press(await screen.findByText("Personal Care"));
  await fireEvent.press(screen.getByTestId("select-done"));
}

describe("setup step 2: I apply as", () => {
  it("shows the field after the years of experience, with the neutral label and placeholder", async () => {
    await renderWithClient(<CaregiverSetupStep2 />);
    expect(await screen.findByText("I apply as")).toBeTruthy();
    expect(screen.getByText("Select your role(s)")).toBeTruthy();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf("Select years of Experience")).toBeLessThan(tree.indexOf("I apply as"));
    // Nothing is asked to upload until a role is chosen: the documents depend on the role.
    expect(tree).not.toContain("practising licence");
  });

  it("lists the five roles with the backend's labels", async () => {
    await renderWithClient(<CaregiverSetupStep2 />);
    await fireEvent.press(await screen.findByText("Select your role(s)"));
    for (const value of ["nurse", "doctor", "physiotherapist", "caregiver", "nutritionist"]) {
      expect(await screen.findByTestId(`apply-as-option-${value}`)).toBeTruthy();
    }
    expect(screen.getByText("Nutritionist / Dietitian")).toBeTruthy();
  });

  it("is required: Save & Continue without a role shows an error and sends nothing", async () => {
    const save = jest.spyOn(caregiverService, "updateProfileStep2").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await fillTheRest();
    await fireEvent.press(screen.getByText("Save & Continue"));
    expect(await screen.findByText("Select at least one role")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("sends the chosen roles as applying_as, with the other step 2 fields", async () => {
    serverLicences("nurse");
    const save = jest.spyOn(caregiverService, "updateProfileStep2").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await fillTheRest();
    await fireEvent.press(screen.getByText("Select your role(s)"));
    await fireEvent.press(await screen.findByTestId("apply-as-option-nurse"));
    await fireEvent.press(screen.getByTestId("apply-as-option-caregiver"));
    await fireEvent.press(screen.getAllByTestId("select-done")[0]);
    expect(await screen.findByText("Nurse, Caregiver")).toBeTruthy();
    await fireEvent.press(screen.getByText("Save & Continue"));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        specialization: "Elderly Care",
        years_of_experience: 3,
        preferred_work_hours: "Flexible Hours",
        service_areas: ["Personal Care"],
        applying_as: ["nurse", "caregiver"],
      }),
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("ConsentScreen"));
  });

  it("shows the saved value when the caregiver comes back to the step", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["doctor", "nurse"]));
    await renderWithClient(<CaregiverSetupStep2 />);
    expect(await screen.findByText("Nurse, Doctor")).toBeTruthy();
    expect(screen.queryByText("Select your role(s)")).toBeNull();
  });

  it("a saved value counts as chosen: the field does not block Save & Continue", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["physiotherapist"]));
    serverLicences("physiotherapist");
    const save = jest.spyOn(caregiverService, "updateProfileStep2").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await screen.findByText("Physiotherapist");
    await fillTheRest();
    await fireEvent.press(screen.getByText("Save & Continue"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ applying_as: ["physiotherapist"] })));
  });
});

describe("setup step 2: documents per role", () => {
  it("asks for the licence of each chosen role, in the server's words, and says a carer's is optional", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["physiotherapist", "caregiver"]));
    await renderWithClient(<CaregiverSetupStep2 />);
    expect(await screen.findAllByText("Physiotherapy practising licence")).not.toHaveLength(0);
    expect(screen.getByText("Required to apply as Physiotherapist.")).toBeTruthy();
    expect(screen.getByText("Optional for Caregiver.")).toBeTruthy();
    expect(screen.queryByText("Medical practising licence")).toBeNull();
    expect(screen.queryByText("Upload License")).toBeNull();
  });

  it("uploads a licence for its role with the issuing body and number the caregiver typed", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["physiotherapist"]));
    const picker = jest.requireMock("expo-document-picker").getDocumentAsync as jest.Mock;
    picker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/l.pdf", name: "l.pdf", mimeType: "application/pdf" }] });
    const upload = jest
      .spyOn(caregiverService, "uploadDocument")
      .mockResolvedValue({ id: "d1", document_name: "l.pdf" } as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await screen.findByTestId("licence-physiotherapist");
    await fireEvent.changeText(screen.getByPlaceholderText("Issuing body"), "Placeholder Council");
    await fireEvent.changeText(screen.getByPlaceholderText("Licence number"), "PL-0000");
    await fireEvent.press(screen.getByTestId("upload-physiotherapist"));
    await waitFor(() =>
      expect(upload).toHaveBeenCalledWith({ uri: "file:///c/l.pdf", name: "l.pdf", mimeType: "application/pdf" }, "license", {
        serviceType: "physiotherapist",
        issuingBody: "Placeholder Council",
        referenceNumber: "PL-0000",
      }),
    );
    expect(await screen.findByText("✓ l.pdf")).toBeTruthy();
  });
});

describe("setup step 2: a required licence blocks Save (CG-J)", () => {
  it("names each chosen role that has no licence yet, sends nothing, and an upload clears the message", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["physiotherapist", "caregiver"]));
    const save = jest.spyOn(caregiverService, "updateProfileStep2").mockResolvedValue({} as never);
    const picker = jest.requireMock("expo-document-picker").getDocumentAsync as jest.Mock;
    picker.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/l.pdf", name: "l.pdf", mimeType: "application/pdf" }] });
    jest.spyOn(caregiverService, "uploadDocument").mockResolvedValue({ id: "d1", document_name: "l.pdf" } as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await screen.findByTestId("licence-physiotherapist");
    await fillTheRest();
    await fireEvent.press(screen.getByText("Save & Continue"));
    expect(await screen.findByText("Upload your Physiotherapy practising licence to apply as Physiotherapist.")).toBeTruthy();
    expect(screen.queryByTestId("licence-error-caregiver")).toBeNull(); // a carer's certificate is optional
    expect(save).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("upload-physiotherapist"));
    await waitFor(() => expect(screen.queryByTestId("licence-error-physiotherapist")).toBeNull());
    await fireEvent.press(screen.getByText("Save & Continue"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  });

  it("a refused licence from an earlier session does not count", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(profile(["nurse"]));
    jest.spyOn(caregiverService, "getMyDocuments").mockResolvedValue({
      documents: [{ id: "d1", document_type: "license", document_name: "old.pdf", service_type: "nurse", verification_status: "rejected", uploaded_at: "2026-12-01T09:00:00" }],
      requirements: [],
    } as never);
    const save = jest.spyOn(caregiverService, "updateProfileStep2").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep2 />);
    await screen.findByTestId("licence-nurse");
    await fillTheRest();
    await fireEvent.press(screen.getByText("Save & Continue"));
    expect(await screen.findByText("Upload your Nursing practising licence to apply as Nurse.")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });
});

describe("form options: roles", () => {
  it("keeps the backend's roles with their labels and licence wording", () => {
    expect(options.roles.map((r) => [r.value, r.label, r.licenceRequired, r.licenceLabel])).toEqual([
      ["nurse", "Nurse", true, "Nursing practising licence"],
      ["doctor", "Doctor", true, "Medical practising licence"],
      ["physiotherapist", "Physiotherapist", true, "Physiotherapy practising licence"],
      ["caregiver", "Caregiver", false, "Care certificate or reference (optional)"],
      ["nutritionist", "Nutritionist / Dietitian", true, "Dietetics / nutrition practising licence"],
    ]);
  });

  it("drops malformed role entries, and falls back to the five roles when the server sends none", () => {
    expect(parseFormOptions({ roles: [{ value: "nurse" }, "doctor", null, { value: "doctor", label: "Doctor" }] }).roles).toEqual([
      expect.objectContaining({ value: "doctor", label: "Doctor", licenceRequired: false, licenceLabel: null }),
    ]);
    expect(parseFormOptions({}).roles).toEqual(FALLBACK_ROLES);
    expect(FALLBACK_ROLES.map((r) => r.value)).toEqual(["nurse", "doctor", "physiotherapist", "caregiver", "nutritionist"]);
  });
});
