import { expect, test, type Page } from "@playwright/test";
import type { AtlasController } from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";

interface AtlasDebug {
  controller: AtlasController;
  project: AtlasProject;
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

test.describe("390x844 mobile viewport with safe-area insets", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("controls and event card remain within the emulated safe area", async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    // This is the protocol command supported by Chromium. Do not catch send
    // errors: an unavailable command must fail the test rather than skip evidence.
    await session.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 44, bottom: 34, right: 0, left: 0 },
    });
    await page.goto("/examples/demo/?debug");
    await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
    await expect(page.locator("canvas")).toBeVisible();

    const resolvedInsets = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = [
        "position:fixed",
        "width:0",
        "height:0",
        "visibility:hidden",
        "padding-top:env(safe-area-inset-top)",
        "padding-bottom:env(safe-area-inset-bottom)",
        "padding-right:env(safe-area-inset-right)",
        "padding-left:env(safe-area-inset-left)",
      ].join(";");
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const insets = {
        top: Number.parseFloat(style.paddingTop),
        bottom: Number.parseFloat(style.paddingBottom),
        right: Number.parseFloat(style.paddingRight),
        left: Number.parseFloat(style.paddingLeft),
      };
      probe.remove();
      return insets;
    });
    expect(resolvedInsets).toEqual({ top: 44, bottom: 34, right: 0, left: 0 });

    const safeViewport = { left: 0, top: 44, right: 390, bottom: 810 };
    const layout = await page.evaluate((bounds) => {
      const selectors = ".event-atlas-controls, .event-atlas-controls button, .event-atlas-controls input";
      const outside = [...document.querySelectorAll(selectors)].flatMap((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.left < bounds.left || rect.top < bounds.top
          || rect.right > bounds.right || rect.bottom > bounds.bottom) {
          return [{ selector: element.className || element.tagName, rect: rect.toJSON() }];
        }
        return [];
      });
      return {
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        outside,
      };
    }, safeViewport);
    expect(layout.viewportWidth).toBe(390);
    expect(layout.viewportHeight).toBe(844);
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.bodyWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.outside).toEqual([]);

    await page.evaluate(() => {
      const controller = (window as unknown as { __atlasDebug: AtlasDebug }).__atlasDebug.controller;
      controller.seek(controller.duration);
    });
    await page.getByText("事件列表", { exact: true }).click();
    const details = page.locator(".event-atlas-data");
    await expect(details).toHaveAttribute("open", "");
    const startEvent = page.getByRole("button", { name: "Start", exact: true });
    await expect(startEvent).toBeVisible();
    await startEvent.click();

    const card = page.getByRole("complementary", { name: "事件详情" });
    await expect(card).toBeVisible();
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error("Expected event card bounds");
    expect(box.x).toBeGreaterThanOrEqual(safeViewport.left);
    expect(box.y).toBeGreaterThanOrEqual(safeViewport.top);
    expect(box.x + box.width).toBeLessThanOrEqual(safeViewport.right);
    expect(box.y + box.height).toBeLessThanOrEqual(safeViewport.bottom);
  });
});
