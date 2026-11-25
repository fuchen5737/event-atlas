import { expect, test } from "vitest";

import { layoutLabels } from "./labels.js";

test("layoutLabels flips and skips collisions", () => {
  const result = layoutLabels([
    { x: 100, y: 100, text: "A", width: 20, height: 14 },
    { x: 105, y: 102, text: "B", width: 20, height: 14 },
  ], [[78, 95, 20, 14]], 10);
  expect(result).toHaveLength(1);
  expect(result[0]?.text).toBe("A");
});

test("layoutLabels flips a label to the left when its right placement collides", () => {
  const result = layoutLabels([
    { x: 100, y: 50, text: "A", width: 20, height: 14 },
    { x: 105, y: 102, text: "B", width: 20, height: 14 },
  ], [[112, 95, 20, 14]], 10);
  expect(result).toHaveLength(2);
  expect(result[1]).toMatchObject({ text: "B", drawX: 78, align: "right" });
});

test("layoutLabels flips a label inside the viewport near its right edge", () => {
  const result = layoutLabels([
    { x: 995, y: 100, text: "Edge", width: 40, height: 14 },
  ], [], 10, [0, 0, 1000, 600]);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ text: "Edge", drawX: 948, align: "right" });
});

test("layoutLabels skips a label when neither placement fits the viewport", () => {
  const result = layoutLabels([
    { x: 500, y: 100, text: "Too wide", width: 1100, height: 14 },
  ], [], 10, [0, 0, 1000, 600]);
  expect(result).toEqual([]);
});
