import type { AtlasProject } from "./project-schema.js";

export function minimalProject(): AtlasProject {
  return {
    id: "minimal",
    version: 1,
    title: "Minimal atlas",
    time: { start: "2020-01-01", end: "2020-12-31" },
    map: {
      bbox: [70, 15, 140, 55],
      projection: "equirectangular",
      basemap: { kind: "geojson", src: "basemap.geojson" },
    },
    entities: [],
    places: [],
    events: [],
    routes: [],
    regions: [],
    layers: [],
    sources: [],
  };
}
