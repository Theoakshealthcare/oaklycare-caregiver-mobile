import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { ApiError } from "../src/api/errors";
import { MEDICATION_NOTICE, SUPERVISOR_REQUIRED_HINT } from "../src/careplan/carePlanModel";
import { session } from "../src/auth";
import CarePlanDetails from "../src/screens/careplan/CarePlanDetails";
import CarePlanSuccess from "../src/screens/careplan/CarePlanSuccess";
import { carePlansService } from "../src/services/carePlans.service";
import { clientsService } from "../src/services/clients.service";
import { openAllSections, renderWithClient, routeProps } from "../test-utils/carePlanHarness";
import {
  INVALID_END_DATE,
  MEDICATION_A,
  MEDICATION_B,
  MEDICATION_VALIDATION_NAME,
  NOT_A_NURSE,
  NO_ACCESS,
  PLAN_EXISTS,
  PLAN_ID,
  PLAN_NOT_EDITABLE,
  dayView,
  medication,
  minimalMedication,
  notePage,
  plan,
  readOnlyPlan,
  stoppedMedication,
  versionConflict,
} from "../test-utils/carePlanFixtures";

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate, goBack: mockGoBack, replace: jest.fn() } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
  useFocusEffect: jest.fn(),
}));

beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  jest.spyOn(carePlansService, "getTaskDay").mockResolvedValue(dayView());
  jest.spyOn(carePlansService, "listNotes").mockResolvedValue(notePage([]));
  jest.spyOn(clientsService, "getClientProfile").mockRejectedValue(new Error("not needed here"));
});
afterEach(async () => {
  jest.restoreAllMocks();
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  await session.signOut();
});

const renderDetails = async () => {
  const view = await renderWithClient(<CarePlanDetails {...routeProps<React.ComponentProps<typeof CarePlanDetails>>({ planId: PLAN_ID })} />);
  // The sections start closed, as Figma draws them; these tests read what is inside them.
  await openAllSections();
  return view;
};


const caregiverPlan = (over: Parameters<typeof plan>[0] = {}) =>
  plan({
    capabilities: {
      can_edit_plan: false,
      can_edit_medications: true,
      can_stop_medications: false,
      medication_supervisor_required: true,
      can_tick_tasks: true,
      can_add_observation: true,
    },
    ...over,
  });

const choose = async (id: string, value: string) => {
  await fireEvent.press(screen.getByTestId(id));
  await fireEvent.press(screen.getByTestId(`${id}-option-${value}`));
};

