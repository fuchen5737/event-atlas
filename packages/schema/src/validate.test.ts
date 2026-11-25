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

describe("validateProject time contract", () => {
  function errorsOf(value: unknown): string[] {
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    return result.ok ? [] : result.errors;
  }

  test("accepts every time form parseTime accepts", () => {
    const value = minimalProject();
    value.time.start = "2020-01-01T08:00:00.500+08:00";
    value.time.end = "2020-12-31T23:59:59Z";
    value.events.push({
      id: "evt-1",
      time: "2020-03-01T00:00",
      endTime: "2020-03-02",
      type: "outbreak",
      title: "First case",
    });
    expect(validateProject(value).ok).toBe(true);
  });

  test("accepts a zero-length project window", () => {
    const value = minimalProject();
    value.time.end = value.time.start;
    expect(validateProject(value).ok).toBe(true);
  });

  test("rejects a non-date project time", () => {
    const value = minimalProject();
    value.time.start = "soon";
    expect(errorsOf(value).some((error) => error.includes("/time/start"))).toBe(true);
  });

  test("rejects an impossible calendar date", () => {
    const value = minimalProject();
    value.time.start = "2021-02-29";
    expect(errorsOf(value).some((error) => error.includes("/time/start"))).toBe(true);
  });

  test("rejects an inverted project window", () => {
    const value = minimalProject();
    value.time.start = "2020-12-31";
    value.time.end = "2020-01-01";
    const errors = errorsOf(value);
    expect(errors.some((error) => error.includes("/time/start"))).toBe(true);
  });

  test("rejects an event time outside the accepted grammar", () => {
    const value = minimalProject();
    value.events.push({ id: "evt-1", time: "March 1st", type: "outbreak", title: "First case" });
    expect(errorsOf(value).some((error) => error.includes("/events/0/time"))).toBe(true);
  });

  test("rejects an event whose endTime precedes its time", () => {
    const value = minimalProject();
    value.events.push({
      id: "evt-1",
      time: "2020-03-01",
      endTime: "2020-02-01",
      type: "outbreak",
      title: "First case",
    });
    expect(errorsOf(value).some((error) => error.includes("/events/0/endTime"))).toBe(true);
  });

  test("rejects an invalid route point time", () => {
    const value = minimalProject();
    value.routes.push({
      id: "route-1",
      mode: "line",
      points: [
        { time: "2020-02-01", coords: [116.4, 39.9] },
        { time: "later", coords: [121.5, 31.2] },
      ],
    });
    expect(errorsOf(value).some((error) => error.includes("/routes/0/points/1/time"))).toBe(true);
  });

  test("rejects an invalid region state time", () => {
    const value = minimalProject();
    value.regions.push({
      id: "region-1",
      scale: { type: "categorical", stops: [{ value: "low", color: "#00ff00" }] },
      states: [{ time: "2020-13-01", value: "low" }],
    });
    expect(errorsOf(value).some((error) => error.includes("/regions/0/states/0/time"))).toBe(true);
  });

  test("rejects an invalid authored scene window", () => {
    const value = minimalProject();
    value.story = { scenes: [{ id: "scene-1", from: "2020-01-01", to: "2020-02-30" }] };
    expect(errorsOf(value).some((error) => error.includes("/story/scenes/0/to"))).toBe(true);
  });
});

describe("validateProject identity contract", () => {
  function errorsOf(value: unknown): string[] {
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    return result.ok ? [] : result.errors;
  }

  test("rejects duplicate authored scene ids", () => {
    const value = minimalProject();
    value.story = {
      scenes: [
        { id: "same", from: "2020-01-01", to: "2020-02-01" },
        { id: "same", from: "2020-03-01", to: "2020-04-01" },
      ],
    };
    expect(errorsOf(value).some((error) => error.includes("/story/scenes/1/id"))).toBe(true);
  });

  test("rejects duplicate layer ids", () => {
    const value = minimalProject();
    value.layers.push(
      { id: "points-main", kind: "points", from: "events" },
      { id: "points-main", kind: "points", from: "events" },
    );
    expect(errorsOf(value).some((error) => error.includes("/layers/1/id"))).toBe(true);
  });

  test("accepts distinct authored scene and layer ids", () => {
    const value = minimalProject();
    value.layers.push(
      { id: "points-main", kind: "points", from: "events" },
      { id: "routes-main", kind: "routes", from: "routes" },
    );
    value.story = {
      scenes: [
        { id: "a", from: "2020-01-01", to: "2020-02-01" },
        { id: "b", from: "2020-02-01", to: "2020-03-01" },
      ],
    };
    expect(validateProject(value).ok).toBe(true);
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
