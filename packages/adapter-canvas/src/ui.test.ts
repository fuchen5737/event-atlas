import { describe, expect, test } from "vitest";

import { formatTime, sameEventIds } from "./ui.js";

describe("UI helpers", () => {
  test("compares visible event ID sequences without rebuilding for equal IDs", () => {
    expect(sameEventIds(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameEventIds([], [])).toBe(true);
    expect(sameEventIds(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameEventIds(["a"], ["a", "b"])).toBe(false);
    expect(sameEventIds(["a"], ["b"])).toBe(false);
  });

  test.each([
    [0, "0"],
    [0.99, "0"],
    [5, "5"],
    [59.9, "59"],
    [142, "142"],
  ])("formats %s elapsed seconds as whole seconds", (seconds, expected) => {
    expect(formatTime(seconds)).toBe(expected);
  });
});