describe("Medicines: a caregiver who is not a nurse may add and edit, in liaison with the supervisor", () => {
  it("shows Add and Edit from can_edit_medications even though the plan itself is not editable by this caregiver", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(caregiverPlan({ medications: [medication(), stoppedMedication()] }));
    await renderDetails();
    expect(await screen.findByTestId("medication-add")).toBeTruthy();
    expect(screen.getByTestId(`medication-edit-${MEDICATION_A}`)).toBeTruthy();
    expect(screen.queryByTestId(`medication-edit-${MEDICATION_B}`)).toBeNull(); // a stopped medicine is history
    expect(screen.getByTestId("medication-notice")).toHaveTextContent(MEDICATION_NOTICE);
  });

  it("will not add until the supervisor box is ticked, then sends supervisor_confirmed: true", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(caregiverPlan());
    const add = jest.spyOn(carePlansService, "addMedication").mockResolvedValue({ medication: minimalMedication(), plan_version: 2 });
    await renderDetails();
    await fireEvent.press(await screen.findByTestId("medication-add"));
    await fireEvent.changeText(screen.getByTestId("medication-name"), "Placeholder medicine B");
    await choose("medication-frequency", "as_needed");
    await fireEvent.press(screen.getByTestId("medication-save"));
    expect(add).not.toHaveBeenCalled();
    expect(screen.getByTestId("medication-error")).toHaveTextContent(SUPERVISOR_REQUIRED_HINT);

    await fireEvent.press(screen.getByTestId("medication-supervisor"));
    await fireEvent.press(screen.getByTestId("medication-save"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("CarePlanSuccess", { kind: "medication_added", planId: PLAN_ID }));
    expect(add).toHaveBeenCalledWith(PLAN_ID, { name: "Placeholder medicine B", frequency: "as_needed", supervisor_confirmed: true });
  });

  it("does not show the supervisor box to a nurse", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(plan());
    await renderDetails();
    await fireEvent.press(await screen.findByTestId("medication-add"));
    expect(screen.queryByTestId("medication-supervisor")).toBeNull();
  });

  it("opens an edit with the saved values, sends only what changed with the plan version, and goes to the updated page", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(caregiverPlan({ medications: [medication()] }));
    const patch = jest.spyOn(carePlansService, "patchMedication").mockResolvedValue({ medication: medication({ dose_amount: "2" }), plan_version: 3 });
    await renderDetails();
    await fireEvent.press(await screen.findByTestId(`medication-edit-${MEDICATION_A}`));
    expect(screen.getByTestId("medication-name").props.value).toBe("Placeholder medicine A");
    expect(screen.getByTestId("medication-dose-amount").props.value).toBe("1");
    await fireEvent.changeText(screen.getByTestId("medication-dose-amount"), "2");
    await fireEvent.press(screen.getByTestId("medication-supervisor"));
    await fireEvent.press(screen.getByTestId("medication-save"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("CarePlanSuccess", { kind: "medication_updated", planId: PLAN_ID }));
    expect(patch).toHaveBeenCalledWith(MEDICATION_A, 1, { dose_amount: "2" }, true);
  });

  it("closes without a request when an edit changed nothing", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(caregiverPlan({ medications: [medication()] }));
    const patch = jest.spyOn(carePlansService, "patchMedication");
    await renderDetails();
    await fireEvent.press(await screen.findByTestId(`medication-edit-${MEDICATION_A}`));
    await fireEvent.press(screen.getByTestId("medication-supervisor"));
    await fireEvent.press(screen.getByTestId("medication-save"));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.queryByTestId("medication-modal")).toBeNull();
  });

  it("explains a supervisor_liaison_required refusal and a stopped-medicine refusal and keeps the form", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(caregiverPlan({ medications: [medication()] }));
    const patch = jest.spyOn(carePlansService, "patchMedication");
    patch.mockRejectedValueOnce(
      new ApiError(422, { detail: { code: "supervisor_liaison_required", message: "Placeholder server words" } }, "Placeholder server words"),
    );
    await renderDetails();
    await fireEvent.press(await screen.findByTestId(`medication-edit-${MEDICATION_A}`));
    await fireEvent.changeText(screen.getByTestId("medication-note"), "Placeholder changed note");
    await fireEvent.press(screen.getByTestId("medication-supervisor"));
    await fireEvent.press(screen.getByTestId("medication-save"));
    expect(await screen.findByTestId("medication-error")).toHaveTextContent(SUPERVISOR_REQUIRED_HINT);
    patch.mockRejectedValueOnce(new ApiError(409, { detail: { code: "medication_stopped", message: "Placeholder" } }, "Placeholder"));
    await fireEvent.press(screen.getByTestId("medication-save"));
    await waitFor(() => expect(screen.getByTestId("medication-error")).toHaveTextContent(/was stopped/));
    expect(screen.getByTestId("medication-modal")).toBeTruthy();
  });
});

describe("Care plan success page: medication updated", () => {
  it("says the schedule was updated and returns to the plan", async () => {
    jest.spyOn(carePlansService, "getPlan").mockResolvedValue(plan());
    await renderWithClient(<CarePlanSuccess {...routeProps<React.ComponentProps<typeof CarePlanSuccess>>({ kind: "medication_updated", planId: PLAN_ID })} />);
    expect(screen.getByTestId("success-title")).toHaveTextContent("Medication Schedule updated Successfully");
    await fireEvent.press(screen.getByTestId("success-action"));
    expect(mockGoBack).toHaveBeenCalled();
  });
});
