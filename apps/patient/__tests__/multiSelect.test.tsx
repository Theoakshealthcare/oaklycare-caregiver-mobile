import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import MultiSelect, { toggleChoice } from "../src/components/ui/multi-select";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

const OPTIONS = ["None", "Hypertension", "Diabetes", "Other"].map((label) => ({ value: label, label }));

describe("toggleChoice", () => {
  it("adds and removes a tick, and always answers in the list's order", () => {
    expect(toggleChoice(OPTIONS, [], "Diabetes")).toEqual(["Diabetes"]);
    expect(toggleChoice(OPTIONS, ["Diabetes"], "Hypertension")).toEqual(["Hypertension", "Diabetes"]);
    expect(toggleChoice(OPTIONS, ["Hypertension", "Diabetes"], "Hypertension")).toEqual(["Diabetes"]);
    expect(toggleChoice(OPTIONS, ["Diabetes"], "Other")).toEqual(["Diabetes", "Other"]);
  });

  it("lets the exclusive choice stand alone: it clears the others, and another choice clears it", () => {
    expect(toggleChoice(OPTIONS, ["Hypertension", "Diabetes"], "None", "None")).toEqual(["None"]);
    expect(toggleChoice(OPTIONS, ["None"], "Diabetes", "None")).toEqual(["Diabetes"]);
    expect(toggleChoice(OPTIONS, ["None"], "None", "None")).toEqual([]);
    expect(toggleChoice(OPTIONS, ["Diabetes"], "Hypertension")).toEqual(["Hypertension", "Diabetes"]);
  });
});

function Harness({ exclusive }: { exclusive?: string }) {
  const [values, setValues] = useState<string[]>([]);
  return <MultiSelect label="Conditions" placeholder="Select" options={OPTIONS} values={values} onChange={setValues} exclusiveValue={exclusive} />;
}

const field = () => screen.getByRole("button", { name: "Conditions" });
const tick = (name: string) => fireEvent.press(screen.getByRole("checkbox", { name }));

describe("MultiSelect", () => {
  it("shows the placeholder, then a chip per tick and a count, and the rows read as checked", async () => {
    await render(<Harness />);
    expect(field().props.accessibilityValue).toEqual({ text: "Select" });
    await fireEvent.press(field());
    await tick("Diabetes");
    await tick("Hypertension");
    expect(screen.getByRole("checkbox", { name: "Diabetes" }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("checkbox", { name: "Other" }).props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByRole("button", { name: "Done (2 selected)" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done (2 selected)" }));
    expect(field().props.accessibilityValue).toEqual({ text: "2 selected: Hypertension, Diabetes" });
    expect(screen.getByText("2", { includeHiddenElements: true })).toBeTruthy();
  });

  it("keeps 'None' exclusive in the sheet", async () => {
    await render(<Harness exclusive="None" />);
    await fireEvent.press(field());
    await tick("Diabetes");
    await tick("Hypertension");
    await tick("None");
    expect(screen.getByRole("checkbox", { name: "None" }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("checkbox", { name: "Diabetes" }).props.accessibilityState).toMatchObject({ checked: false });
    await tick("Diabetes");
    expect(screen.getByRole("checkbox", { name: "None" }).props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByRole("checkbox", { name: "Diabetes" }).props.accessibilityState).toMatchObject({ checked: true });
  });
});
