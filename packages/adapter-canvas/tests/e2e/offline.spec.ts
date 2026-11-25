import { expect, test } from "@playwright/test";

test("pandemic demo makes no external requests and works offline after load", async ({ page, context }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && url.protocol !== "data:") external.push(request.url());
  });
  await page.goto("/examples/pandemic/?debug");
  await page.waitForFunction(() => Boolean((window as any).__atlasDebug));
  await context.setOffline(true);
  await page.evaluate(() => (window as any).__atlasDebug.controller.play());
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as any).__atlasDebug.controller.pause());
  expect(external).toEqual([]);
  await expect(page.locator("canvas")).toBeVisible();
});
