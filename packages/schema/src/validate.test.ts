import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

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

  test("rejects an unknown root key", () => {
    const value = minimalProject() as unknown as Record<string, unknown>;
    value.endtime = "2020-12-31";
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("endtime"))).toBe(true);
  });

  test("rejects an unknown key inside map", () => {
    const value = minimalProject();
    (value.map as unknown as Record<string, unknown>).camra = { bbox: [0, 0, 1, 1] };
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("camra"))).toBe(true);
  });

  test("rejects an unknown key inside an event", () => {
    const value = minimalProject();
    value.events.push({
      id: "evt-1",
      time: "2020-03-01",
      type: "outbreak",
      title: "First case",
      sumary: "typo of summary",
    } as never);
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("sumary"))).toBe(true);
  });

  test("rejects an unknown key inside a story scene", () => {
    const value = minimalProject();
    value.story = {
      scenes: [{ id: "scene-1", from: "2020-01-01", to: "2020-06-30", visble: true }],
    } as never;
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("visble"))).toBe(true);
  });

  test("accepts arbitrary values inside extensions", () => {
    const value = minimalProject() as unknown as Record<string, unknown>;
    value.extensions = { "x-custom": { nested: { anything: [1, "two", true] } } };
    const result = validateProject(value);
    expect(result.ok).toBe(true);
  });

  test("accepts extra properties inside geometry", () => {
    const value = minimalProject();
    value.events.push({
      id: "evt-1",
      time: "2020-03-01",
      type: "outbreak",
      title: "First case",
      geometry: { type: "Point", coordinates: [114.3, 30.5], bbox: [1, 2, 3, 4] },
    } as never);
    const result = validateProject(value);
    expect(result.ok).toBe(true);
  });
});

describe("validateProject without code generation", () => {
  test("loads the built bundle and validates under --disallow-code-generation-from-strings", () => {
    const distEntry = fileURLToPath(new URL("../dist/index.js", import.meta.url));
    if (!existsSync(distEntry)) {
      execFileSync("npm", ["run", "build", "-w", "@event-atlas/schema"], {
        cwd: fileURLToPath(new URL("../../..", import.meta.url)),
        stdio: "pipe",
      });
    }
    const script = [
      `import { minimalProject, validateProject } from ${JSON.stringify(pathToFileURL(distEntry).href)};`,
      `const result = validateProject(minimalProject());`,
      `console.log("ok:" + result.ok);`,
    ].join("\n");
    const child = spawnSync(
      process.execPath,
      ["--disallow-code-generation-from-strings", "--input-type=module", "-e", script],
      { encoding: "utf8" },
    );
    expect(child.status).toBe(0);
    expect(child.stdout).toContain("ok:true");
  });
});
