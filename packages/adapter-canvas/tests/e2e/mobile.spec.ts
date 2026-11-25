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

test.describe("390x844 mobile viewport", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("layout, event list, and event card remain within the viewport", async ({ page }) => {
    await page.goto("/examples/demo/?debug");
    await page.waitForFunction(() => Boolean((window as unknown as { __atlasDebug?: unknown }).__atlasDebug));
    await expect(page.locator("canvas")).toBeVisible();

    const layout = await page.evaluate(() => {
      const selectors = ".event-atlas-controls, .event-atlas-controls button, .event-atlas-controls input";
      const outside = [...document.querySelectorAll(selectors)].flatMap((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight) {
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
    });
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
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
  });
});
