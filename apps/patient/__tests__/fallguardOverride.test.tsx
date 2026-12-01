import { fireEvent, screen } from "@testing-library/react-native";

import { parseAssessment, parseConfig, type FgConfig } from "../src/domain/fallguard";
import { parsePushTap, toNotification } from "../src/domain/notifications";
import { capture } from "../test-utils/captures";
import { renderSignedIn } from "../test-utils/renderApp";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

// Bodies copied from a real run of the backend (backend/docs/fe-captures/fallguard-override/).
const reviewed = () => structuredClone(capture("fg-override/054-p1-result-reviewed").body); // LOW originally, a clinician's last review says INTERMEDIATE
const unreviewed = () => structuredClone(capture("fg-override/055-p1-result-unreviewed").body);
const config: FgConfig = parseConfig(capture("fg2/002-p-config").body);
const tab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));

describe("a clinician's review of the tier", () => {
  it("shows the reviewed tier, keeps the original, and reads the label the server sent", () => {
    const a = parseAssessment(reviewed());
    expect(a).toMatchObject({ kind: "scored", tier: "INTERMEDIATE", originalTier: "LOW", review: { label: "Reviewed by your clinician" } });
    expect(a.review?.reviewedAt).toBeTruthy();
  });

  it("an unreviewed result has no review and shows the stored tier", () => {
    const a = parseAssessment(unreviewed());
    expect(a.review).toBeNull();
    expect(a.tier).toBe(a.originalTier);
  });

  it("ignores a review whose tier is not a tier (the stored tier shows), never guesses", () => {
    const body = reviewed();
    body.result.overridden = { ...body.result.overridden, tier: "SEVERE" };
    expect(parseAssessment(body)).toMatchObject({ tier: "LOW", review: null });
  });

  it("a push tap and a feed row open the result by id, not a booking", () => {
    const data = require("../test-utils/captures/fg-override/040-expo-received-by-the-fake.json").request.body[0].data;
    expect(parsePushTap(data)).toEqual({ destination: "fallguard_result", assessmentId: data.assessment_id, notificationId: data.notification_id });
    const row = capture("fg-override/057-p1-notifications").body.items[0];
    expect(toNotification(row)).toMatchObject({ bookingId: null, fallguardAssessmentId: row.data.assessment_id });
    expect(parsePushTap({ target: "fallguard_result" })).toBeNull();
    expect(parsePushTap({ target: "fallguard_result", assessment_id: "" })).toBeNull();
  });

  it("the result screen has the label, the reviewed tier, and says plainly what changed", async () => {
    const row = reviewed();
    const { view } = await renderSignedIn({
      "GET /api/v1/fallguard/config": () => capture("fg2/002-p-config"),
      "GET /api/v1/fallguard/history": () => ({ status: 200, body: [row] }),
      [`GET /api/v1/fallguard/assessments/${row.id}/result`]: () => ({ status: 200, body: row }),
      "GET /api/v1/fallguard/consents": () => capture("fg2/consent-p-consents-grant-service-only"),
    });
    await tab("Fall");
    await fireEvent.press(await screen.findByRole("button", { name: "Open my last result" }));
    expect(await screen.findByText("Intermediate risk")).toBeTruthy();
    expect(screen.getByText("Reviewed by your clinician")).toBeTruthy();
    expect(screen.getByText(config.messages["result.intermediate"])).toBeTruthy();
    expect(screen.getByText("Your answers gave low risk. A clinician changed it to intermediate risk.")).toBeTruthy();
    expect(screen.queryByText(/note|reason/i)).toBeNull();
    view.unmount();
  });
});
