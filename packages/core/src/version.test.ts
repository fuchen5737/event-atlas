import { expect, test } from "vitest";

import { CORE_VERSION } from "./version.js";

test("core exports a semantic version", () => {
  expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
});
