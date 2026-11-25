import { expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";

import { layerCacheKey } from "./layer-cache.js";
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
  expect(a).not.toBe(b);
  expect(a).not.toBe(c);
  expect(a).not.toBe(d);
});
