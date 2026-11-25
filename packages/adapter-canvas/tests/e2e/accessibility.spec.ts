import { expect, test, type Page } from "@playwright/test";
import type { AtlasController } from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";

interface AtlasDebug {
  runtime: { canvas: HTMLCanvasElement; cameraMove?: unknown };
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

test("controls, region, and live region have accessible semantics", async ({ page }) => {
  await openDemo(page);
  await expect(page.getByRole("group", { name: "地图播放控制" })).toBeVisible();
  await expect(page.getByRole("button", { name: "播放", exact: true })).toHaveAccessibleName("播放");
  await expect(page.getByRole("button", { name: "重播", exact: true })).toHaveAccessibleName("重播");
  await expect(page.getByRole("button", { name: "探索", exact: true })).toHaveAccessibleName("探索");
  await expect(page.getByRole("slider", { name: "播放进度" })).toHaveAccessibleName("播放进度");
  const root = page.getByRole("region", { name: "Event Atlas Demo" });
  await expect(root).toHaveAttribute("aria-label", "Event Atlas Demo");
  await expect(page.locator(".event-atlas-live")).toHaveAttribute("aria-live", "polite");
});

test("keyboard shortcuts toggle playback and seek", async ({ page }) => {
  await page.goto("/examples/pandemic/?debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
  await expect(page.locator("canvas")).toBeVisible();
  const root = page.getByRole("region", { name: "疫情扩散演示" });
  await root.focus();
  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.playing;
  })).toBe(true);
  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.playing;
  })).toBe(false);
  await page.evaluate(() => {
    (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.seek(0);
  });
  await page.keyboard.press("ArrowRight");
  expect(await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.frame.presentationTime;
  })).toBe(5);
  await page.keyboard.press("Home");
  expect(await page.evaluate(() => {
    return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.frame.presentationTime;
  })).toBe(0);
});

test("play button has a keyboard focus-visible outline", async ({ page }) => {
  await openDemo(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const play = page.getByRole("button", { name: "播放", exact: true });
  await expect(play).toBeFocused();
  await expect(play).toHaveCSS("outline-style", "solid");
  await expect(play).toHaveCSS("outline-width", "2px");
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("scene changes have no cameraMoving state under the system media query", async ({ page }) => {
    await openDemo(page);
    const initialScene = await page.evaluate(() => {
      return (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller.frame.scene.id;
    });
    const first = await page.evaluate((sceneId) => {
      const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
      debug.controller.play();
      for (let index = 0; index < 200 && debug.controller.frame.scene.id === sceneId; index += 1) {
        debug.controller.advance(0.25);
      }
      debug.controller.pause();
      debug.renderOnce();
      return {
        image: debug.runtime.canvas.toDataURL(),
        sceneId: debug.controller.frame.scene.id,
        cameraMoving: Boolean(debug.runtime.cameraMove),
      };
    }, initialScene);
    expect(first.sceneId).not.toBe(initialScene);
    expect(first.cameraMoving).toBe(false);
    await page.waitForTimeout(50);
    const second = await page.evaluate(() => {
      const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
      debug.renderOnce();
      return debug.runtime.canvas.toDataURL();
    });
    expect(second).toBe(first.image);
  });
});

test("changing the system media query snaps an active camera transition", async ({ page }) => {
  await openDemo(page);
  const started = await page.evaluate(() => {
    const debug = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug;
    const sceneId = debug.controller.frame.scene.id;
    debug.controller.play();
    for (let index = 0; index < 200 && debug.controller.frame.scene.id === sceneId; index += 1) {
      debug.controller.advance(0.25);
    }
    debug.controller.pause();
    return { sceneId: debug.controller.frame.scene.id, cameraMoving: Boolean(debug.runtime.cameraMove) };
  });
  expect(started.sceneId).not.toBe("");
  expect(started.cameraMoving).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });

  await expect.poll(() => page.evaluate(() => {
    return Boolean((window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.runtime.cameraMove);
  })).toBe(false);
});
