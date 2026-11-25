import { describe, expect, test } from "vitest";

import { toMap, toScreen, viewFromCamera } from "./view.js";

describe("viewFromCamera", () => {
  test("converts reciprocal-scale camera state to a screen transform", () => {
    const view = viewFromCamera({ centerX: 100, centerY: 50, zoom: 0.5 }, 1000, 600);
    expect(view).toEqual({ s: 2, tx: 300, ty: 400, width: 1000, height: 600 });
  });

  test("screen and map coordinates round-trip", () => {
    const view = viewFromCamera({ centerX: 100, centerY: 50, zoom: 0.5 }, 1000, 600);
    const [sx, sy] = toScreen(view, 110, 45);
    expect(sx).toBeCloseTo(520);
    expect(sy).toBeCloseTo(310);
    const [x, y] = toMap(view, sx, sy);
    expect(x).toBeCloseTo(110);
    expect(y).toBeCloseTo(45);
  });
});
