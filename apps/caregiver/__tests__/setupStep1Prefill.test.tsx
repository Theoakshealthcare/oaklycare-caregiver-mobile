import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";

import { session } from "../src/auth";
import CaregiverSetupStep1, { step1FromProfile } from "../src/screens/setup/CaregiverSetupStep1";
import { authService } from "../src/services/auth.service";
import { caregiverService, parseFormOptions } from "../src/services/caregiver.service";
import { formatDate } from "../src/utils/dates";
import { renderWithClient } from "../test-utils/carePlanHarness";

const mockNavigate = jest.fn();
jest.mock("../src/hooks/use-navigation", () => ({
  __esModule: true,
  default: () => ({ navigation: { navigate: mockNavigate, goBack: jest.fn() } }),
}));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useNavigationState: (select: (state: { index: number }) => unknown) => select({ index: 1 }),
}));

type Profile = Awaited<ReturnType<typeof caregiverService.getProfile>>;
/** Placeholder data only, in the shape of `GET /caregiver/profile` after step 1 was saved. */
const savedProfile = {
  id: "cg1",
  date_of_birth: "1990-05-14",
  gender: "female",
  state: "Lagos",
  address: "1 Placeholder Close, Ikeja",
  emergency_contact_phone: "+2348000000000",
  profile_completion_step: 1,
} as unknown as Profile;

beforeEach(async () => {
  await session.signIn({ accessToken: "access", refreshToken: "refresh" });
  jest.spyOn(authService, "getMe").mockResolvedValue({ user_type: "caregiver", is_verified: true } as never);
  jest.spyOn(caregiverService, "getFormOptions").mockResolvedValue(parseFormOptions({ states: ["Lagos", "Oyo"] }));
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(async () => {
  jest.restoreAllMocks();
  mockNavigate.mockClear();
  await session.signOut();
});

describe("setup step 1 opens with what was saved (L-1)", () => {
  it("shows the saved profile after Back or a reload, and Save & Continue sends it without retyping", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(savedProfile);
    const save = jest.spyOn(caregiverService, "updateProfileStep1").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep1 />);

    expect(await screen.findByDisplayValue("1 Placeholder Close, Ikeja")).toBeTruthy();
    expect(screen.getByLabelText(`Date of Birth: ${formatDate("1990-05-14")}`)).toBeTruthy();
    expect(screen.getByText("Female")).toBeTruthy();
    expect(screen.getByText("Lagos")).toBeTruthy();
    expect(screen.getByDisplayValue("+2348000000000")).toBeTruthy();

    await fireEvent.press(screen.getByText("Save & Continue"));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        date_of_birth: "1990-05-14",
        gender: "female",
        state: "Lagos",
        address: "1 Placeholder Close, Ikeja",
        emergency_contact_phone: "+2348000000000",
      }),
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("CaregiverSetupStep2"));
  });

  it("what the carer types wins over the saved value", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue(savedProfile);
    const save = jest.spyOn(caregiverService, "updateProfileStep1").mockResolvedValue({} as never);
    await renderWithClient(<CaregiverSetupStep1 />);
    await fireEvent.changeText(await screen.findByDisplayValue("1 Placeholder Close, Ikeja"), "2 Placeholder Road");
    await fireEvent.press(screen.getByText("Save & Continue"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ address: "2 Placeholder Road", state: "Lagos" })));
  });

  it("a new carer still sees an empty form and the required messages", async () => {
    jest.spyOn(caregiverService, "getProfile").mockResolvedValue({ id: "cg1", profile_completion_step: 0 } as unknown as Profile);
    const save = jest.spyOn(caregiverService, "updateProfileStep1");
    await renderWithClient(<CaregiverSetupStep1 />);
    await fireEvent.press(await screen.findByText("Save & Continue"));
    expect(await screen.findByText("Date of birth is required")).toBeTruthy();
    expect(screen.getByText("House address is required")).toBeTruthy();
    expect(screen.getByText("Emergency contact is required")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps only values the form can show (an unknown gender or a malformed date is left blank)", () => {
    expect(step1FromProfile({ ...savedProfile, gender: "unknown", date_of_birth: "14/05/1990" } as Profile)).toMatchObject({ gender: "", date_of_birth: "" });
    expect(step1FromProfile({ ...savedProfile, date_of_birth: "1990-05-14T00:00:00" } as Profile).date_of_birth).toBe("1990-05-14");
    expect(step1FromProfile(undefined)).toEqual({ date_of_birth: "", gender: "", state: "", address: "", emergency_contact_phone: "+234" });
  });
});
