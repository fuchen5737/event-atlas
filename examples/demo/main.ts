/// <reference types="vite/client" />

import { createAtlas } from "@event-atlas/adapter-canvas";
import type { AtlasProject } from "@event-atlas/schema";
import "@event-atlas/adapter-canvas/style.css";
import project from "./data/project.json";
import basemapUrl from "./data/basemap.geojson?url";

const app = document.querySelector<HTMLElement>("#app")!;
const demoProject = {
  ...project,
  map: {
    ...project.map,
    basemap: {
      ...project.map.basemap,
      src: basemapUrl,
    },
  },
} as AtlasProject;
const atlas = createAtlas(app, { project: demoProject, reduceMotion: true });
await atlas.ready;
