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

describe("camera transitions", () => {
  test("a non-finite duration completes immediately at the target", () => {
    const move = createCameraMove(from, to, Number.NaN);
    expect(move.duration).toBe(0);

    const result = advanceCameraMove(move, 1 / 60);
    expect(result.camera).toEqual(to);
    expect(result.done).toBe(true);
  });

  test("a negative elapsed behaves like zero on the first step", () => {
    const move = { ...createCameraMove(from, to, 1), elapsed: -5 };
    const result = advanceCameraMove(move, 0);
    expect(result.move.elapsed).toBe(0);
    expect(result.camera).toEqual(from);
    expect(result.done).toBe(false);
  });

  test("reduced motion returns a terminal move that stays on target", () => {
    const move = createCameraMove(from, to, 1);
    const reduced = advanceCameraMove(move, 1 / 60, true);
    expect(reduced.move.elapsed).toBe(reduced.move.duration);
    expect(reduced.camera).toEqual(to);
    expect(reduced.done).toBe(true);

    // Advancing the returned move without the flag must not snap back to `from`.
    const after = advanceCameraMove(reduced.move, 1 / 60);
    expect(after.camera).toEqual(to);
    expect(after.move.elapsed).toBe(after.move.duration);
    expect(after.done).toBe(true);
  });

  test("a mid-transition step lands strictly between and progresses monotonically", () => {
    const move = createCameraMove(from, to, 1);
    const first = advanceCameraMove(move, 0.25);
    expect(first.camera.centerX).toBeGreaterThan(from.centerX);
    expect(first.camera.centerX).toBeLessThan(to.centerX);
    expect(first.done).toBe(false);

    const second = advanceCameraMove(first.move, 0.25);
    expect(second.camera.centerX).toBeGreaterThan(first.camera.centerX);
    expect(second.camera.centerX).toBeLessThan(to.centerX);
    expect(second.move.elapsed).toBeGreaterThan(first.move.elapsed);
  });

  test("advancing does not mutate the input move", () => {
    const move = createCameraMove(from, to, 1);
    const snapshot = structuredClone(move);
    const result = advanceCameraMove(move, 0.5);
    expect(move).toEqual(snapshot);
    expect(result.move).not.toBe(move);
  });
});

describe("camera degenerate input", () => {
  // A zero-span (single point) or inverted bbox has no extent, so the fitted
  // scale collapses to the 1e-9 span floor and zoom becomes ~1e-12. Because
  // `zoom` is `1 / s` (map units per screen pixel), a *larger* value means
  // zoomed farther out, so ~1e-12 is the opposite of "zoomed all the way out":
  // it is an absurdly deep zoom-in. This is pinned rather than clamped because
  // any sane clamp is a policy (how close may a point be inspected?) that
  // belongs to the renderer, not to headless camera math. Center stays correct
  // in both cases because it is a plain midpoint.
  test("a single-point bbox yields a finite near-zero zoom", () => {
    const camera = targetCamera([100, 30, 100, 30], [0, 0, 1000, 600]);
    expect(camera.centerX).toBe(100);
    expect(camera.centerY).toBe(30);
    expect(Number.isFinite(camera.zoom)).toBe(true);
    expect(camera.zoom).toBeGreaterThan(0);
    expect(camera.zoom).toBeLessThan(1e-9);
  });

  test("an inverted bbox keeps its midpoint and yields a near-zero zoom", () => {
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
