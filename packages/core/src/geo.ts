import type { AtlasProject, Geometry, Place } from "@event-atlas/schema";

export type BBox = [number, number, number, number];

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function albersConstants(params: Record<string, number> = {}) {
  const lon0 = (params.lon0 ?? 105) * D2R;
  const lat0 = (params.lat0 ?? 35) * D2R;
  const lat1 = (params.lat1 ?? 25) * D2R;
  const lat2 = (params.lat2 ?? 47) * D2R;
  const n = (Math.sin(lat1) + Math.sin(lat2)) / 2;
  const c = Math.cos(lat1) ** 2 + 2 * n * Math.sin(lat1);
  const rho0 = Math.sqrt(c - 2 * n * Math.sin(lat0)) / n;
  return { lon0, n, c, rho0 };
}

export function projectPoint(map: AtlasProject["map"], lon: number, lat: number): [number, number] {
  if (map.projection === "equirectangular") return [lon, lat];
  if (map.projection === "mercator") {
    return [lon, Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2)) * R2D];
  }
  const { lon0, n, c, rho0 } = albersConstants(map.projectionParams);
  const theta = n * (lon * D2R - lon0);
  const rho = Math.sqrt(Math.max(c - 2 * n * Math.sin(lat * D2R), 0)) / n;
  return [rho * Math.sin(theta), rho0 - rho * Math.cos(theta)];
}

export function unprojectPoint(map: AtlasProject["map"], x: number, y: number): [number, number] {
  if (map.projection === "equirectangular") return [x, y];
  if (map.projection === "mercator") {
    return [x, (2 * Math.atan(Math.exp(y * D2R)) - Math.PI / 2) * R2D];
  }
  const { lon0, n, c, rho0 } = albersConstants(map.projectionParams);
  const dy = rho0 - y;
  const rho = Math.sqrt(x * x + dy * dy);
  const theta = Math.atan2(x, dy);
  const phi = Math.asin((c - (rho * n) ** 2) / (2 * n));
  return [(theta / n + lon0) * R2D, phi * R2D];
}

function visitCoords(value: unknown, visit: (lon: number, lat: number) => void): void {
  if (!Array.isArray(value)) return;
  if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
    visit(value[0], value[1]);
    return;
  }
  for (const child of value) visitCoords(child, visit);
}

export function geometryBBox(geometry: Geometry | undefined): BBox | null {
  if (!geometry) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  visitCoords(geometry.coordinates, (lon, lat) => {
    minX = Math.min(minX, lon);
    minY = Math.min(minY, lat);
    maxX = Math.max(maxX, lon);
    maxY = Math.max(maxY, lat);
  });
  return minX === Infinity ? null : [minX, minY, maxX, maxY];
}

export function placeBBox(place: Place | undefined): BBox | null {
  if (!place) return null;
  const fromGeometry = geometryBBox(place.geometry);
  if (fromGeometry) return fromGeometry;
  if (!place.coords) return null;
  const [lon, lat] = place.coords;
  return [lon, lat, lon, lat];
}

/**
 * Projects a geographic lon/lat bbox into the map's projected units.
 *
 * A projected bbox is not the projection of two opposite corners: mercator
 * stretches latitude and albers rotates the graticule, so the projected shape
 * is not axis-aligned. All four geographic corners are projected and the union
 * is taken, which is the smallest axis-aligned box that contains every
 * projected corner.
 *
 * Scene cameras (`NarrativeScene.camera`) and authored `story.scenes[].camera`
 * are geographic, but `targetCamera`/`fitBBox` frame in projected units, so a
 * renderer must run the scene camera through `projectBBox` before framing it.
 */
export function projectBBox(map: AtlasProject["map"], bbox: BBox): BBox {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const corners = [
    projectPoint(map, minLon, minLat),
    projectPoint(map, maxLon, minLat),
    projectPoint(map, minLon, maxLat),
    projectPoint(map, maxLon, maxLat),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX, maxY];
}

export function fitBBox(bbox: BBox, width: number, height: number, padding = 0.08) {
  const [minX, minY, maxX, maxY] = bbox;
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const innerW = Math.max(1, width * (1 - padding * 2));
  const innerH = Math.max(1, height * (1 - padding * 2));
  const s = Math.min(innerW / spanX, innerH / spanY);
  const tx = width / 2 - ((minX + maxX) / 2) * s;
  const ty = height / 2 + ((minY + maxY) / 2) * s;
  return { s, tx, ty };
}
