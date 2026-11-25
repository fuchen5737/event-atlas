import { afterEach, expect, test, vi } from "vitest";

import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";

import { LayerCache, layerCacheKey } from "./layer-cache.js";
import { DEFAULT_THEME } from "./theme.js";
import { viewFromCamera } from "./view.js";

test("layer cache key changes with camera, regions and layers", () => {
  const project = minimalProject();
  project.layers.push({ id: "points", kind: "points", from: "events" });
  project.regions.push({
    id: "region",
    scale: { type: "sequential", stops: [{ value: 0, color: "#000000" }, { value: 1, color: "#ffffff" }] },
    states: [{ time: "2020-01-01", value: 0 }, { time: "2020-06-01", value: 1 }],
  });
  const controller = createController(project);
  const frame = controller.frame;
  const view = viewFromCamera({ centerX: 105, centerY: 35, zoom: 0.1 }, 1000, 600);
  const a = layerCacheKey(view, frame, DEFAULT_THEME, frame.layerIds);
  const b = layerCacheKey({ ...view, tx: view.tx + 1 }, frame, DEFAULT_THEME, frame.layerIds);
  const c = layerCacheKey(view, frame, DEFAULT_THEME, []);
  const changedRegions = {
    ...frame,
    map: {
      ...frame.map,
      regions: frame.map.regions.map((region) => ({ ...region, value: 1 })),
    },
  };
  const d = layerCacheKey(view, changedRegions, DEFAULT_THEME, frame.layerIds);
  const changedEntity = {
    ...frame,
    map: { ...frame.map, regions: frame.map.regions.map((region) => ({ ...region, entityId: "org" })) },
  };
  const changedLabel = {
    ...frame,
    map: { ...frame.map, regions: frame.map.regions.map((region) => ({ ...region, label: "Current owner" })) },
  };
  const e = layerCacheKey(view, changedEntity, DEFAULT_THEME, frame.layerIds);
  const f = layerCacheKey(view, changedLabel, DEFAULT_THEME, frame.layerIds);
  expect(a).not.toBe(b);
  expect(a).not.toBe(c);
  expect(a).not.toBe(d);
  expect(a).not.toBe(e);
  expect(a).not.toBe(f);
});

afterEach(() => vi.unstubAllGlobals());

test.each([
  { label: "width", width: 200, height: 100, dpr: 1 },
  { label: "height", width: 100, height: 200, dpr: 1 },
  { label: "DPR", width: 100, height: 100, dpr: 2 },
])("rebuilds a cached layer when its $label changes", ({ width, height, dpr }) => {
  const context = { setTransform: vi.fn(), clearRect: vi.fn() };
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => context) };
  vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
  const draw = vi.fn();
  const cache = new LayerCache();

  expect(cache.get("same-key", 100, 100, 1, draw)).toBe(canvas);
  expect(cache.get("same-key", 100, 100, 1, draw)).toBe(canvas);
  expect(draw).toHaveBeenCalledTimes(1);

  expect(cache.get("same-key", width, height, dpr, draw)).toBe(canvas);
  expect(draw).toHaveBeenCalledTimes(2);
  expect(canvas.width).toBe(Math.max(1, Math.round(width * dpr)));
  expect(canvas.height).toBe(Math.max(1, Math.round(height * dpr)));
  expect(context.setTransform).toHaveBeenLastCalledWith(dpr, 0, 0, dpr, 0, 0);
});
