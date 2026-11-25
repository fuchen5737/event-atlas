import { describe, expect, test } from "vitest";

import { PointerTracker } from "./pointer.js";

describe("PointerTracker", () => {
  test("treats a five-pixel gesture as a click", () => {
    const tracker = new PointerTracker();
    tracker.start(1, 10, 10);
    tracker.move(1, 13, 14);

    expect(tracker.end(1, 13, 14)).toEqual({ id: 1, x: 13, y: 14, distance: 5 });
  });

  test("accumulates a normal drag", () => {
    const tracker = new PointerTracker();
    tracker.start(1, 0, 0);
    tracker.move(1, 100, 0);

    expect(tracker.end(1, 100, 0)).toEqual({ id: 1, x: 100, y: 0, distance: 100 });
  });

  test("keeps travel accumulated when a drag returns to its origin", () => {
    const tracker = new PointerTracker();
    tracker.start(1, 0, 0);
    tracker.move(1, 100, 0);
    tracker.move(1, 0, 0);

    expect(tracker.end(1, 0, 0)).toEqual({ id: 1, x: 0, y: 0, distance: 200 });
  });
});
