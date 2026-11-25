import { expect, test } from "vitest";

import { partialRoute } from "./route.js";

test("partialRoute cuts a route at the current progress", () => {
  const result = partialRoute([[0, 0], [10, 0], [10, 10]], 0.75);
  expect(result.points).toEqual([[0, 0], [10, 0], [10, 5]]);
  expect(result.tip).toEqual([10, 5]);
  expect(result.direction).toEqual([0, 10]);
});

test("partialRoute accepts projected time points and clamps progress", () => {
  const points = [{ time: 0, xy: [0, 0] as [number, number] }, { time: 10, xy: [10, 0] as [number, number] }];
  expect(partialRoute(points, -1)).toEqual({ points: [[0, 0], [0, 0]], tip: [0, 0], direction: [10, 0] });
  expect(partialRoute(points, 2)).toEqual({ points: [[0, 0], [10, 0]], tip: [10, 0], direction: [10, 0] });
});

test("partialRoute handles empty and single-point routes", () => {
  expect(partialRoute([], 0.5)).toEqual({ points: [], tip: [0, 0], direction: [1, 0] });
  expect(partialRoute([[3, 4]], 0.5)).toEqual({ points: [[3, 4]], tip: [3, 4], direction: [1, 0] });
});
