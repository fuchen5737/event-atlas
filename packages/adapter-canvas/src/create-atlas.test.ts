import { expect, test } from "vitest";
import { minimalProject } from "@event-atlas/schema";
import { assertValidProject } from "./create-atlas.js";

test("assertValidProject rejects invalid time before runtime creation", () => {
  const project = minimalProject();
  project.time.start = "not-a-date";
  expect(() => assertValidProject(project)).toThrow(/time/);
});
