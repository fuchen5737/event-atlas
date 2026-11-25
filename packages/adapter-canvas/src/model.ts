import { parseTime, projectBBox, projectPoint, type BBox } from "@event-atlas/core";
import type { AtlasEvent, AtlasProject, Geometry, RegionSeries, Route } from "@event-atlas/schema";

import type { BasemapAsset } from "./assets.js";

export type PathFactory = () => Path2D;

export interface ProjectedPlace {
  id: string;
  name: string;
  point?: [number, number];
  bbox?: BBox;
  path?: Path2D;
}

export interface ProjectedEvent {
  id: string;
  event: AtlasEvent;
  point?: [number, number];
  bbox?: BBox;
  path?: Path2D;
}

export interface ProjectedRoute {
  id: string;
  route: Route;
  points: Array<{ time: number; xy: [number, number] }>;
  path: Path2D;
}

export interface ProjectedRegion {
  id: string;
  series: RegionSeries;
  stateTimes: number[];
  bbox?: BBox;
  path?: Path2D;
}

export interface RenderModel {
  project: AtlasProject;
  places: Map<string, ProjectedPlace>;
  events: Map<string, ProjectedEvent>;
  routes: Map<string, ProjectedRoute>;
  regions: Map<string, ProjectedRegion>;
  basemapPaths: Path2D[];
  raster?: HTMLImageElement;
  rasterBBox?: BBox;
}

function projectCoordinate(project: AtlasProject, coords: unknown): [number, number] {
  if (!Array.isArray(coords) || coords.length < 2
    || typeof coords[0] !== "number" || !Number.isFinite(coords[0])
    || typeof coords[1] !== "number" || !Number.isFinite(coords[1])) {
    throw new Error("Geometry coordinates must contain finite longitude and latitude pairs");
  }
  const xy = projectPoint(project.map, coords[0], coords[1]);
  if (!Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) {
    throw new Error(`Projected coordinate must be finite: ${coords[0]}, ${coords[1]}`);
  }
  return xy;
}

interface ProjectedGeometry {
  path: Path2D;
  point?: [number, number];
  bbox?: BBox;
}

function projectGeometry(geometry: Geometry, project: AtlasProject, createPath: PathFactory): ProjectedGeometry {
  const path = createPath();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let point: [number, number] | undefined;
  const include = (x: number, y: number): void => {
    point ??= [x, y];
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  const addGeometry = (current: Geometry): void => {
    if (current.type === "GeometryCollection") {
      for (const child of ((current as { geometries?: Geometry[] }).geometries ?? [])) addGeometry(child);
      return;
    }
    const addPoint = (coords: unknown): void => {
      const [x, y] = projectCoordinate(project, coords);
      path.moveTo(x, y);
      include(x, y);
    };
    const addLine = (coords: unknown, close = false): void => {
      const points = coords as Array<[number, number]>;
      points.forEach(([lon, lat], index) => {
        const [x, y] = projectCoordinate(project, [lon, lat]);
        if (index === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
        include(x, y);
      });
      if (close) path.closePath();
    };
    if (current.type === "Point") addPoint(current.coordinates);
    else if (current.type === "MultiPoint") {
      for (const coords of current.coordinates as Array<[number, number]>) addPoint(coords);
    } else if (current.type === "LineString") addLine(current.coordinates);
    else if (current.type === "MultiLineString") {
      for (const coords of current.coordinates as Array<Array<[number, number]>>) addLine(coords);
    } else if (current.type === "Polygon") {
      for (const ring of current.coordinates as Array<Array<[number, number]>>) addLine(ring, true);
    } else if (current.type === "MultiPolygon") {
      for (const polygon of current.coordinates as Array<Array<Array<[number, number]>>>) {
        for (const ring of polygon) addLine(ring, true);
      }
    }
  };

  addGeometry(geometry);
  return {
    path,
    point,
    bbox: minX === Infinity ? undefined : [minX, minY, maxX, maxY],
  };
}

function pointBBox(point: [number, number]): BBox {
  return [point[0], point[1], point[0], point[1]];
}

function assertFiniteBBox(bbox: BBox): BBox {
  if (!bbox.every(Number.isFinite)) throw new Error("Raster basemap bbox must contain finite coordinates");
  return bbox;
}

export function buildRenderModel(
  project: AtlasProject,
  basemap: BasemapAsset,
  createPath: PathFactory = () => new Path2D(),
): RenderModel {
  const places = new Map<string, ProjectedPlace>();
  const events = new Map<string, ProjectedEvent>();
  const routes = new Map<string, ProjectedRoute>();
  const regions = new Map<string, ProjectedRegion>();
  const basemapPaths: Path2D[] = [];

  for (const place of project.places) {
    let point = place.coords ? projectCoordinate(project, place.coords) : undefined;
    let bbox = point ? pointBBox(point) : undefined;
    let path: Path2D | undefined;
    if (place.geometry) {
      const projected = projectGeometry(place.geometry, project, createPath);
      point ??= projected.point;
      bbox = projected.bbox ?? bbox;
      path = projected.path;
    }
    places.set(place.id, { id: place.id, name: place.name, point, bbox, path });
  }

  for (const event of project.events) {
    let point: [number, number] | undefined;
    let bbox: BBox | undefined;
    let path: Path2D | undefined;
    if (event.geometry) {
      const projected = projectGeometry(event.geometry, project, createPath);
      point = projected.point;
      bbox = projected.bbox;
      path = projected.path;
    }
    const place = event.placeId ? places.get(event.placeId) : undefined;
    point ??= place?.point;
    bbox ??= place?.bbox;
    events.set(event.id, { id: event.id, event, point, bbox, path });
  }

  for (const route of project.routes) {
    const points = route.points.map((routePoint) => ({
      time: parseTime(routePoint.time),
      xy: projectCoordinate(project, routePoint.coords),
    }));
    const path = createPath();
    points.forEach(({ xy: [x, y] }, index) => {
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    routes.set(route.id, { id: route.id, route, points, path });
  }

  for (const series of project.regions) {
    const stateTimes = series.states.map((state) => parseTime(state.time));
    let bbox: BBox | undefined;
    let path: Path2D | undefined;
    if (series.geometry) {
      const projected = projectGeometry(series.geometry, project, createPath);
      bbox = projected.bbox;
      path = projected.path;
    } else {
      const place = series.placeId ? places.get(series.placeId) : undefined;
      bbox = place?.bbox;
      path = place?.path;
    }
    regions.set(series.id, { id: series.id, series, stateTimes, bbox, path });
  }

  if (basemap.kind === "geojson") {
    for (const feature of basemap.data.features) {
      if (!feature.geometry || typeof feature.geometry !== "object") continue;
      const geometry = feature.geometry as Geometry;
      if (typeof geometry.type !== "string") continue;
      basemapPaths.push(projectGeometry(geometry, project, createPath).path);
    }
  }

  const model: RenderModel = { project, places, events, routes, regions, basemapPaths };
  if (basemap.kind === "raster") {
    model.raster = basemap.image;
    model.rasterBBox = assertFiniteBBox(projectBBox(project.map, basemap.bbox));
  }
  return model;
}
