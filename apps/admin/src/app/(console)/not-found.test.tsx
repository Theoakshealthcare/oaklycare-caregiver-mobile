import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ConsoleNotFound from "./not-found";
import UnknownConsolePage from "./[...rest]/page";

const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
);
vi.mock("next/navigation", () => ({ notFound }));

describe("console not-found", () => {
  it("an unknown console address hands over to the not-found page", () => {
    expect(() => UnknownConsolePage()).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(notFound).toHaveBeenCalledOnce();
  });

  it("says the page is not available yet and links back to Overview", () => {
    render(<ConsoleNotFound />);
    expect(screen.getByRole("heading", { name: "This page is not available yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Overview" })).toHaveAttribute("href", "/");
  });
});
