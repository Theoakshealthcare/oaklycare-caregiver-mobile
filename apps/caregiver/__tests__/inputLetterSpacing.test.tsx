import { render, screen } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";

import Input from "../src/components/ui/input";

// CG-R (sim pass 2): the visit-code field sets letterSpacing 12, and iOS reuses the native text view, so a
// following field's placeholder came out spaced out. Every Input now sets letterSpacing explicitly.
describe("Input letter spacing (CG-R)", () => {
  it("sets letterSpacing 0 so a placeholder never inherits another field's spacing", async () => {
    await render(<Input placeholder="Enter your email" />);
    const style = StyleSheet.flatten(screen.getByPlaceholderText("Enter your email").props.style);
    expect(style.letterSpacing).toBe(0);
  });

  it("still lets a caller widen it (the visit-code field)", async () => {
    await render(<Input placeholder="0000" inputStyle={{ letterSpacing: 12 }} />);
    const style = StyleSheet.flatten(screen.getByPlaceholderText("0000").props.style);
    expect(style.letterSpacing).toBe(12);
  });
});
