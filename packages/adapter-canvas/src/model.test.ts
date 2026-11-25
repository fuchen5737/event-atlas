import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { buildRenderModel } from "./model.js";

class TestPath {
  commands: Array<[string, ...number[]]> = [];
  moveTo(x: number, y: number) { this.commands.push(["moveTo", x, y]); }
  lineTo(x: number, y: number) { this.commands.push(["lineTo", x, y]); }
  closePath() { this.commands.push(["closePath"]); }
}

const basemap = { kind: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };

describe("buildRenderModel", () => {
  test("projects places, events, routes and regions once", () => {
    const project = minimalProject();
    project.map.projection = "equirectangular";
    project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
    project.events.push({ id: "evt", time: "2020-01-01", placeId: "beijing", type: "outbreak", title: "First case" });
    project.routes.push({
      id: "route",
      mode: "arrow",
      points: [
        { time: "2020-01-01", coords: [116.4, 39.9] },
        { time: "2020-02-01", coords: [121.5, 31.2] },
      ],
    });
    project.regions.push({
      id: "region",
      geometry: { type: "Polygon", coordinates: [[[110, 30], [120, 30], [120, 40], [110, 40], [110, 30]]] },
      scale: { type: "categorical", stops: [{ value: "low", color: "#00ff00" }] },
      states: [{ time: "2020-01-01", value: "low" }],
    });
    const model = buildRenderModel(project, basemap, () => new TestPath() as unknown as Path2D);
    expect(model.places.get("beijing")?.point).toEqual([116.4, 39.9]);
    expect(model.events.get("evt")?.point).toEqual([116.4, 39.9]);
    expect(model.routes.get("route")?.points.map((point) => point.xy)).toEqual([[116.4, 39.9], [121.5, 31.2]]);
    expect(model.regions.get("region")?.path).toBeInstanceOf(TestPath);
  });

  test("walks every geometry type and derives a finite projected bbox", () => {
    const project = minimalProject();
    const geometry = {
      type: "GeometryCollection",
      coordinates: [],
      geometries: [
        { type: "Point", coordinates: [1, 2] },
        { type: "MultiPoint", coordinates: [[3, 4], [5, 6]] },
        { type: "LineString", coordinates: [[7, 8], [9, 10]] },
        { type: "MultiLineString", coordinates: [[[11, 12], [13, 14]], [[15, 16], [17, 18]]] },
        { type: "Polygon", coordinates: [[[20, 21], [22, 23], [24, 25], [20, 21]]] },
        { type: "MultiPolygon", coordinates: [[[[30, 31], [32, 33], [30, 31]]]] },
      ],
    };
    project.places.push({ id: "geometry", name: "Geometry", geometry });
    const model = buildRenderModel(project, basemap, () => new TestPath() as unknown as Path2D);
    const place = model.places.get("geometry");
    expect(place?.point).toEqual([1, 2]);
    expect(place?.bbox).toEqual([1, 2, 32, 33]);
    expect((place?.path as unknown as TestPath).commands).toEqual([
      ["moveTo", 1, 2],
      ["moveTo", 3, 4], ["moveTo", 5, 6],
      ["moveTo", 7, 8], ["lineTo", 9, 10],
      ["moveTo", 11, 12], ["lineTo", 13, 14],
      ["moveTo", 15, 16], ["lineTo", 17, 18],
      ["moveTo", 20, 21], ["lineTo", 22, 23], ["lineTo", 24, 25], ["lineTo", 20, 21], ["closePath"],
      ["moveTo", 30, 31], ["lineTo", 32, 33], ["lineTo", 30, 31], ["closePath"],
    ]);
  });

  test("pre-parses route and state times while retaining source objects", () => {
    const project = minimalProject();
    const event = { id: "evt", time: "2020-01-01", type: "outbreak", title: "First case" };
    const route = {
      id: "route",
      mode: "line" as const,
      points: [
        { time: "1970-01-01", coords: [0, 0] as [number, number] },
        { time: "1970-01-01T00:00:01Z", coords: [1, 1] as [number, number] },
      ],
    };
    const series = {
      id: "region",
      geometry: { type: "Point", coordinates: [2, 2] },
      scale: { type: "categorical" as const, stops: [{ value: "low", color: "#00ff00" }] },
      states: [
        { time: "1970-01-01", value: "low" },
        { time: "1970-01-01T00:00:01Z", value: "medium" },
        { time: "1970-01-01T00:01:00Z", value: "high" },
      ],
    };
    project.events.push(event);
    project.routes.push(route);
    project.regions.push(series);
    const model = buildRenderModel(project, basemap, () => new TestPath() as unknown as Path2D);
    expect(model.project).toBe(project);
    expect(model.events.get("evt")?.event).toBe(event);
    expect(model.routes.get("route")?.route).toBe(route);
    expect(model.routes.get("route")?.points.map((point) => point.time)).toEqual([0, 1000]);
    expect(model.regions.get("region")?.series).toBe(series);
    expect(model.regions.get("region")?.stateTimes).toEqual([0, 1000, 60000]);
    expect(series.states.map((state) => state.time)).toEqual([
      "1970-01-01",
      "1970-01-01T00:00:01Z",
      "1970-01-01T00:01:00Z",
    ]);
    series.states[0]!.time = "invalid";
    expect(() => buildRenderModel(project, basemap, () => new TestPath() as unknown as Path2D)).toThrow(/Invalid project time/);
  });

  test("projects GeoJSON basemap features and carries raster placement", () => {
    const project = minimalProject();
    const geoJsonBasemap = {
      kind: "geojson" as const,
      data: {
        type: "FeatureCollection" as const,
        features: [{ type: "Feature" as const, properties: null, geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] } }],
      },
    };
    const geoJsonModel = buildRenderModel(project, geoJsonBasemap, () => new TestPath() as unknown as Path2D);
    expect(geoJsonModel.basemapPaths).toHaveLength(1);
    expect((geoJsonModel.basemapPaths[0] as unknown as TestPath).commands).toEqual([["moveTo", 0, 0], ["lineTo", 1, 1]]);

    const image = {} as HTMLImageElement;
    const bbox: [number, number, number, number] = [0, 0, 10, 20];
    const rasterModel = buildRenderModel(project, { kind: "raster", image, bbox });
    expect(rasterModel.raster).toBe(image);
    expect(rasterModel.rasterBBox).toEqual(bbox);
    expect(rasterModel.basemapPaths).toEqual([]);
  });

  test.each([
    { projection: "mercator" as const, expected: [70, 15.174343033465991, 140, 66.13276848995453] },
    { projection: "albers" as const, expected: [-0.6014028629815785, -0.24076407464227478, 0.6014028629815782, 0.41317975610891844] },
  ])("projects geographic raster bboxes under $projection", ({ projection, expected }) => {
    const project = minimalProject();
    project.map.projection = projection;
    const image = {} as HTMLImageElement;
    const model = buildRenderModel(project, { kind: "raster", image, bbox: [70, 15, 140, 55] });
    expected.forEach((coordinate, index) => expect(model.rasterBBox?.[index]).toBeCloseTo(coordinate, 10));
  });

  test("rejects coordinates whose projection is not finite", () => {
    const project = minimalProject();
    project.map.projection = "mercator";
    project.routes.push({
      id: "route",
      mode: "line",
      points: [
        { time: "2020-01-01", coords: [0, 0] },
        { time: "2020-01-02", coords: [0, -90] },
      ],
    });
    expect(() => buildRenderModel(project, basemap, () => new TestPath() as unknown as Path2D)).toThrow(/finite/);
  });
});
