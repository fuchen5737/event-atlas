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

  test.each(["unknown", "", "NaN", "Infinity"])("falls back to the first stop for non-numeric value %j", (value) => {
    const sequential = {
      type: "sequential" as const,
      stops: [{ value: 0, color: "#102030" }, { value: 10, color: "#ffffff" }],
    };
    expect(colorForValue({ scale: sequential }, value)).toBe("#102030");
  });

  test("falls back to the left endpoint when a sequential stop is non-numeric", () => {
    const sequential = {
      type: "sequential" as const,
      stops: [
        { value: 0, color: "#102030" },
        { value: "unknown", color: "#ffffff" },
        { value: 10, color: "#ffffff" },
      ],
    };
    expect(colorForValue({ scale: sequential }, 5)).toBe("#102030");
  });

  test("falls back to the left endpoint when colors cannot be parsed", () => {
    const sequential = {
      type: "sequential" as const,
      stops: [{ value: 0, color: "red" }, { value: 10, color: "white" }],
    };
    expect(colorForValue({ scale: sequential }, 5)).toBe("red");
  });

  test("uses a deterministic default for an empty sequential scale", () => {
    expect(colorForValue({ scale: { type: "sequential", stops: [] } }, "unknown")).toBe("#888888");
  });

  test("interpolates valid rgb and rgba colors", () => {
    const sequential = {
      type: "sequential" as const,
      stops: [
        { value: 0, color: "rgb(10, 20, 30)" },
        { value: 10, color: "rgba(110, 220, 230, 0.5)" },
      ],
    };
    expect(colorForValue({ scale: sequential }, 5)).toBe("#3c7882");
  });
});
