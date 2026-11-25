import { describe, expect, test } from "vitest";

import type { AtlasProject, Geometry } from "@event-atlas/schema";

import { fitBBox, geometryBBox, placeBBox, projectPoint, unprojectPoint } from "./geo.js";

const equirectangular: AtlasProject["map"] = {
  bbox: [70, 15, 140, 55],
  projection: "equirectangular",
  basemap: { kind: "geojson", src: "basemap.geojson" },
};

describe("projection", () => {
  test("equirectangular round-trips longitude and latitude", () => {
    const [x, y] = projectPoint(equirectangular, 116.4, 39.9);
    expect(x).toBeCloseTo(116.4);
    expect(y).toBeCloseTo(39.9);
    const [lon, lat] = unprojectPoint(equirectangular, x, y);
    expect(lon).toBeCloseTo(116.4);
    expect(lat).toBeCloseTo(39.9);
  });

  test("mercator round-trips a mid-latitude point", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "mercator" };
    const [x, y] = projectPoint(map, 121.5, 31.2);
    const [lon, lat] = unprojectPoint(map, x, y);
    expect(lon).toBeCloseTo(121.5);
    expect(lat).toBeCloseTo(31.2);
  });

  test("albers round-trips a point inside the bbox", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "albers" };
    const [x, y] = projectPoint(map, 110, 35);
    const [lon, lat] = unprojectPoint(map, x, y);
    expect(lon).toBeCloseTo(110);
    expect(lat).toBeCloseTo(35);
  });
});

describe("bbox helpers", () => {
  test("computes a polygon bbox", () => {
    const geometry: Geometry = {
      type: "Polygon",
      coordinates: [[[100, 30], [110, 30], [110, 40], [100, 40], [100, 30]]],
    };
    expect(geometryBBox(geometry)).toEqual([100, 30, 110, 40]);
  });

  test("fits a bbox with padding and keeps y pointing up", () => {
    const view = fitBBox([100, 30, 110, 40], 1000, 600, 0.1);
    expect(view.s).toBeGreaterThan(0);
    // Screen y grows downward, so the northern edge (lat 40) must map above the
    // southern edge (lat 30). The brief's assertion had the operands swapped:
    // (ty - 30s) - (ty - 40s) = 10s > 0, so it can never hold.
    expect(view.ty - 40 * view.s).toBeLessThan(view.ty - 30 * view.s);
  });

  test("albers round-trips both hemispheres of the bbox and a second latitude", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "albers" };
    const points: [number, number][] = [
      [70, 15],
      [140, 15],
      [70, 55],
      [140, 55],
      [80, 48],
      [132, 20],
    ];
    for (const [lon, lat] of points) {
      const [x, y] = projectPoint(map, lon, lat);
      const [backLon, backLat] = unprojectPoint(map, x, y);
      expect(backLon).toBeCloseTo(lon, 9);
      expect(backLat).toBeCloseTo(lat, 9);
    }
  });

  test("placeBBox prefers geometry, falls back to coords, else null", () => {
    expect(
      placeBBox({
        id: "p1",
        name: "region",
        geometry: {
          type: "Polygon",
          coordinates: [[[100, 30], [110, 30], [110, 40], [100, 30]]],
        },
        coords: [0, 0],
      }),
    ).toEqual([100, 30, 110, 40]);
    expect(placeBBox({ id: "p2", name: "point", coords: [10, 20] })).toEqual([10, 20, 10, 20]);
    expect(placeBBox({ id: "p3", name: "empty" })).toBeNull();
    expect(placeBBox(undefined)).toBeNull();
  });
});
