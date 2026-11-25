import { describe, expect, test } from "vitest";

import { minimalProject } from "./fixtures.js";
import { validateProject } from "./validate.js";

describe("validateProject", () => {
  test("accepts a minimal valid project", () => {
    const result = validateProject(minimalProject());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.project.title).toBe("Minimal atlas");
  });

  test("reports a missing title with its path", () => {
    const value = minimalProject() as Record<string, unknown>;
    delete value.title;
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("title"))).toBe(true);
  });

  test("rejects an unknown projection", () => {
    const value = minimalProject();
    (value.map as { projection: string }).projection = "globe";
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("projection"))).toBe(true);
  });

  test("rejects an event without a time", () => {
    const value = minimalProject();
    value.events.push({
      id: "evt-1",
      type: "outbreak",
      title: "First case",
    } as never);
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("time"))).toBe(true);
  });
});
