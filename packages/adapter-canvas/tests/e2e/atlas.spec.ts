import { expect, test, type Page } from "@playwright/test";
import type { AtlasController } from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";

interface AtlasDebug {
  runtime: {
    canvas: HTMLCanvasElement;
    playing: boolean;
    duration: number;
    mode: "story" | "explore";
  };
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
  await page.goto("/examples/demo/?debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
  await expect(page.locator("canvas")).toBeVisible();
}

test("debug mode exposes a positive-sized canvas", async ({ page }) => {
  await openDemo(page);
  const size = await page.evaluate(() => {
    const canvas = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.canvas;
    return { width: canvas.width, height: canvas.height };
  });
  expect(size.width).toBeGreaterThan(0);
  expect(size.height).toBeGreaterThan(0);
});

test("play advances time and pause holds it stable", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page.waitForFunction(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    return debug.controller.playing && debug.controller.frame.presentationTime > 0;
  });
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  const pausedAt = await page.evaluate(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    return debug.controller.frame.presentationTime;
  });
  await page.waitForTimeout(250);
  const afterPause = await page.evaluate(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    return { time: debug.controller.frame.presentationTime, playing: debug.controller.playing };
  });
  expect(afterPause.time).toBe(pausedAt);
  expect(afterPause.playing).toBe(false);
});

test("seek clamps negative and past-duration values", async ({ page }) => {
  await openDemo(page);
  const result = await page.evaluate(() => {
    const controller = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller;
    controller.seek(-10);
    const start = controller.frame.presentationTime;
    controller.seek(controller.duration + 10);
    return { start, end: controller.frame.presentationTime, duration: controller.duration };
  });
  expect(result.start).toBe(0);
  expect(result.end).toBe(result.duration);
});

test("mode button toggles story and explore", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("button", { name: "探索", exact: true }).click();
  await expect(page.getByRole("button", { name: "故事", exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.mode;
  })).toBe("explore");
  await page.getByRole("button", { name: "故事", exact: true }).click();
  await expect(page.getByRole("button", { name: "探索", exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.mode;
  })).toBe("story");
});

test("event list shows sought events and opens event details", async ({ page }) => {
  await openDemo(page);
  await page.evaluate(() => {
    const controller = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller;
    controller.seek(controller.duration);
  });
  await page.getByText("事件列表", { exact: true }).click();
  const startEvent = page.getByRole("button", { name: "Start", exact: true });
  const endEvent = page.getByRole("button", { name: "End", exact: true });
  await expect(startEvent).toBeVisible();
  await expect(endEvent).toBeVisible();
  await startEvent.click();
  const card = page.getByRole("complementary", { name: "事件详情" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Start");
});

test("destroy removes the root and cancels playback", async ({ page }) => {
  await openDemo(page);
  const result = await page.evaluate(async () => {
    const modulePath = "/packages/adapter-canvas/src/index.ts";
    const { createAtlas } = await import(modulePath);
    const project = structuredClone((window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.project);
    const host = document.createElement("div");
    host.id = "destroy-host";
    host.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    document.body.append(host);
    const atlas = createAtlas(host, { project, reduceMotion: true });
    await atlas.ready;
    atlas.play();
    await new Promise<void>((resolve, reject) => {
      let frames = 0;
      const waitForAdvance = (): void => {
        if (atlas.frame.presentationTime > 0) resolve();
        else if (++frames > 120) reject(new Error("Playback did not advance before destroy"));
        else requestAnimationFrame(waitForAdvance);
      };
      waitForAdvance();
    });
    const controller = (window as unknown as { __atlasDebug?: AtlasDebug }).__atlasDebug!.controller;
    const beforeDestroy = atlas.frame.presentationTime;
    atlas.destroy();
    const rootRemoved = host.querySelector(".event-atlas-root") === null;
    const childCount = host.children.length;
    const debugRemoved = (window as unknown as { __atlasDebug?: AtlasDebug }).__atlasDebug === undefined;
    await new Promise((resolve) => setTimeout(resolve, 250));
    const afterDestroy = controller.frame.presentationTime;
    const playing = controller.playing;
    host.remove();
    return { beforeDestroy, afterDestroy, playing, rootRemoved, childCount, debugRemoved };
  });
  expect(result.beforeDestroy).toBeGreaterThan(0);
  expect(result.afterDestroy).toBe(result.beforeDestroy);
  expect(result.playing).toBe(false);
  expect(result.rootRemoved).toBe(true);
  expect(result.childCount).toBe(0);
  expect(result.debugRemoved).toBe(true);
});
