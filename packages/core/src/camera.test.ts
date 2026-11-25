import { describe, expect, test } from "vitest";

import { advanceCameraMove, createCameraMove, targetCamera } from "./camera.js";

const from = { centerX: 0, centerY: 0, zoom: 1 };
const to = { centerX: 10, centerY: 20, zoom: 3 };

describe("camera", () => {
  test("centers a target bbox", () => {
    const camera = targetCamera([100, 30, 110, 40], [0, 0, 1000, 600]);
    expect(camera.centerX).toBe(105);
    expect(camera.centerY).toBe(35);
    expect(camera.zoom).toBeGreaterThan(0);
  });

  test("reaches the target in bounded time", () => {
    const move = createCameraMove(from, to, 1);
    const start = advanceCameraMove(move, 0);
    expect(start.camera).toEqual(from);
    expect(start.done).toBe(false);

    const end = advanceCameraMove({ ...move, elapsed: 0.5 }, 0.5);
    expect(end.camera).toEqual(to);
    expect(end.done).toBe(true);
  });

  test("clamps overshoot and supports reduced motion", () => {
    const move = createCameraMove(from, to, 1);
    const end = advanceCameraMove(move, 3);
    expect(end.move.elapsed).toBe(1);
    expect(end.camera).toEqual(to);

    const reduced = advanceCameraMove(move, 1 / 60, true);
    expect(reduced.camera).toEqual(to);
    expect(reduced.done).toBe(true);
  });
});

describe("camera degenerate input", () => {
  // A zero-span (single point) or inverted bbox has no extent, so the fitted
  // scale collapses to the 1e-9 span floor and zoom becomes ~1e-12: finite, but
  // effectively zoomed all the way out. This is pinned rather than clamped
  // because any sane clamp is a policy (how close may a point be inspected?)
  // that belongs to the renderer, not to headless camera math. Center stays
  // correct in both cases because it is a plain midpoint.
  test("a single-point bbox yields a finite collapsed zoom", () => {
    const camera = targetCamera([100, 30, 100, 30], [0, 0, 1000, 600]);
    expect(camera.centerX).toBe(100);
    expect(camera.centerY).toBe(30);
    expect(Number.isFinite(camera.zoom)).toBe(true);
    expect(camera.zoom).toBeGreaterThan(0);
    expect(camera.zoom).toBeLessThan(1e-9);
  });

  test("an inverted bbox keeps its midpoint and collapses the zoom", () => {
    const camera = targetCamera([110, 40, 100, 30], [0, 0, 1000, 600]);
    expect(camera.centerX).toBe(105);
    expect(camera.centerY).toBe(35);
    expect(Number.isFinite(camera.zoom)).toBe(true);
    expect(camera.zoom).toBeGreaterThan(0);
    expect(camera.zoom).toBeLessThan(1e-9);
  });

  test("a zero-size viewport still fits with a unit floor", () => {
    // The viewport span is floored at 1px so the fit never divides by zero.
    const camera = targetCamera([100, 30, 110, 40], [0, 0, 0, 0]);
    expect(Number.isFinite(camera.zoom)).toBe(true);
    expect(camera.zoom).toBeGreaterThan(0);
  });
});
