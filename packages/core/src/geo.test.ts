import { describe, expect, test } from "vitest";

import type { AtlasProject, Geometry } from "@event-atlas/schema";

import { fitBBox, geometryBBox, placeBBox, projectBBox, projectPoint, unprojectPoint, type BBox } from "./geo.js";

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

  test("equirectangular is the identity map in degrees", () => {
    // Absolute, not round-trip: a fall-through that sent equirectangular through
    // another branch would still round-trip but would not reproduce this pair.
    expect(projectPoint(equirectangular, 116.4, 39.9)).toEqual([116.4, 39.9]);
  });

  test("mercator round-trips a mid-latitude point", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "mercator" };
    const [x, y] = projectPoint(map, 121.5, 31.2);
    const [lon, lat] = unprojectPoint(map, x, y);
    expect(lon).toBeCloseTo(121.5);
    expect(lat).toBeCloseTo(31.2);
  });

  test("mercator maps a mid-latitude point to its absolute y", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "mercator" };
    const [x, y] = projectPoint(map, 121.5, 31.2);
    expect(x).toBeCloseTo(121.5, 10);
    // y = ln(tan(pi/4 + lat/2)) * 180/pi with lat = 31.2 deg:
    //   ln(tan(45 deg + 15.6 deg)) = 0.5736272... -> 32.86711297554795.
    // An identity projection would return 31.2 here, and a y-axis flip or a
    // degree/radian slip would miss by a wide margin.
    expect(y).toBeCloseTo(32.86711297554795, 10);
  });

  test("albers round-trips a point inside the bbox", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "albers" };
    const [x, y] = projectPoint(map, 110, 35);
    const [lon, lat] = unprojectPoint(map, x, y);
    expect(lon).toBeCloseTo(110);
    expect(lat).toBeCloseTo(35);
  });

  test("albers uses the default central meridian and standard parallels", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "albers" };
    const [x, y] = projectPoint(map, 110, 35);
    // Defaults lon0 = 105, lat0 = 35, lat1 = 25, lat2 = 47, which give
    // n = 0.576985..., rho0 = 1.394..., and a 5-degree offset from the central
    // meridian. Any other lon0 (0, or 110 itself) or an identity short-circuit
    // moves x by ~0.07 or more, far beyond the 1e-10 tolerance.
    expect(x).toBeCloseTo(0.07017469262684053, 10);
    expect(y).toBeCloseTo(0.0017670747667968278, 10);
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
    // Both spans are 10, inner box is 800x480, so the height limits the scale:
    // s = 480 / 10 = 48. Centering on (105, 35) gives
    //   tx = 500 - 105 * 48 = -4540, ty = 300 + 35 * 48 = 1980.
    expect(view.s).toBeCloseTo(48, 10);
    expect(view.tx).toBeCloseTo(-4540, 10);
    expect(view.ty).toBeCloseTo(1980, 10);
    // Screen y = ty - y * s, so the northern edge (lat 40) sits at 60 and the
    // southern edge (lat 30) at 540: north is up, and 10% of 600 px is left as
    // margin at the top and bottom (60 px each).
    expect(view.ty - 40 * view.s).toBeCloseTo(60, 10);
    expect(view.ty - 30 * view.s).toBeCloseTo(540, 10);
  });

  test("padding shrinks the fitted scale", () => {
    // Without padding the same bbox fills the full height: s = 600 / 10 = 60.
    // This is what distinguishes a real padding computation from one that
    // ignores its fourth argument.
    const padded = fitBBox([100, 30, 110, 40], 1000, 600, 0.1);
    const unpadded = fitBBox([100, 30, 110, 40], 1000, 600, 0);
    expect(unpadded.s).toBeCloseTo(60, 10);
    expect(padded.s).not.toBeCloseTo(unpadded.s, 10);
    expect(padded.s).toBeLessThan(unpadded.s);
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

describe("projectBBox", () => {
  const corners: [number, number][] = [
    [70, 15],
    [140, 15],
    [70, 55],
    [140, 55],
  ];

  function assertContainsCorners(map: AtlasProject["map"], bbox: BBox) {
    for (const [lon, lat] of corners) {
      const [x, y] = projectPoint(map, lon, lat);
      expect(x).toBeGreaterThanOrEqual(bbox[0] - 1e-9);
      expect(x).toBeLessThanOrEqual(bbox[2] + 1e-9);
      expect(y).toBeGreaterThanOrEqual(bbox[1] - 1e-9);
      expect(y).toBeLessThanOrEqual(bbox[3] + 1e-9);
    }
  }

  test("is the identity in projected units under equirectangular", () => {
    const bbox = projectBBox(equirectangular, [70, 15, 140, 55]);
    expect(bbox[0]).toBeCloseTo(70, 12);
    expect(bbox[1]).toBeCloseTo(15, 12);
    expect(bbox[2]).toBeCloseTo(140, 12);
    expect(bbox[3]).toBeCloseTo(55, 12);
  });

  test("contains every projected corner under mercator", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "mercator" };
    const bbox = projectBBox(map, [70, 15, 140, 55]);
    assertContainsCorners(map, bbox);
    // The latitude span is stretched by the projection, so the projected box is
    // taller than the degree span and not simply [70, 15, 140, 55].
    expect(bbox[3] - bbox[1]).toBeGreaterThan(40);
  });

  test("contains every projected corner under albers", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "albers" };
    const bbox = projectBBox(map, [70, 15, 140, 55]);
    assertContainsCorners(map, bbox);
    // Albers rotates the graticule, so the union of the four projected corners
    // must be wider than the two projected meridians alone.
    const [left] = projectPoint(map, 70, 15);
    const [right] = projectPoint(map, 140, 55);
    expect(bbox[0]).toBeLessThanOrEqual(Math.min(left, right));
    expect(bbox[2]).toBeGreaterThanOrEqual(Math.max(left, right));
  });

  test("a degenerate bbox projects to a point", () => {
    const map: AtlasProject["map"] = { ...equirectangular, projection: "mercator" };
    const bbox = projectBBox(map, [116.4, 39.9, 116.4, 39.9]);
    const [x, y] = projectPoint(map, 116.4, 39.9);
    expect(bbox).toEqual([x, y, x, y]);
  });
});
