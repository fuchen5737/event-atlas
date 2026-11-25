import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { cameraForProject, panCamera, zoomCamera } from "./camera.js";

describe("adapter camera", () => {
  test("fits the whole project bbox", () => {
    const camera = cameraForProject(minimalProject(), 1000, 600);
    expect(camera.centerX).toBe(105);
    expect(camera.centerY).toBe(35);
    expect(camera.zoom).toBeCloseTo(1 / 12);
  });

  test("pans in map units and zooms around the fitted scale", () => {
    const camera = { centerX: 100, centerY: 50, zoom: 0.5 };
    expect(panCamera(camera, 10, 5)).toEqual({ centerX: 95, centerY: 52.5, zoom: 0.5 });
    const zoomableCamera = { ...camera, zoom: 0.3 };
    expect(zoomCamera(zoomableCamera, 100, 0.1).zoom).toBeCloseTo(0.3 * Math.exp(0.1));
    expect(zoomCamera(zoomableCamera, -10000, 0.1).zoom).toBeCloseTo(0.025);
    expect(zoomCamera(zoomableCamera, 10000, 0.1).zoom).toBeCloseTo(0.4);
  });
});
