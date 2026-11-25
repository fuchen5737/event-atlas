import { expect, test, type Page } from "@playwright/test";
import type { AtlasController } from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";

interface AtlasDebug {
  runtime: { canvas: HTMLCanvasElement };
  controller: AtlasController;
  project: AtlasProject;
  renderOnce(): void;
}

const consoleErrors = new WeakMap<Page, string[]>();
const externalRequests = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  const external: string[] = [];
  consoleErrors.set(page, errors);
  externalRequests.set(page, external);
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && url.protocol !== "data:") {
      external.push(request.url());
    }
  });
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page) ?? []).toEqual([]);
  expect(externalRequests.get(page) ?? []).toEqual([]);
});

async function openDemo(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/examples/demo/?debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
  await expect(page.locator("canvas")).toBeVisible();
}

test("fixed-time canvas rendering is deterministic", async ({ page }) => {
  await openDemo(page);
  const images = await page.evaluate(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    const fixedTime = debug.controller.duration / 2;
    debug.controller.seek(fixedTime);
    debug.renderOnce();
    const first = debug.runtime.canvas.toDataURL();
    debug.controller.seek(fixedTime);
    debug.renderOnce();
    return { first, second: debug.runtime.canvas.toDataURL() };
  });
  expect(images.second).toBe(images.first);
});

test("10,000-event project completes warm-up and 60 measured renders", async ({ page }) => {
  test.setTimeout(120_000);
  await openDemo(page);
  const result = await page.evaluate(async () => {
    const modulePath = "/packages/adapter-canvas/src/index.ts";
    const { createAtlas } = await import(modulePath);
    const project = structuredClone((window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.project);
    const template = structuredClone(project.events[0]!);
    delete template.placeId;
    delete template.geometry;
    const [minX, minY, maxX, maxY] = project.map.bbox;
    const start = Date.parse(project.time.start);
    const end = Date.parse(project.time.end);
    project.id = "demo-performance-10k";
    project.title = "Event Atlas 10k performance";
    project.events = Array.from({ length: 10_000 }, (_, index) => ({
      ...template,
      id: `perf-${index}`,
      title: `Performance event ${index}`,
      time: new Date(start + Math.floor(index * (end - start) / 9_999)).toISOString(),
      geometry: {
        type: "Point",
        coordinates: [
          minX + ((index * 37) % 10_007) / 10_007 * (maxX - minX),
          minY + ((index * 97) % 10_007) / 10_007 * (maxY - minY),
        ],
      },
      magnitude: 1 + index % 5,
    }));

    const host = document.createElement("div");
    host.id = "performance-host";
    host.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    document.body.append(host);
    const atlas = createAtlas(host, { project, controls: false, reduceMotion: true });
    await atlas.ready;
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    debug.controller.seek(debug.controller.duration);
    debug.renderOnce();
    for (let index = 0; index < 10; index += 1) debug.renderOnce();
    const samples: number[] = [];
    for (let index = 0; index < 60; index += 1) {
      const before = performance.now();
      debug.renderOnce();
      samples.push(performance.now() - before);
    }
    const visibleEvents = debug.controller.frame.map.events.length;
    const eventCount = project.events.length;
    const canvas = { width: debug.runtime.canvas.width, height: debug.runtime.canvas.height };
    atlas.destroy();
    host.remove();
    return { samples, visibleEvents, eventCount, canvas };
  });

  expect(result.eventCount).toBe(10_000);
  expect(result.visibleEvents).toBe(10_000);
  expect(result.canvas.width).toBeGreaterThan(0);
  expect(result.canvas.height).toBeGreaterThan(0);
  expect(result.samples).toHaveLength(60);
  expect(result.samples.every((sample) => Number.isFinite(sample) && sample >= 0)).toBe(true);
  const sorted = [...result.samples].sort((left, right) => left - right);
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]!;
  const median = sorted[Math.floor(sorted.length / 2)]!;
  console.log("[performance] 10k events:", JSON.stringify({
    renders: result.samples.length,
    visibleEvents: result.visibleEvents,
    medianMs: median,
    p95Ms: p95,
    minMs: sorted[0],
    maxMs: sorted.at(-1),
    totalMs: result.samples.reduce((sum, sample) => sum + sample, 0),
  }));
  if (!process.env.CI) expect(p95).toBeLessThan(8);
});
