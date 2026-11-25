import { expect, test, type Page } from "@playwright/test";
import type { AtlasController } from "@event-atlas/core";

interface AtlasDebug {
  runtime: { canvas: HTMLCanvasElement; play(): void; pause(): void };
  controller: AtlasController;
  renderOnce(): void;
}

const consoleErrors = new WeakMap<Page, string[]>();
const failedRequests = new WeakMap<Page, string[]>();
const blockedRequests = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  const failed: string[] = [];
  const blocked: string[] = [];
  consoleErrors.set(page, errors);
  failedRequests.set(page, failed);
  blockedRequests.set(page, blocked);
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => {
    failed.push(`${request.url()} (${request.failure()?.errorText ?? "unknown error"})`);
  });
});

test.afterEach(async ({ page }) => {
  expect(blockedRequests.get(page) ?? []).toEqual([]);
  expect(failedRequests.get(page) ?? []).toEqual([]);
  expect(consoleErrors.get(page) ?? []).toEqual([]);
});

async function canvasPixelHash(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.canvas;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Expected a 2D canvas context");
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0x811c9dc5;
    for (const pixel of pixels) {
      hash ^= pixel;
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  });
}

test("pandemic demo blocks external requests and advances playback and pixels offline", async ({ page, context }) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const localHost = ["127.0.0.1", "localhost"].includes(url.hostname);
    const allowed = (localHost && ["http:", "https:"].includes(url.protocol))
      || ["data:", "blob:"].includes(url.protocol);
    if (!allowed) {
      blockedRequests.get(page)!.push(route.request().url());
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });

  await page.goto("/examples/pandemic/?debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
  await expect(page.locator("canvas")).toBeVisible();
  await page.evaluate(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    debug.controller.pause();
    debug.controller.seek(0);
    debug.renderOnce();
  });
  const before = await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.frame.presentationTime;
  });
  const beforeHash = await canvasPixelHash(page);

  await context.setOffline(true);
  await page.evaluate(() => {
    (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.play();
  });
  await expect.poll(() => page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.frame.presentationTime;
  })).toBeGreaterThan(before);
  await expect.poll(() => canvasPixelHash(page)).not.toBe(beforeHash);
  await page.evaluate(() => {
    (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.pause();
  });
  expect(await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.playing;
  })).toBe(false);
  await expect(page.locator("canvas")).toBeVisible();
});
