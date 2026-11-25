import { describe, expect, test } from "vitest";

import { colorForValue, resolveTheme } from "./theme.js";

describe("theme", () => {
  test("merges partial themes with defaults", () => {
    const theme = resolveTheme({ accent: "#123456" });
    expect(theme.accent).toBe("#123456");
    expect(theme.text).toBeTruthy();
  });

  test("resolves categorical and sequential region colors", () => {
    const categorical = {
      type: "categorical" as const,
      stops: [{ value: "low", color: "#00ff00" }, { value: "high", color: "#ff0000" }],
    };
    expect(colorForValue({ scale: categorical }, "high")).toBe("#ff0000");
    const sequential = {
      type: "sequential" as const,
      stops: [{ value: 0, color: "#000000" }, { value: 10, color: "#ffffff" }],
    };
    expect(colorForValue({ scale: sequential }, 5)).toBe("#808080");
    expect(colorForValue({ scale: sequential }, -1)).toBe("#000000");
    expect(colorForValue({ scale: sequential }, 11)).toBe("#ffffff");
  });
});
