# Event Atlas Canvas Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@event-atlas/adapter-canvas`: an offline-first, framework-free Canvas renderer and `createAtlas(container, options)` wrapper over the completed core, with controls, accessibility, two example datasets, browser tests and release packaging.

**Architecture:** The adapter owns DOM, Canvas, local asset loading, camera presentation and input. The core remains the source of truth for time, state and narrative. Geometry is projected once into cached `Path2D` objects; the render loop draws only when playback, camera motion or a dirty flag requires it.

**Tech Stack:** TypeScript strict, Vite library build, Canvas 2D, Vitest, Playwright, npm workspaces.

**Spec:** `docs/superpowers/specs/2026-11-25-spatiotemporal-event-engine-design.md`

## Global Constraints

- Code license: Apache-2.0.
- Runtime must be fully offline after local project/assets load: no external tiles, fonts, APIs or analytics.
- ESM, TypeScript strict, Node 20.19+.
- No React/Vue requirement; `createAtlas(container, options)` is the public entry.
- Deterministic rendering: same project, time, viewport, DPR and camera produce the same canvas pixels.
- `prefers-reduced-motion` and `reduceMotion: true` snap camera transitions.
- DPR cap: 2.
- Performance target: 10,000 events, 1,000 route points, 30 region series; desktop mid-range JS draw budget <8ms/frame.
- Accessibility: keyboard controls, visible focus, ARIA live scene/time, text event list, non-color encoding.
- No visual editor, server, video export, geocoding, 3D globe or commercial map service in this plan.
- Public core contracts are fixed: `createController`, `ControllerFrame`, `projectBBox`, `targetCamera`, `createCameraMove`, `advanceCameraMove`, `CameraState`.
- Scene cameras are geographic lon/lat bboxes; project them with `projectBBox` before `targetCamera`.
- `CameraState.zoom` is `1/s` (map units per screen pixel); larger means farther out.

---

## File Structure

```text
packages/adapter-canvas/
├── package.json
├── vite.config.ts
├── LICENSE
├── NOTICE
├── src/
│   ├── index.ts
│   ├── types.ts
│   ├── view.ts
│   ├── view.test.ts
│   ├── camera.ts
│   ├── camera.test.ts
│   ├── model.ts
│   ├── model.test.ts
│   ├── assets.ts
│   ├── assets.test.ts
│   ├── theme.ts
│   ├── theme.test.ts
│   ├── route.ts
│   ├── route.test.ts
│   ├── labels.ts
│   ├── labels.test.ts
│   ├── layer-cache.ts
│   ├── layer-cache.test.ts
│   ├── renderer.ts
│   ├── renderer.test.ts
│   ├── runtime.ts
│   ├── ui.ts
│   ├── media.ts
│   ├── create-atlas.ts
│   ├── style.css
│   └── components/
│       ├── BasemapLayer.ts
│       ├── RegionLayer.ts
│       ├── RouteLayer.ts
│       ├── PointLayer.ts
│       ├── LabelLayer.ts
│       └── NarrativeOverlay.ts
├── tests/
│   └── e2e/
│       ├── atlas.spec.ts
│       ├── offline.spec.ts
│       ├── accessibility.spec.ts
│       ├── mobile.spec.ts
│       └── performance.spec.ts
examples/
├── demo/
│   ├── index.html
│   ├── main.ts
│   └── data/
│       ├── project.json
│       └── basemap.geojson
├── pandemic/
│   ├── index.html
│   ├── main.ts
│   ├── LICENSE
│   └── data/
│       ├── project.json
│       └── basemap.geojson
└── war/
    ├── index.html
    ├── main.ts
    ├── LICENSE
    └── data/
        ├── project.json
        └── basemap.geojson
playwright.config.ts
vite.config.ts
```

Root files modified across the plan: `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md`, `packages/core/src/release-packaging.test.ts`.

---

### Task 1: Scaffold the adapter and add view/camera math

**Files:**
- Create: `packages/adapter-canvas/package.json`
- Create: `packages/adapter-canvas/vite.config.ts`
- Create: `vite.config.ts`
- Create: `packages/adapter-canvas/src/view.ts`
- Test: `packages/adapter-canvas/src/view.test.ts`
- Create: `packages/adapter-canvas/src/camera.ts`
- Test: `packages/adapter-canvas/src/camera.test.ts`
- Create: `packages/adapter-canvas/src/index.ts`
- Modify: `package.json`
- Modify: `tsconfig.json`
- Modify: `vitest.config.ts`

**Interfaces:**
- Consumes: `BBox`, `CameraState`, `projectBBox`, `targetCamera`, `NarrativeScene`, `AtlasProject` from `@event-atlas/core` / `@event-atlas/schema`.
- Produces:
  - `ViewTransform = { s: number; tx: number; ty: number; width: number; height: number }`.
  - `viewFromCamera(camera: CameraState, width: number, height: number): ViewTransform`.
  - `toScreen(view: ViewTransform, x: number, y: number): [number, number]`.
  - `toMap(view: ViewTransform, sx: number, sy: number): [number, number]`.
  - `cameraForProject(project: AtlasProject, width: number, height: number): CameraState`.
  - `cameraForScene(project: AtlasProject, scene: NarrativeScene, width: number, height: number): CameraState`.
  - `panCamera(camera: CameraState, dx: number, dy: number): CameraState`.
  - `zoomCamera(camera: CameraState, deltaY: number, fitZoom: number): CameraState`.

- [ ] **Step 1: Write the failing view tests**

`packages/adapter-canvas/src/view.test.ts`:

```ts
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
    expect(sy).toBeCloseTo(410);
    const [x, y] = toMap(view, sx, sy);
    expect(x).toBeCloseTo(110);
    expect(y).toBeCloseTo(45);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/adapter-canvas/src/view.test.ts
```

Expected: FAIL because `view.ts` does not exist.

- [ ] **Step 3: Implement the view transform**

`packages/adapter-canvas/src/view.ts`:

```ts
import type { CameraState } from "@event-atlas/core";

export interface ViewTransform {
  s: number;
  tx: number;
  ty: number;
  width: number;
  height: number;
}

export function viewFromCamera(camera: CameraState, width: number, height: number): ViewTransform {
  const s = 1 / Math.max(camera.zoom, 1e-9);
  return {
    s,
    tx: width / 2 - camera.centerX * s,
    ty: height / 2 + camera.centerY * s,
    width,
    height,
  };
}

export function toScreen(view: ViewTransform, x: number, y: number): [number, number] {
  return [view.tx + x * view.s, view.ty - y * view.s];
}

export function toMap(view: ViewTransform, sx: number, sy: number): [number, number] {
  return [(sx - view.tx) / view.s, (view.ty - sy) / view.s];
}
```

- [ ] **Step 4: Write the failing adapter camera tests**

`packages/adapter-canvas/src/camera.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { cameraForProject, panCamera, zoomCamera } from "./camera.js";

describe("adapter camera", () => {
  test("fits the whole project bbox", () => {
    const camera = cameraForProject(minimalProject(), 1000, 600);
    expect(camera.centerX).toBe(105);
    expect(camera.centerY).toBe(35);
    expect(camera.zoom).toBeCloseTo(1 / 12);
  });

  test("pans in map units and zooms around the fitted scale", () => {
    const camera = { centerX: 100, centerY: 50, zoom: 0.5 };
    expect(panCamera(camera, 10, 5)).toEqual({ centerX: 95, centerY: 52.5, zoom: 0.5 });
    expect(zoomCamera(camera, 100, 0.1).zoom).toBeCloseTo(0.5 * Math.exp(0.1));
    expect(zoomCamera(camera, -10000, 0.1).zoom).toBeCloseTo(0.025);
    expect(zoomCamera(camera, 10000, 0.1).zoom).toBeCloseTo(0.4);
  });
});
```

- [ ] **Step 5: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/adapter-canvas/src/camera.test.ts
```

Expected: FAIL because `camera.ts` does not exist.

- [ ] **Step 6: Implement camera helpers**

`packages/adapter-canvas/src/camera.ts`:

```ts
import { projectBBox, targetCamera, type CameraState } from "@event-atlas/core";
import type { AtlasProject, NarrativeScene } from "@event-atlas/schema";

export function cameraForProject(project: AtlasProject, width: number, height: number): CameraState {
  return targetCamera(projectBBox(project.map, project.map.bbox), [0, 0, width, height]);
}

export function cameraForScene(project: AtlasProject, scene: NarrativeScene, width: number, height: number): CameraState {
  return targetCamera(projectBBox(project.map, scene.camera), [0, 0, width, height]);
}

export function panCamera(camera: CameraState, dx: number, dy: number): CameraState {
  const s = 1 / Math.max(camera.zoom, 1e-9);
  return { ...camera, centerX: camera.centerX - dx / s, centerY: camera.centerY + dy / s };
}

export function zoomCamera(camera: CameraState, deltaY: number, fitZoom: number): CameraState {
  const min = Math.max(1e-6, fitZoom * 0.25);
  const max = Math.max(min, fitZoom * 4);
  const zoom = camera.zoom * Math.exp(deltaY * 0.001);
  return { ...camera, zoom: Math.min(max, Math.max(min, zoom)) };
}
```

- [ ] **Step 7: Add package/build wiring**

`packages/adapter-canvas/package.json`:

```json
{
  "name": "@event-atlas/adapter-canvas",
  "version": "0.1.0",
  "license": "Apache-2.0",
  "engines": { "node": ">=20.19" },
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist", "LICENSE", "NOTICE"],
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./style.css": "./dist/style.css"
  },
  "scripts": {
    "build": "vite build",
    "prepack": "npm run build"
  },
  "dependencies": {
    "@event-atlas/core": "0.1.0",
    "@event-atlas/schema": "0.1.0"
  }
}
```

`packages/adapter-canvas/vite.config.ts`:

```ts
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: "src/index.ts",
      formats: ["es"],
      fileName: "index",
      cssFileName: "style",
    },
    rollupOptions: {
      external: ["@event-atlas/core", "@event-atlas/schema"],
    },
  },
});
```

Root `vite.config.ts` aliases workspace packages to source so examples run before a package build:

```ts
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@event-atlas\/adapter-canvas\/style\.css$/, replacement: src("./packages/adapter-canvas/src/style.css") },
      { find: /^@event-atlas\/adapter-canvas$/, replacement: src("./packages/adapter-canvas/src/index.ts") },
      { find: /^@event-atlas\/core$/, replacement: src("./packages/core/src/index.ts") },
      { find: /^@event-atlas\/schema$/, replacement: src("./packages/schema/src/index.ts") },
    ],
  },
});
```

Add to root `package.json` scripts:

```json
"build": "npm run build -w @event-atlas/schema && npm run build -w @event-atlas/core && npm run build -w @event-atlas/adapter-canvas",
"dev": "vite --host 127.0.0.1",
"test:e2e": "playwright test"
```

Add root dev dependencies:

```bash
npm install -D vite @playwright/test
```

Add to `tsconfig.json` compiler options:

```json
"resolveJsonModule": true
```

Change `include` to:

```json
"include": ["packages/**/*.ts", "examples/**/*.ts", "vitest.config.ts", "playwright.config.ts"]
```

Add to `tsconfig.json` paths:

```json
"@event-atlas/adapter-canvas": ["packages/adapter-canvas/src/index.ts"]
```

Add to `vitest.config.ts` aliases:

```ts
"@event-atlas/adapter-canvas": fileURLToPath(new URL("./packages/adapter-canvas/src/index.ts", import.meta.url)),
```

`packages/adapter-canvas/src/index.ts` temporarily exports the helper APIs; Task 6 replaces it with the public package entry.

- [ ] **Step 8: Run tests, typecheck and build**

Run:

```bash
npm test -- packages/adapter-canvas/src/view.test.ts packages/adapter-canvas/src/camera.test.ts
npm run typecheck
npm run build
```

Expected: 4 tests pass; typecheck exits 0; adapter emits `dist/index.js`, `dist/index.d.ts`, and `dist/style.css` once a CSS import exists in Task 5. Until then Vite may omit CSS, which is acceptable for this task.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts vite.config.ts packages/adapter-canvas
git commit -m "feat: scaffold canvas adapter and camera transforms"
```

---

### Task 2: Build the projected render model and offline asset loader

**Files:**
- Create: `packages/adapter-canvas/src/model.ts`
- Test: `packages/adapter-canvas/src/model.test.ts`
- Create: `packages/adapter-canvas/src/assets.ts`
- Test: `packages/adapter-canvas/src/assets.test.ts`
- Modify: `packages/adapter-canvas/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject`, `Geometry`, `projectPoint`, `parseTime`, `BBox`.
- Produces:
  - `PathFactory = () => Path2D`.
  - `ProjectedPlace`, `ProjectedEvent`, `ProjectedRoute`, `ProjectedRegion`, `RenderModel`.
  - `buildRenderModel(project: AtlasProject, basemap: BasemapAsset, createPath?: PathFactory): RenderModel`.
  - `BasemapAsset`, `GeoJsonFeatureCollection`, `loadBasemap(ref, fetchImpl?)`, `loadMedia(ref)`, `assertLocalAsset(src)`.

- [ ] **Step 1: Write the failing asset tests**

`packages/adapter-canvas/src/assets.test.ts`:

```ts
import { describe, expect, test, vi } from "vitest";

import { assertLocalAsset, loadBasemap } from "./assets.js";

describe("offline assets", () => {
  test("accepts relative and data URLs but rejects remote URLs", () => {
    expect(() => assertLocalAsset("data/basemap.geojson")).not.toThrow();
    expect(() => assertLocalAsset("../assets/map.geojson")).not.toThrow();
    expect(() => assertLocalAsset("data:image/png;base64,AA==")).not.toThrow();
    expect(() => assertLocalAsset("https://example.com/map.geojson")).toThrow(/local/);
    expect(() => assertLocalAsset("//example.com/map.geojson")).toThrow(/local/);
  });

  test("loads a local GeoJSON basemap", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ type: "FeatureCollection", features: [] })));
    const result = await loadBasemap({ kind: "geojson", src: "data/map.geojson" }, fetchImpl);
    expect(result.kind).toBe("geojson");
    expect(fetchImpl).toHaveBeenCalledWith("data/map.geojson");
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/adapter-canvas/src/assets.test.ts
```

Expected: FAIL because `assets.ts` does not exist.

- [ ] **Step 3: Implement the asset loader**

`packages/adapter-canvas/src/assets.ts`:

```ts
import type { BasemapRef, BBox, MediaRef } from "@event-atlas/schema";

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; properties?: Record<string, unknown> | null; geometry: unknown }>;
}

export type BasemapAsset =
  | { kind: "geojson"; data: GeoJsonFeatureCollection }
  | { kind: "raster"; image: HTMLImageElement; bbox: BBox };

export function assertLocalAsset(src: string): void {
  if (/^(?:https?:)?\/\//i.test(src)) throw new Error(`Asset must be local: ${src}`);
}

export async function loadBasemap(ref: BasemapRef, fetchImpl: typeof fetch = fetch): Promise<BasemapAsset> {
  assertLocalAsset(ref.src);
  if (ref.kind === "geojson") {
    const response = await fetchImpl(ref.src);
    if (!response.ok) throw new Error(`Failed to load basemap ${ref.src}: ${response.status}`);
    return { kind: "geojson", data: await response.json() as GeoJsonFeatureCollection };
  }
  if (!ref.bbox) throw new Error("Raster basemap requires map.basemap.bbox");
  const image = new Image();
  image.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`Failed to load raster basemap ${ref.src}`));
    image.src = ref.src;
  });
  return { kind: "raster", image, bbox: ref.bbox };
}

export async function loadMedia(ref: MediaRef): Promise<HTMLImageElement | HTMLVideoElement> {
  assertLocalAsset(ref.src);
  if (ref.type === "image") {
    const image = new Image();
    image.alt = ref.alt ?? "";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`Failed to load image ${ref.src}`));
      image.src = ref.src;
    });
    return image;
  }
  const video = document.createElement("video");
  video.preload = "metadata";
  video.controls = true;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`Failed to load video ${ref.src}`));
    video.src = ref.src;
  });
  return video;
}
```

- [ ] **Step 4: Write the failing render-model tests**

`packages/adapter-canvas/src/model.test.ts`:

```ts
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
});
```

- [ ] **Step 5: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/adapter-canvas/src/model.test.ts
```

Expected: FAIL because `model.ts` does not exist.

- [ ] **Step 6: Implement the render model**

`packages/adapter-canvas/src/model.ts` must:

- project every coordinate with `projectPoint(project.map, lon, lat)`;
- build one `Path2D` per place geometry, event geometry, route and region;
- support Point, LineString, Polygon, MultiPoint, MultiLineString, MultiPolygon and GeometryCollection;
- pre-parse all route/state times with `parseTime`;
- keep source objects by id for filters and labels;
- return a `RenderModel` with `project`, `places`, `events`, `routes`, `regions`, `basemapPaths`, `raster`, and `rasterBBox`.

Required public shapes:

```ts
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
```

Use this geometry walker as the authoritative implementation:

```ts
function addGeometry(path: Path2D, geometry: Geometry, project: AtlasProject): void {
  if (geometry.type === "GeometryCollection") {
    for (const child of ((geometry as { geometries?: Geometry[] }).geometries ?? [])) addGeometry(path, child, project);
    return;
  }
  const point = (coords: unknown): void => {
    const [lon, lat] = coords as [number, number];
    const [x, y] = projectPoint(project.map, lon, lat);
    path.moveTo(x, y);
  };
  const line = (coords: unknown, close = false): void => {
    const points = coords as Array<[number, number]>;
    points.forEach(([lon, lat], index) => {
      const [x, y] = projectPoint(project.map, lon, lat);
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    if (close) path.closePath();
  };
  if (geometry.type === "Point") point(geometry.coordinates);
  else if (geometry.type === "MultiPoint") {
    for (const coords of geometry.coordinates as Array<[number, number]>) point(coords);
  } else if (geometry.type === "LineString") line(geometry.coordinates);
  else if (geometry.type === "MultiLineString") {
    for (const coords of geometry.coordinates as Array<Array<[number, number]>>) line(coords);
  } else if (geometry.type === "Polygon") {
    for (const ring of geometry.coordinates as Array<Array<[number, number]>>) line(ring, true);
  } else if (geometry.type === "MultiPolygon") {
    for (const polygon of geometry.coordinates as Array<Array<Array<[number, number]>>>) {
      for (const ring of polygon) line(ring, true);
    }
  }
}
```

- [ ] **Step 7: Export the new APIs and run tests**

Add to `packages/adapter-canvas/src/index.ts`:

```ts
export { buildRenderModel, type RenderModel } from "./model.js";
export { assertLocalAsset, loadBasemap, loadMedia, type BasemapAsset } from "./assets.js";
```

Run:

```bash
npm test -- packages/adapter-canvas/src/assets.test.ts packages/adapter-canvas/src/model.test.ts
npm run typecheck
npm run build
```

Expected: 3 tests pass; typecheck/build exit 0.

- [ ] **Step 8: Commit**

```bash
git add packages/adapter-canvas/src/model.ts packages/adapter-canvas/src/model.test.ts packages/adapter-canvas/src/assets.ts packages/adapter-canvas/src/assets.test.ts packages/adapter-canvas/src/index.ts
git commit -m "feat: add projected render model and offline assets"
```

### Task 3: Implement theme, route/label helpers and Canvas layers

**Files:**
- Create: `packages/adapter-canvas/src/theme.ts`
- Test: `packages/adapter-canvas/src/theme.test.ts`
- Create: `packages/adapter-canvas/src/route.ts`
- Test: `packages/adapter-canvas/src/route.test.ts`
- Create: `packages/adapter-canvas/src/labels.ts`
- Test: `packages/adapter-canvas/src/labels.test.ts`
- Create: `packages/adapter-canvas/src/components/BasemapLayer.ts`
- Create: `packages/adapter-canvas/src/components/RegionLayer.ts`
- Create: `packages/adapter-canvas/src/components/RouteLayer.ts`
- Create: `packages/adapter-canvas/src/components/PointLayer.ts`
- Create: `packages/adapter-canvas/src/components/LabelLayer.ts`
- Create: `packages/adapter-canvas/src/components/NarrativeOverlay.ts`
- Create: `packages/adapter-canvas/src/renderer.ts`
- Test: `packages/adapter-canvas/src/renderer.test.ts`
- Modify: `packages/adapter-canvas/src/index.ts`

**Interfaces:**
- Consumes: `ControllerFrame`, `RenderModel`, `ViewTransform`, `RegionSeries`, `Route`, `AtlasEvent`, `Layer`.
- Produces:
  - `AtlasTheme`, `DEFAULT_THEME`, `resolveTheme`, `colorForValue`.
  - `partialRoute(points, progress): { points: Array<[number, number]>; tip: [number, number]; direction: [number, number] }`.
  - `LabelCandidate`, `layoutLabels(candidates, reserved, maxLabels)`.
  - `drawStatic(ctx, frame, model, view, theme)` and `drawDynamic(ctx, frame, model, view, theme)`.
  - `drawFrame(ctx, frame, model, view, theme)`.

- [ ] **Step 1: Write failing theme tests**

`packages/adapter-canvas/src/theme.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { colorForValue, resolveTheme } from "./theme.js";

describe("theme", () => {
  test("merges partial themes with defaults", () => {
    const theme = resolveTheme({ accent: "#123456" });
    expect(theme.accent).toBe("#123456");
    expect(theme.text).toBeTruthy();
  });

  test("resolves categorical and sequential region colors", () => {
    const categorical = {
      type: "categorical" as const,
      stops: [{ value: "low", color: "#00ff00" }, { value: "high", color: "#ff0000" }],
    };
    expect(colorForValue(categorical, "high")).toBe("#ff0000");
    const sequential = {
      type: "sequential" as const,
      stops: [{ value: 0, color: "#000000" }, { value: 10, color: "#ffffff" }],
    };
    expect(colorForValue(sequential, 5)).toBe("#808080");
    expect(colorForValue(sequential, -1)).toBe("#000000");
    expect(colorForValue(sequential, 11)).toBe("#ffffff");
  });
});
```

- [ ] **Step 2: Implement theme and color scales**

`packages/adapter-canvas/src/theme.ts`:

```ts
import type { RegionSeries } from "@event-atlas/schema";

export interface AtlasTheme {
  background: string;
  sea: string;
  land: string;
  border: string;
  coast: string;
  text: string;
  muted: string;
  accent: string;
  panel: string;
  font: string;
  regionOpacity: number;
}

export const DEFAULT_THEME: AtlasTheme = {
  background: "#05090d",
  sea: "#071019",
  land: "#18232d",
  border: "rgba(170,190,205,0.28)",
  coast: "rgba(205,220,232,0.55)",
  text: "#eef3f6",
  muted: "rgba(205,220,232,0.62)",
  accent: "#e8b45c",
  panel: "rgba(4,9,14,0.82)",
  font: '"Songti SC","Source Han Serif SC",serif',
  regionOpacity: 0.82,
};

export function resolveTheme(partial: Partial<AtlasTheme> = {}): AtlasTheme {
  return { ...DEFAULT_THEME, ...partial };
}

function hex(value: string): [number, number, number] {
  const clean = value.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

export function colorForValue(series: RegionSeries, value: string | number): string {
  if (series.scale.type === "categorical") {
    return series.scale.stops.find((stop) => String(stop.value) === String(value))?.color ?? series.scale.stops[0]?.color ?? "#888888";
  }
  const stops = [...series.scale.stops].sort((a, b) => Number(a.value) - Number(b.value));
  const n = Number(value);
  if (n <= Number(stops[0]?.value ?? 0)) return stops[0]?.color ?? "#888888";
  if (n >= Number(stops.at(-1)?.value ?? 1)) return stops.at(-1)?.color ?? "#888888";
  const index = stops.findIndex((stop) => Number(stop.value) >= n);
  const left = stops[index - 1]!;
  const right = stops[index]!;
  const t = (n - Number(left.value)) / (Number(right.value) - Number(left.value));
  const a = hex(left.color);
  const b = hex(right.color);
  return toHex(a.map((channel, i) => channel + (b[i]! - channel) * t) as [number, number, number]);
}
```

- [ ] **Step 3: Write failing route and label tests**

`packages/adapter-canvas/src/route.test.ts`:

```ts
import { expect, test } from "vitest";

import { partialRoute } from "./route.js";

test("partialRoute cuts a route at the current progress", () => {
  const result = partialRoute([[0, 0], [10, 0], [10, 10]], 0.75);
  expect(result.points).toEqual([[0, 0], [10, 0], [10, 5]]);
  expect(result.tip).toEqual([10, 5]);
  expect(result.direction).toEqual([0, 1]);
});
```

`packages/adapter-canvas/src/labels.test.ts`:

```ts
import { expect, test } from "vitest";

import { layoutLabels } from "./labels.js";

test("layoutLabels flips and skips collisions", () => {
  const result = layoutLabels([
    { x: 100, y: 100, text: "A", width: 20, height: 14 },
    { x: 105, y: 102, text: "B", width: 20, height: 14 },
  ], [], 10);
  expect(result).toHaveLength(1);
  expect(result[0]?.text).toBe("A");
});
```

- [ ] **Step 4: Implement route and label helpers**

`packages/adapter-canvas/src/route.ts`:

```ts
export interface RoutePoint {
  time: number;
  xy: [number, number];
}

export function partialRoute(points: RoutePoint[], progress: number) {
  if (!points.length) return { points: [] as Array<[number, number]>, tip: [0, 0] as [number, number], direction: [1, 0] as [number, number] };
  const p = Math.min(1, Math.max(0, progress));
  const scaled = p * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(scaled));
  const fraction = points.length === 1 ? 1 : scaled - index;
  const start = points[index]!;
  const end = points[index + 1] ?? start;
  const tip: [number, number] = [
    start.xy[0] + (end.xy[0] - start.xy[0]) * fraction,
    start.xy[1] + (end.xy[1] - start.xy[1]) * fraction,
  ];
  const direction: [number, number] = [end.xy[0] - start.xy[0], end.xy[1] - start.xy[1]];
  return { points: [...points.slice(0, index + 1).map((point) => point.xy), tip], tip, direction };
}
```

`packages/adapter-canvas/src/labels.ts`:

```ts
export interface LabelCandidate {
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
}

export interface PlacedLabel extends LabelCandidate {
  drawX: number;
  drawY: number;
  align: CanvasTextAlign;
}

function hits(x: number, y: number, width: number, height: number, used: number[][]): boolean {
  return used.some(([rx, ry, rw, rh]) => x < rx + rw && x + width > rx && y < ry + rh && y + height > ry);
}

export function layoutLabels(candidates: LabelCandidate[], reserved: number[][], maxLabels: number): PlacedLabel[] {
  const used = reserved.map((rect) => [...rect]);
  const placed: PlacedLabel[] = [];
  for (const label of candidates) {
    if (placed.length >= maxLabels) break;
    const right = { x: label.x + 7, y: label.y - label.height / 2, width: label.width, height: label.height };
    const left = { x: label.x - 7 - label.width, y: right.y, width: label.width, height: label.height };
    if (!hits(right.x, right.y, right.width, right.height, used)) {
      placed.push({ ...label, drawX: right.x, drawY: label.y, align: "left" });
      used.push([right.x, right.y, right.width, right.height]);
    } else if (!hits(left.x, left.y, left.width, left.height, used)) {
      placed.push({ ...label, drawX: left.x, drawY: label.y, align: "right" });
      used.push([left.x, left.y, left.width, left.height]);
    }
  }
  return placed;
}
```

- [ ] **Step 5: Implement the six Canvas components**

All map layers draw in projected map coordinates under the transform installed by `renderer.ts`. Constant screen sizes divide by `view.s`.

`components/BasemapLayer.ts`:

```ts
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export function drawBasemap(ctx: CanvasRenderingContext2D, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.fillStyle = theme.sea;
  ctx.fillRect(0, 0, view.width, view.height);
  if (model.raster && model.rasterBBox) {
    const [minX, minY, maxX, maxY] = model.rasterBBox;
    ctx.globalAlpha = 0.45;
    ctx.drawImage(model.raster, minX, minY, maxX - minX, maxY - minY);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = theme.land;
  for (const path of model.basemapPaths) ctx.fill(path, "evenodd");
  ctx.strokeStyle = theme.coast;
  ctx.lineWidth = 1 / view.s;
  for (const path of model.basemapPaths) ctx.stroke(path);
}
```

`components/RegionLayer.ts`:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { colorForValue, type AtlasTheme } from "../theme.js";

export function drawRegions(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  ctx.save();
  ctx.globalAlpha = style?.opacity ?? theme.regionOpacity;
  for (const state of frame.map.regions) {
    const region = model.regions.get(state.series.id);
    if (!region?.path) continue;
    ctx.fillStyle = colorForValue(state.series, state.value);
    ctx.fill(region.path, "evenodd");
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 0.8 / view.s;
    ctx.stroke(region.path);
  }
  ctx.restore();
}
```

`components/RouteLayer.ts`:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { partialRoute } from "../route.js";
import type { AtlasTheme } from "../theme.js";

export function drawRoutes(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, layerStyle?: LayerStyle): void {
  for (const state of frame.map.routes) {
    const route = model.routes.get(state.route.id);
    if (!route) continue;
    const clipped = partialRoute(route.points, state.progress);
    if (clipped.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = state.route.style?.color ?? layerStyle?.color ?? theme.accent;
    ctx.globalAlpha = state.route.style?.opacity ?? layerStyle?.opacity ?? 0.9;
    ctx.lineWidth = (state.route.style?.width ?? layerStyle?.width ?? 2) / view.s;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash((state.route.style?.dash ?? layerStyle?.dash ?? (state.route.mode === "flow" ? [5, 4] : [])).map((v) => v / view.s));
    ctx.beginPath();
    clipped.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);
    if (state.route.mode === "arrow") {
      const len = Math.hypot(...clipped.direction) || 1;
      const ux = clipped.direction[0] / len;
      const uy = clipped.direction[1] / len;
      const head = 9 / view.s;
      ctx.fillStyle = state.route.style?.color ?? layerStyle?.color ?? theme.accent;
      ctx.beginPath();
      ctx.moveTo(...clipped.tip);
      ctx.lineTo(clipped.tip[0] - ux * head - uy * head * 0.45, clipped.tip[1] - uy * head + ux * head * 0.45);
      ctx.lineTo(clipped.tip[0] - ux * head + uy * head * 0.45, clipped.tip[1] - uy * head - ux * head * 0.45);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
```

`components/PointLayer.ts` groups visible points by color and size, culls off-screen points, and draws one batched path per group:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export function drawPoints(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  const groups = new Map<string, { color: string; points: Array<[number, number, number]> }>();
  for (const event of frame.map.events) {
    const projected = model.events.get(event.id);
    if (!projected?.point) continue;
    const [x, y] = projected.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < -20 || sy < -20 || sx > view.width + 20 || sy > view.height + 20) continue;
    const radius = Math.max(2.2, Math.min(7, (style?.size ?? 2.2) + (event.magnitude ?? 0) * 0.35)) / view.s;
    const color = style?.color ?? theme.accent;
    const key = `${color}|${radius}`;
    const group = groups.get(key) ?? { color, points: [] };
    group.points.push([x, y, radius]);
    groups.set(key, group);
  }
  ctx.strokeStyle = theme.background;
  ctx.lineWidth = 1 / view.s;
  for (const { color, points } of groups.values()) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, y, radius] of points) {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
  }
}
```

`components/LabelLayer.ts` measures text in screen space, calls `layoutLabels`, and draws at most 80 labels with a dark stroke:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { layoutLabels } from "../labels.js";
import type { AtlasTheme } from "../theme.js";

export function drawLabels(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.save();
  ctx.font = `500 12px ${theme.font}`;
  ctx.textBaseline = "middle";
  const candidates = frame.map.events.slice(-200).flatMap((event) => {
    const projected = model.events.get(event.id);
    if (!projected?.point) return [];
    const [x, y] = projected.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < 0 || sy < 0 || sx > view.width || sy > view.height) return [];
    return [{ x: sx, y: sy, text: event.title, width: ctx.measureText(event.title).width, height: 14 }];
  });
  for (const label of layoutLabels(candidates, [[0, 0, view.width * 0.28, view.height * 0.25], [view.width * 0.72, 0, view.width * 0.28, view.height]], 80)) {
    ctx.textAlign = label.align;
    ctx.strokeStyle = theme.background;
    ctx.lineWidth = 3;
    ctx.strokeText(label.text, label.drawX, label.drawY);
    ctx.fillStyle = theme.text;
    ctx.fillText(label.text, label.drawX, label.drawY);
  }
  ctx.restore();
}
```

`components/NarrativeOverlay.ts` draws a bottom gradient, chapter title, subtitle, caption and formatted project date. It must draw `frame.scene.caption` exactly once:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const char of Array.from(text)) {
    if (line && ctx.measureText(line + char).width > maxWidth) {
      lines.push(line);
      line = char;
    } else line += char;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawNarrativeOverlay(ctx: CanvasRenderingContext2D, frame: ControllerFrame, view: ViewTransform, theme: AtlasTheme): void {
  const gradient = ctx.createLinearGradient(0, view.height * 0.7, 0, view.height);
  gradient.addColorStop(0, "rgba(3,7,11,0)");
  gradient.addColorStop(1, theme.panel);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, view.height * 0.7, view.width, view.height * 0.3);
  ctx.save();
  ctx.fillStyle = theme.accent;
  ctx.font = `600 12px ${theme.font}`;
  ctx.fillText(frame.scene.title ?? "Event Atlas", 24, view.height - 92);
  ctx.fillStyle = theme.text;
  ctx.font = `600 20px ${theme.font}`;
  const caption = frame.scene.caption ?? "";
  wrap(ctx, caption, view.width - 48).slice(0, 2).forEach((line, i) => ctx.fillText(line, 24, view.height - 64 + i * 26));
  ctx.fillStyle = theme.muted;
  ctx.font = `400 11px ${theme.font}`;
  ctx.fillText(new Date(frame.projectTime).toISOString().slice(0, 10), 24, view.height - 18);
  ctx.restore();
}
```

- [ ] **Step 6: Implement the renderer and layer filtering**

`packages/adapter-canvas/src/renderer.ts`:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { AtlasEvent, Layer } from "@event-atlas/schema";
import type { RenderModel } from "./model.js";
import type { ViewTransform } from "./view.js";
import type { AtlasTheme } from "./theme.js";
import { drawBasemap } from "./components/BasemapLayer.js";
import { drawRegions } from "./components/RegionLayer.js";
import { drawRoutes } from "./components/RouteLayer.js";
import { drawPoints } from "./components/PointLayer.js";
import { drawLabels } from "./components/LabelLayer.js";
import { drawNarrativeOverlay } from "./components/NarrativeOverlay.js";

function allows(layer: Layer, item: { type?: string; entityIds?: string[]; tags?: string[]; entityId?: string }): boolean {
  const filter = layer.filter;
  if (!filter) return true;
  if (filter.types && (!item.type || !filter.types.includes(item.type))) return false;
  if (filter.entityIds) {
    const ids = item.entityIds ?? (item.entityId ? [item.entityId] : []);
    if (!ids.some((id) => filter.entityIds!.includes(id))) return false;
  }
  if (filter.tags && (!item.tags || !filter.tags.some((tag) => filter.tags!.includes(tag)))) return false;
  return true;
}

function layersFor(frame: ControllerFrame, model: RenderModel, kind: Layer["kind"]): Layer[] {
  return model.project.layers.filter((layer) => layer.kind === kind && frame.layerIds.includes(layer.id) && layer.visible !== false);
}

function filterFrame(frame: ControllerFrame, model: RenderModel): ControllerFrame {
  const pointLayers = layersFor(frame, model, "points");
  const routeLayers = layersFor(frame, model, "routes");
  const regionLayers = layersFor(frame, model, "regions");
  return {
    ...frame,
    map: {
      ...frame.map,
      events: frame.map.events.filter((event) => pointLayers.some((layer) => allows(layer, event))),
      routes: frame.map.routes.filter((state) => routeLayers.some((layer) => allows(layer, state.route))),
      regions: frame.map.regions.filter((state) => regionLayers.some((layer) => allows(layer, { entityId: state.entityId }))),
    },
  };
}

export function drawStatic(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  const visible = filterFrame(frame, model);
  ctx.save();
  ctx.transform(view.s, 0, 0, -view.s, view.tx, view.ty);
  drawBasemap(ctx, model, view, theme);
  drawRegions(ctx, visible, model, view, theme, layersFor(frame, model, "regions")[0]?.style);
  ctx.restore();
}

export function drawDynamic(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  const visible = filterFrame(frame, model);
  ctx.save();
  ctx.transform(view.s, 0, 0, -view.s, view.tx, view.ty);
  if (layersFor(frame, model, "routes").length) drawRoutes(ctx, visible, model, view, theme, layersFor(frame, model, "routes")[0]?.style);
  if (layersFor(frame, model, "points").length) drawPoints(ctx, visible, model, view, theme, layersFor(frame, model, "points")[0]?.style);
  ctx.restore();
  drawLabels(ctx, visible, model, view, theme);
  drawNarrativeOverlay(ctx, visible, view, theme);
}

export function drawFrame(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.clearRect(0, 0, view.width, view.height);
  drawStatic(ctx, frame, model, view, theme);
  drawDynamic(ctx, frame, model, view, theme);
}
```

- [ ] **Step 7: Write a renderer regression test**

`packages/adapter-canvas/src/renderer.test.ts`:

```ts
import { expect, test } from "vitest";
import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";
import type { RenderModel } from "./model.js";
import { drawDynamic, drawFrame, drawStatic } from "./renderer.js";
import { DEFAULT_THEME } from "./theme.js";
import { viewFromCamera } from "./view.js";

function recordingContext() {
  const texts: string[] = [];
  const gradient = { addColorStop() {} };
  const target = {
    fillText(text: string) { texts.push(text); },
    measureText(text: string) { return { width: text.length * 10 }; },
    createLinearGradient() { return gradient; },
  };
  return { ctx: new Proxy(target, { get: (obj, key) => obj[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D, texts };
}

test("renderer draws the scene caption exactly once", () => {
  const project = minimalProject();
  project.story = { scenes: [{ id: "one", from: "2020-02-01", to: "2020-03-01", title: "Chapter", caption: "唯一字幕" }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const view = viewFromCamera({ centerX: 105, centerY: 35, zoom: 0.1 }, 1000, 600);
  const { ctx, texts } = recordingContext();
  drawFrame(ctx, controller.frame, model, view, DEFAULT_THEME);
  expect(texts.filter((text) => text === "唯一字幕")).toHaveLength(1);
  expect(() => drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME)).not.toThrow();
  expect(() => drawDynamic(ctx, controller.frame, model, view, DEFAULT_THEME)).not.toThrow();
});
```

- [ ] **Step 8: Export and verify**

Add to `packages/adapter-canvas/src/index.ts`:

```ts
export { DEFAULT_THEME, resolveTheme, colorForValue, type AtlasTheme } from "./theme.js";
export { drawFrame, drawStatic, drawDynamic } from "./renderer.js";
```

Run:

```bash
npm test -- packages/adapter-canvas/src/theme.test.ts packages/adapter-canvas/src/route.test.ts packages/adapter-canvas/src/labels.test.ts packages/adapter-canvas/src/renderer.test.ts
npm run typecheck
npm run build
```

Expected: all new tests pass; typecheck/build exit 0.

- [ ] **Step 9: Commit**

```bash
git add packages/adapter-canvas/src/theme.ts packages/adapter-canvas/src/theme.test.ts packages/adapter-canvas/src/route.ts packages/adapter-canvas/src/route.test.ts packages/adapter-canvas/src/labels.ts packages/adapter-canvas/src/labels.test.ts packages/adapter-canvas/src/components packages/adapter-canvas/src/renderer.ts packages/adapter-canvas/src/renderer.test.ts packages/adapter-canvas/src/index.ts
git commit -m "feat: add canvas map and narrative layers"
```

---

### Task 4: Add the runtime, camera director and on-demand render loop

**Files:**
- Create: `packages/adapter-canvas/src/layer-cache.ts`
- Test: `packages/adapter-canvas/src/layer-cache.test.ts`
- Create: `packages/adapter-canvas/src/runtime.ts`
- Modify: `packages/adapter-canvas/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject`, `AtlasController`, `ControllerFrame`, `CameraState`, `createCameraMove`, `advanceCameraMove`, `loadBasemap`, `buildRenderModel`, renderer functions.
- Produces:
  - `AtlasRuntime` with `ready`, `start`, `destroy`, `play`, `pause`, `seek`, `seekProject`, `setLayers`, `setMode`, `renderOnce`, `resize`, `setFrameHandler`, `handleWheel`, `handlePointerDown`, `handlePointerMove`, `handlePointerUp`, `frame`, `duration`, `playing`, `mode`.
  - `RuntimeOptions = { project; controller; reduceMotion?; theme?; mode?; onSelect? }`.
  - `layerCacheKey(view, frame, theme, layerIds): string`.

- [ ] **Step 1: Write failing cache-key tests**

`packages/adapter-canvas/src/layer-cache.test.ts`:

```ts
import { expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";

import { layerCacheKey } from "./layer-cache.js";
import { DEFAULT_THEME } from "./theme.js";
import { viewFromCamera } from "./view.js";

test("layer cache key changes with camera, regions and layers", () => {
  const controller = createController(minimalProject());
  const frame = controller.frame;
  const view = viewFromCamera({ centerX: 105, centerY: 35, zoom: 0.1 }, 1000, 600);
  const a = layerCacheKey(view, frame, DEFAULT_THEME, frame.layerIds);
  const b = layerCacheKey({ ...view, tx: view.tx + 1 }, frame, DEFAULT_THEME, frame.layerIds);
  const c = layerCacheKey(view, frame, DEFAULT_THEME, []);
  expect(a).not.toBe(b);
  expect(a).not.toBe(c);
});
```

- [ ] **Step 2: Implement the cache key and offscreen cache**

`packages/adapter-canvas/src/layer-cache.ts`:

```ts
import type { ControllerFrame } from "@event-atlas/core";
import type { ViewTransform } from "./view.js";
import type { AtlasTheme } from "./theme.js";

export function layerCacheKey(view: ViewTransform, frame: ControllerFrame, theme: AtlasTheme, layerIds: string[]): string {
  return JSON.stringify([
    view.width,
    view.height,
    view.s,
    view.tx,
    view.ty,
    layerIds,
    theme,
    frame.map.regions.map((region) => [region.series.id, region.value]),
  ]);
}

export class LayerCache {
  private canvas: HTMLCanvasElement | null = null;
  private key = "";

  get(key: string, width: number, height: number, dpr: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    if (this.canvas && this.key === key) return this.canvas;
    const canvas = this.canvas ?? document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx);
    this.canvas = canvas;
    this.key = key;
    return canvas;
  }

  clear(): void {
    this.key = "";
  }
}
```

- [ ] **Step 3: Implement the runtime**

`packages/adapter-canvas/src/runtime.ts` must implement the following complete behavior:

```ts
export class AtlasRuntime {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly controller: AtlasController;
  private readonly project: AtlasProject;
  private readonly theme: AtlasTheme;
  private readonly container: HTMLElement;
  private readonly reduceMotion: boolean;
  private frameHandler?: (frame: ControllerFrame) => void;
  private readonly onSelect?: (event: AtlasEvent) => void;
  private model: RenderModel | null = null;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private camera: CameraState = { centerX: 0, centerY: 0, zoom: 1 };
  private cameraMove: CameraMove | null = null;
  private fitZoom = 1;
  private currentSceneId = "";
  private currentMode: "story" | "explore";
  private needsRender = true;
  private running = false;
  private destroyed = false;
  private raf = 0;
  private last = 0;
  private pointer: { id: number; x: number; y: number } | null = null;
  private readonly cache = new LayerCache();
  readonly ready: Promise<void>;

  constructor(container: HTMLElement, options: RuntimeOptions) {
    this.container = container;
    this.project = options.project;
    this.controller = options.controller;
    this.theme = options.theme ?? DEFAULT_THEME;
    this.reduceMotion = options.reduceMotion ?? false;
    this.currentMode = options.mode ?? "story";
    this.onSelect = options.onSelect;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "event-atlas-canvas";
    this.ctx = this.canvas.getContext("2d")!;
    container.append(this.canvas);
    this.ready = this.boot();
  }

  private async boot(): Promise<void> {
    const basemap = await loadBasemap(this.project.map.basemap);
    this.model = buildRenderModel(this.project, basemap);
    this.resize();
    this.controller.on("timechange", () => { this.needsRender = true; });
    this.controller.on("scenechange", (payload) => {
      this.needsRender = true;
      if (this.currentMode === "story") this.moveToScene((payload as ControllerFrame).scene);
    });
    this.snapToCurrentScene();
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.fitZoom = cameraForProject(this.project, this.width, this.height).zoom;
    if (!this.model) this.camera = cameraForProject(this.project, this.width, this.height);
    this.cache.clear();
    this.needsRender = true;
  }

  private moveToScene(scene: NarrativeScene, snap = false): void {
    const target = cameraForScene(this.project, scene, this.width, this.height);
    if (snap || this.reduceMotion) {
      this.camera = target;
      this.cameraMove = null;
    } else {
      this.cameraMove = createCameraMove(this.camera, target, 1.15);
    }
    this.needsRender = true;
  }

  private snapToCurrentScene(): void {
    this.currentSceneId = this.controller.frame.scene.id;
    this.camera = this.currentMode === "story"
      ? cameraForScene(this.project, this.controller.frame.scene, this.width, this.height)
      : cameraForProject(this.project, this.width, this.height);
    this.cameraMove = null;
    this.needsRender = true;
  }

  private render(): void {
    if (!this.model) return;
    const frame = this.controller.frame;
    const view = viewFromCamera(this.camera, this.width, this.height);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (this.cameraMove) {
      drawStatic(this.ctx, frame, this.model, view, this.theme);
    } else {
      const key = layerCacheKey(view, frame, this.theme, frame.layerIds);
      const layer = this.cache.get(key, this.width, this.height, this.dpr, (ctx) => drawStatic(ctx, frame, this.model!, view, this.theme));
      this.ctx.drawImage(layer, 0, 0, this.width, this.height);
    }
    drawDynamic(this.ctx, frame, this.model, view, this.theme);
    this.frameHandler?.(frame);
    this.needsRender = false;
  }

  private tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 0;
    this.last = now;
    const moving = this.controller.playing || !!this.cameraMove;
    if (this.controller.playing) this.controller.advance(dt);
    if (this.cameraMove) {
      const next = advanceCameraMove(this.cameraMove, dt, this.reduceMotion);
      this.cameraMove = next.done ? null : next.move;
      this.camera = next.camera;
      this.needsRender = true;
    }
    if (moving || this.needsRender) this.render();
    this.raf = requestAnimationFrame(this.tick);
  };

  setFrameHandler(handler: (frame: ControllerFrame) => void): void {
    this.frameHandler = handler;
  }

  start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  play(): void { this.controller.play(); this.needsRender = true; }
  pause(): void { this.controller.pause(); this.needsRender = true; }
  seek(seconds: number): void {
    this.controller.seek(seconds);
    this.snapToCurrentScene();
  }
  seekProject(time: string | number): void {
    this.controller.seekProject(time);
    this.snapToCurrentScene();
  }
  setLayers(ids: string[]): void {
    this.controller.setLayers(ids);
    this.cache.clear();
    this.needsRender = true;
  }
  setMode(mode: "story" | "explore"): void {
    this.currentMode = mode;
    this.snapToCurrentScene();
  }
  renderOnce(): void { this.needsRender = true; this.render(); }
  handleWheel(deltaY: number): void {
    if (this.currentMode !== "explore") return;
    this.camera = zoomCamera(this.camera, deltaY, this.fitZoom);
    this.cache.clear();
    this.needsRender = true;
  }
  handlePointerDown(id: number, x: number, y: number): void { this.pointer = { id, x, y }; }
  handlePointerMove(id: number, x: number, y: number): void {
    if (!this.pointer || this.pointer.id !== id || this.currentMode !== "explore") return;
    this.camera = panCamera(this.camera, x - this.pointer.x, y - this.pointer.y);
    this.pointer = { id, x, y };
    this.cache.clear();
    this.needsRender = true;
  }
  handlePointerUp(id: number, x: number, y: number): void {
    if (!this.pointer || this.pointer.id !== id) return;
    const moved = Math.hypot(x - this.pointer.x, y - this.pointer.y);
    this.pointer = null;
    if (moved > 5 || !this.model) return;
    const view = viewFromCamera(this.camera, this.width, this.height);
    let nearest: { event: AtlasEvent; distance: number } | null = null;
    for (const event of this.controller.frame.map.events) {
      const point = this.model.events.get(event.id)?.point;
      if (!point) continue;
      const [sx, sy] = toScreen(view, point[0], point[1]);
      const distance = Math.hypot(sx - x, sy - y);
      if (distance <= 14 && (!nearest || distance < nearest.distance)) nearest = { event, distance };
    }
    if (nearest) this.onSelect?.(nearest.event);
  }
  get frame(): ControllerFrame { return this.controller.frame; }
  get duration(): number { return this.controller.duration; }
  get playing(): boolean { return this.controller.playing; }
  get mode(): "story" | "explore" { return this.currentMode; }
  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.controller.destroy();
    this.canvas.remove();
  }
}
```

Add a `ResizeObserver` in `createAtlas` (Task 6), not in the runtime constructor, so the runtime stays testable without a global observer mock. Expose `runtime.resize()` publicly for the observer callback.

- [ ] **Step 4: Export and verify**

Add to `packages/adapter-canvas/src/index.ts`:

```ts
export { AtlasRuntime, type RuntimeOptions } from "./runtime.js";
```

Run:

```bash
npm test -- packages/adapter-canvas/src/layer-cache.test.ts
npm run typecheck
npm run build
```

Expected: cache-key tests pass; typecheck/build exit 0. Runtime behavior is covered by Playwright in Task 9.

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-canvas/src/layer-cache.ts packages/adapter-canvas/src/layer-cache.test.ts packages/adapter-canvas/src/runtime.ts packages/adapter-canvas/src/index.ts
git commit -m "feat: add on-demand canvas runtime and camera director"
```

### Task 5: Add controls, accessibility, selection and media cards

**Files:**
- Create: `packages/adapter-canvas/src/ui.ts`
- Create: `packages/adapter-canvas/src/media.ts`
- Create: `packages/adapter-canvas/src/style.css`
- Modify: `packages/adapter-canvas/src/index.ts`

**Interfaces:**
- Consumes: `AtlasRuntime`, `ControllerFrame`, `AtlasEvent`, `AtlasProject`, `loadMedia`.
- Produces:
  - `UIHandle = { sync(frame: ControllerFrame): void; showSelection(event: AtlasEvent): void; setMode(mode): void; destroy(): void }`.
  - `createUI(container: HTMLElement, runtime: AtlasRuntime, project: AtlasProject, options?: { controls?: boolean }): UIHandle`.
  - `showMediaCard(container, event, project): Promise<void>`.

- [ ] **Step 1: Implement the media card**

`packages/adapter-canvas/src/media.ts`:

```ts
import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";
import { loadMedia } from "./assets.js";

export async function showMediaCard(container: HTMLElement, event: AtlasEvent, project: AtlasProject): Promise<void> {
  container.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = event.title;
  container.append(title);
  if (event.summary) {
    const summary = document.createElement("p");
    summary.textContent = event.summary;
    container.append(summary);
  }
  const media = event.media?.[0];
  if (media) {
    const element = await loadMedia(media);
    element.className = "event-atlas-media";
    container.append(element);
    if (media.credit) {
      const credit = document.createElement("p");
      credit.className = "event-atlas-credit";
      credit.textContent = media.credit;
      container.append(credit);
    }
  }
  const sources = (event.sourceIds ?? []).flatMap((id) => {
    const source = project.sources.find((item) => item.id === id);
    return source ? [source] : [];
  });
  if (sources.length) {
    const list = document.createElement("ul");
    list.className = "event-atlas-sources";
    for (const source of sources) {
      const item = document.createElement("li");
      if (source.url) {
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = source.title;
        item.append(link);
      } else item.textContent = source.title;
      list.append(item);
    }
    container.append(list);
  }
  container.hidden = false;
}
```

- [ ] **Step 2: Implement the DOM controls and accessible event list**

`packages/adapter-canvas/src/ui.ts` must create the following structure with `document.createElement` and `textContent` only:

```html
<div class="event-atlas-controls" role="group" aria-label="地图播放控制">
  <button type="button" data-action="play">播放</button>
  <button type="button" data-action="restart">重播</button>
  <button type="button" data-action="mode">探索</button>
  <input type="range" min="0" max="1" step="0.01" value="0" aria-label="播放进度" />
  <output data-role="time">0 / 0 秒</output>
</div>
<div class="event-atlas-live" aria-live="polite"></div>
<details class="event-atlas-data">
  <summary>事件列表</summary>
  <ol data-role="events"></ol>
</details>
<aside class="event-atlas-media-card" hidden aria-label="事件详情"></aside>
```

Required behavior:

- When `options.controls === false`, `createUI` appends no controls, event list, live region or media card; `sync`, `showSelection` and `setMode` are no-ops. This is the embedder-driven mode used by the performance test.
- `sync(frame)` updates play label, range value/max, time output, mode label and the live region only when the scene id changes.
- The event list is rebuilt only when the visible event id sequence changes; each item is a `<button>` that calls `runtime.seekProject(event.time)` and `showSelection(event)`.
- `showSelection(event)` calls `showMediaCard` and focuses the card heading.
- Play/restart/mode buttons call runtime methods.
- Range `input` pauses and seeks.
- Window keydown ignores inputs, buttons, selects, textareas and contenteditable targets. Otherwise: Space toggles play, ArrowLeft/ArrowRight seek ±5 seconds, Home/End seek ends, Escape hides the media card.
- Canvas pointer events call `runtime.handlePointerDown/Move/Up`; wheel calls `runtime.handleWheel` only in explore mode.
- `destroy()` removes every listener and every created element.

Use this exact control wiring pattern:

```ts
const play = root.querySelector<HTMLButtonElement>('[data-action="play"]')!;
play.addEventListener("click", () => runtime.playing ? runtime.pause() : runtime.play());
const restart = root.querySelector<HTMLButtonElement>('[data-action="restart"]')!;
restart.addEventListener("click", () => { runtime.seek(0); runtime.play(); });
const mode = root.querySelector<HTMLButtonElement>('[data-action="mode"]')!;
mode.addEventListener("click", () => runtime.setMode(runtime.mode === "story" ? "explore" : "story"));
const range = root.querySelector<HTMLInputElement>('input[type="range"]')!;
range.addEventListener("input", () => { runtime.pause(); runtime.seek(Number(range.value)); });
```

- [ ] **Step 3: Add the complete stylesheet**

`packages/adapter-canvas/src/style.css`:

```css
.event-atlas-root {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
  overflow: hidden;
  background: #05090d;
  color: #eef3f6;
  font-family: system-ui, -apple-system, "PingFang SC", sans-serif;
  --atlas-accent: #e8b45c;
  --atlas-panel: rgba(4, 9, 14, 0.88);
  --atlas-text: #eef3f6;
  --atlas-muted: rgba(205, 220, 232, 0.68);
}

.event-atlas-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

.event-atlas-controls {
  position: absolute;
  left: 50%;
  bottom: 18px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 32px);
  padding: 8px 10px;
  border: 1px solid rgba(205, 220, 232, 0.2);
  border-radius: 10px;
  background: var(--atlas-panel);
  transform: translateX(-50%);
  backdrop-filter: blur(8px);
}

.event-atlas-controls button,
.event-atlas-data summary {
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid rgba(205, 220, 232, 0.22);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.04);
  color: var(--atlas-text);
  font: inherit;
  cursor: pointer;
}

.event-atlas-controls button:hover,
.event-atlas-data summary:hover {
  border-color: var(--atlas-accent);
}

.event-atlas-controls button:focus-visible,
.event-atlas-controls input:focus-visible,
.event-atlas-data summary:focus-visible,
.event-atlas-data button:focus-visible,
.event-atlas-media-card a:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 2px;
}

.event-atlas-controls input[type="range"] {
  width: min(38vw, 320px);
  accent-color: var(--atlas-accent);
}

.event-atlas-controls output {
  min-width: 70px;
  color: var(--atlas-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.event-atlas-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.event-atlas-data {
  position: absolute;
  left: 16px;
  bottom: 72px;
  z-index: 3;
  max-width: min(360px, calc(100% - 32px));
  color: var(--atlas-muted);
  font-size: 12px;
}

.event-atlas-data[open] {
  max-height: 45vh;
  overflow: auto;
  padding: 10px;
  border: 1px solid rgba(205, 220, 232, 0.18);
  border-radius: 8px;
  background: var(--atlas-panel);
}

.event-atlas-data ol {
  display: grid;
  gap: 6px;
  margin: 10px 0 0;
  padding-left: 20px;
}

.event-atlas-data button {
  border: 0;
  background: transparent;
  color: var(--atlas-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.event-atlas-media-card {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 4;
  width: min(360px, calc(100% - 32px));
  max-height: calc(100% - 100px);
  overflow: auto;
  padding: 14px;
  border: 1px solid rgba(205, 220, 232, 0.22);
  border-radius: 10px;
  background: var(--atlas-panel);
  box-shadow: 0 16px 50px rgba(0, 0, 0, 0.35);
}

.event-atlas-media-card[hidden] {
  display: none;
}

.event-atlas-media-card h3 {
  margin: 0 0 8px;
  color: var(--atlas-text);
  font-size: 18px;
}

.event-atlas-media-card p {
  margin: 8px 0;
  color: var(--atlas-muted);
  line-height: 1.55;
}

.event-atlas-media {
  display: block;
  width: 100%;
  max-height: 240px;
  object-fit: cover;
  border-radius: 6px;
}

.event-atlas-credit {
  font-size: 11px;
}

.event-atlas-sources {
  margin: 10px 0 0;
  padding-left: 18px;
}

.event-atlas-sources a {
  color: var(--atlas-accent);
}

@media (max-width: 680px) {
  .event-atlas-controls {
    bottom: 10px;
    gap: 6px;
    padding: 7px;
  }

  .event-atlas-controls input[type="range"] {
    width: 34vw;
  }

  .event-atlas-controls output {
    display: none;
  }

  .event-atlas-data {
    left: 10px;
    bottom: 62px;
  }

  .event-atlas-media-card {
    top: 10px;
    right: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .event-atlas-controls,
  .event-atlas-media-card,
  .event-atlas-data {
    scroll-behavior: auto;
  }
}
```

- [ ] **Step 4: Import the stylesheet and verify**

Add to `packages/adapter-canvas/src/index.ts`:

```ts
import "./style.css";
export { createUI, type UIHandle } from "./ui.js";
export { showMediaCard } from "./media.js";
```

Run:

```bash
npm run typecheck
npm run build
```

Expected: Vite emits `dist/style.css`; typecheck/build exit 0. UI behavior is tested in Task 9.

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-canvas/src/ui.ts packages/adapter-canvas/src/media.ts packages/adapter-canvas/src/style.css packages/adapter-canvas/src/index.ts
git commit -m "feat: add accessible controls and event media cards"
```

---

### Task 6: Assemble the public `createAtlas` API and demo shell

**Files:**
- Create: `packages/adapter-canvas/src/types.ts`
- Create: `packages/adapter-canvas/src/create-atlas.ts`
- Modify: `packages/adapter-canvas/src/index.ts`
- Create: `examples/demo/index.html`
- Create: `examples/demo/main.ts`
- Create: `examples/demo/style.css`
- Create: `examples/demo/data/project.json`
- Create: `examples/demo/data/basemap.geojson`

**Interfaces:**
- Consumes: `validateProject`, `createController`, `AtlasRuntime`, `createUI`, `ControllerEvent`.
- Produces:
  - `CreateAtlasOptions`, `AtlasInstance`, `AtlasEventName`, `AtlasThemeInput`.
  - `createAtlas(container: HTMLElement, options: CreateAtlasOptions): AtlasInstance`.
  - `AtlasInstance` methods: `ready`, `play`, `pause`, `seek`, `seekProject`, `setLayers`, `setMode`, `on`, `destroy`; getters `duration`, `playing`, `frame`, `mode`.

- [ ] **Step 1: Write the failing public API test**

`packages/adapter-canvas/src/create-atlas.test.ts`:

```ts
import { expect, test } from "vitest";
import { minimalProject } from "@event-atlas/schema";
import { assertValidProject } from "./create-atlas.js";

test("assertValidProject rejects invalid time before runtime creation", () => {
  const project = minimalProject();
  project.time.start = "not-a-date";
  expect(() => assertValidProject(project)).toThrow(/time/);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run:

```bash
npm test -- packages/adapter-canvas/src/create-atlas.test.ts
```

Expected: FAIL because `create-atlas.ts` does not exist.

- [ ] **Step 3: Implement public types and assembly**

`packages/adapter-canvas/src/types.ts`:

```ts
import type { AtlasController, ControllerEvent, ControllerFrame } from "@event-atlas/core";
import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";
import type { AtlasTheme } from "./theme.js";

export type AtlasEventName = ControllerEvent | "select";
export type AtlasThemeInput = Partial<AtlasTheme>;

export interface CreateAtlasOptions {
  project: AtlasProject;
  mode?: "story" | "explore";
  controls?: boolean;
  reduceMotion?: boolean;
  theme?: AtlasThemeInput;
}

export interface AtlasInstance {
  readonly ready: Promise<void>;
  readonly duration: number;
  readonly playing: boolean;
  readonly frame: ControllerFrame;
  readonly mode: "story" | "explore";
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  seekProject(time: string | number): void;
  setLayers(ids: string[]): void;
  setMode(mode: "story" | "explore"): void;
  on(event: AtlasEventName, handler: (payload: unknown) => void): () => void;
  destroy(): void;
}
```

`packages/adapter-canvas/src/create-atlas.ts`:

```ts
import { createController, type ControllerEvent } from "@event-atlas/core";
import { validateProject, type AtlasEvent, type AtlasProject } from "@event-atlas/schema";
import { AtlasRuntime } from "./runtime.js";
import { createUI } from "./ui.js";
import { resolveTheme } from "./theme.js";
import type { AtlasEventName, AtlasInstance, CreateAtlasOptions } from "./types.js";

export function assertValidProject(project: AtlasProject): AtlasProject {
  const result = validateProject(project);
  if (!result.ok) throw new Error(`Invalid Event Atlas project: ${result.errors.join("; ")}`);
  return result.project;
}

export function createAtlas(container: HTMLElement, options: CreateAtlasOptions): AtlasInstance {
  const project = assertValidProject(options.project);
  const root = document.createElement("div");
  root.className = "event-atlas-root";
  root.tabIndex = 0;
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", project.title);
  container.append(root);

  const controller = createController(project, { reduceMotion: options.reduceMotion });
  let ui: ReturnType<typeof createUI>;
  const selectHandlers = new Set<(payload: unknown) => void>();
  const runtime = new AtlasRuntime(root, {
    project,
    controller,
    reduceMotion: options.reduceMotion,
    mode: options.mode,
    theme: resolveTheme(options.theme),
    onSelect: (event) => {
      ui.showSelection(event);
      for (const handler of selectHandlers) handler(event);
    },
  });
  ui = createUI(root, runtime, project, { controls: options.controls });
  runtime.setFrameHandler((frame) => ui.sync(frame));

  const observer = new ResizeObserver(() => runtime.resize());
  observer.observe(root);
  const ready = runtime.ready.then(() => {
    ui.sync(runtime.frame);
    runtime.start();
  });

  const listeners = new Map<ControllerEvent, Set<(payload: unknown) => void>>();
  const on = (event: AtlasEventName, handler: (payload: unknown) => void) => {
    if (event === "select") {
      selectHandlers.add(handler);
      return () => selectHandlers.delete(handler);
    }
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
      controller.on(event, (payload) => {
        for (const listener of set!) listener(payload);
      });
    }
    set.add(handler);
    return () => set!.delete(handler);
  };

  if (new URLSearchParams(location.search).has("debug")) {
    (window as unknown as { __atlasDebug?: unknown }).__atlasDebug = { runtime, controller, project, renderOnce: () => runtime.renderOnce() };
  }

  return {
    ready,
    get duration() { return runtime.duration; },
    get playing() { return runtime.playing; },
    get frame() { return runtime.frame; },
    get mode() { return runtime.mode; },
    play: () => runtime.play(),
    pause: () => runtime.pause(),
    seek: (seconds) => runtime.seek(seconds),
    seekProject: (time) => runtime.seekProject(time),
    setLayers: (ids) => runtime.setLayers(ids),
    setMode: (mode) => { runtime.setMode(mode); ui.setMode(mode); },
    on,
    destroy() {
      observer.disconnect();
      ui.destroy();
      runtime.destroy();
      root.remove();
      listeners.clear();
      selectHandlers.clear();
    },
  };
}
```

- [ ] **Step 4: Replace the package entry**

`packages/adapter-canvas/src/index.ts`:

```ts
import "./style.css";

export { createAtlas } from "./create-atlas.js";
export type { AtlasEventName, AtlasInstance, AtlasThemeInput, CreateAtlasOptions } from "./types.js";
export { DEFAULT_THEME, resolveTheme, type AtlasTheme } from "./theme.js";
```

Keep helper exports (`view`, `camera`, `model`, `assets`, `renderer`) available only through their source modules for tests; the package root exposes the public API and theme types.

- [ ] **Step 5: Create the demo shell**

`examples/demo/index.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Event Atlas Demo</title>
    <link rel="stylesheet" href="./style.css" />
  </head>
  <body>
    <main id="app" aria-label="Event Atlas demo"></main>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

`examples/demo/style.css`:

```css
html, body, #app {
  width: 100%;
  height: 100%;
  margin: 0;
}

body {
  overflow: hidden;
  background: #05090d;
}
```

`examples/demo/main.ts`:

```ts
import { createAtlas } from "@event-atlas/adapter-canvas";
import "@event-atlas/adapter-canvas/style.css";
import project from "./data/project.json";

const app = document.querySelector<HTMLElement>("#app")!;
const atlas = createAtlas(app, { project, reduceMotion: true });
await atlas.ready;
```

`examples/demo/data/project.json`:

```json
{
  "id": "demo",
  "version": 1,
  "title": "Event Atlas Demo",
  "time": { "start": "2020-01-01", "end": "2020-12-31" },
  "map": {
    "bbox": [70, 15, 140, 55],
    "projection": "equirectangular",
    "basemap": { "kind": "geojson", "src": "data/basemap.geojson", "attribution": "Event Atlas demo" }
  },
  "entities": [{ "id": "org", "name": "Demo organization", "kind": "organization" }],
  "places": [
    { "id": "west", "name": "West", "coords": [90, 35] },
    { "id": "east", "name": "East", "coords": [125, 35] }
  ],
  "events": [
    { "id": "demo-1", "time": "2020-02-01", "placeId": "west", "type": "start", "title": "Start", "entityIds": ["org"], "magnitude": 1, "sourceIds": ["demo"] },
    { "id": "demo-2", "time": "2020-08-01", "placeId": "east", "type": "end", "title": "End", "entityIds": ["org"], "magnitude": 2, "sourceIds": ["demo"] }
  ],
  "routes": [
    {
      "id": "demo-route",
      "mode": "arrow",
      "entityId": "org",
      "points": [
        { "time": "2020-02-01", "coords": [90, 35] },
        { "time": "2020-08-01", "coords": [125, 35] }
      ],
      "sourceIds": ["demo"]
    }
  ],
  "regions": [
    {
      "id": "demo-region",
      "geometry": { "type": "Polygon", "coordinates": [[[85,25],[130,25],[130,45],[85,45],[85,25]]] },
      "scale": { "type": "categorical", "stops": [{ "value": "idle", "color": "#2f6f4f" }, { "value": "active", "color": "#b23a48" }] },
      "states": [
        { "time": "2020-02-01", "value": "active" },
        { "time": "2020-08-01", "value": "idle" }
      ],
      "sourceIds": ["demo"]
    }
  ],
  "layers": [
    { "id": "regions-main", "kind": "regions", "from": "regions" },
    { "id": "routes-main", "kind": "routes", "from": "routes" },
    { "id": "points-main", "kind": "points", "from": "events" }
  ],
  "sources": [{ "id": "demo", "title": "Event Atlas synthetic demo", "license": "CC0-1.0" }]
}
```

`examples/demo/data/basemap.geojson` is a FeatureCollection containing one rough rectangle polygon `[[[70,15],[140,15],[140,55],[70,55],[70,15]]]` with property `name:"Demo land"`.

- [ ] **Step 6: Verify the package and demo build**

Run:

```bash
npm test -- packages/adapter-canvas/src/create-atlas.test.ts
npm run typecheck
npm run build
npx vite build examples/demo
```

Expected: API test passes; typecheck/build exit 0; demo emits a static `examples/demo/dist` site with no external URLs.

- [ ] **Step 7: Commit**

```bash
git add packages/adapter-canvas/src/types.ts packages/adapter-canvas/src/create-atlas.ts packages/adapter-canvas/src/create-atlas.test.ts packages/adapter-canvas/src/index.ts examples/demo
git commit -m "feat: expose createAtlas and add demo shell"
```

### Task 7: Add the synthetic pandemic example

**Files:**
- Create: `examples/pandemic/index.html`
- Create: `examples/pandemic/main.ts`
- Create: `examples/pandemic/LICENSE`
- Create: `examples/pandemic/data/project.json`
- Create: `examples/pandemic/data/basemap.geojson`

**Interfaces:**
- Consumes: `createAtlas` from Task 6.
- Produces: a runnable offline demo proving events, routes, region states and authored scenes on non-war data.

- [ ] **Step 1: Create the example shell**

`examples/pandemic/index.html` and `examples/pandemic/main.ts` are identical to the demo shell except the title is `Event Atlas Pandemic Demo` and `main.ts` imports `./data/project.json`.

`examples/pandemic/LICENSE`:

```text
CC0 1.0 Universal
The synthetic pandemic dataset in this directory is dedicated to the public domain under CC0 1.0.
It is fictional demonstration data and must not be presented as real epidemiological evidence.
License text: https://creativecommons.org/publicdomain/zero/1.0/
```

- [ ] **Step 2: Create the basemap**

`examples/pandemic/data/basemap.geojson`:

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "Demo land" },
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[95,20],[125,20],[125,50],[95,50],[95,20]]]
      }
    }
  ]
}
```

- [ ] **Step 3: Create the project data**

`examples/pandemic/data/project.json`:

```json
{
  "id": "pandemic-demo",
  "version": 1,
  "title": "疫情扩散演示",
  "summary": "合成数据，仅用于验证通用时空事件引擎。",
  "time": { "start": "2020-01-01", "end": "2020-06-30" },
  "map": {
    "bbox": [95, 20, 125, 50],
    "projection": "equirectangular",
    "basemap": { "kind": "geojson", "src": "data/basemap.geojson", "attribution": "Event Atlas synthetic demo" }
  },
  "entities": [
    { "id": "health", "name": "公共卫生部门", "kind": "organization", "color": "#4ea1ff" },
    { "id": "public", "name": "社区", "kind": "community", "color": "#e8b45c" }
  ],
  "places": [
    { "id": "north", "name": "北区", "coords": [105, 42] },
    { "id": "central", "name": "中区", "coords": [110, 35] },
    { "id": "south", "name": "南区", "coords": [115, 28] },
    { "id": "east", "name": "东区", "coords": [120, 35] }
  ],
  "events": [
    { "id": "p-01", "time": "2020-01-10", "placeId": "north", "type": "outbreak", "title": "北区出现首例报告", "summary": "合成事件", "entityIds": ["health"], "magnitude": 1, "sourceIds": ["demo"] },
    { "id": "p-02", "time": "2020-02-01", "placeId": "central", "type": "outbreak", "title": "中区出现聚集性报告", "entityIds": ["health"], "magnitude": 2, "sourceIds": ["demo"] },
    { "id": "p-03", "time": "2020-02-20", "placeId": "south", "type": "outbreak", "title": "南区启动监测", "entityIds": ["health", "public"], "magnitude": 2, "sourceIds": ["demo"] },
    { "id": "p-04", "time": "2020-03-10", "placeId": "east", "type": "policy", "title": "东区发布响应指引", "entityIds": ["health"], "magnitude": 1, "sourceIds": ["demo"] },
    { "id": "p-05", "time": "2020-04-01", "placeId": "central", "type": "response", "title": "中区增派流动服务", "entityIds": ["health"], "magnitude": 3, "sourceIds": ["demo"] },
    { "id": "p-06", "time": "2020-05-01", "placeId": "south", "type": "recovery", "title": "南区报告趋势回落", "entityIds": ["health"], "magnitude": 1, "sourceIds": ["demo"] }
  ],
  "routes": [
    {
      "id": "spread",
      "mode": "flow",
      "entityId": "public",
      "points": [
        { "time": "2020-01-10", "coords": [105, 42] },
        { "time": "2020-02-01", "coords": [110, 35] },
        { "time": "2020-02-20", "coords": [115, 28] }
      ],
      "style": { "color": "#e8b45c", "width": 2, "dash": [5, 4] },
      "sourceIds": ["demo"]
    },
    {
      "id": "response",
      "mode": "arrow",
      "entityId": "health",
      "points": [
        { "time": "2020-02-01", "coords": [110, 35] },
        { "time": "2020-03-01", "coords": [115, 28] },
        { "time": "2020-04-01", "coords": [120, 35] }
      ],
      "style": { "color": "#4ea1ff", "width": 2.4 },
      "sourceIds": ["demo"]
    }
  ],
  "regions": [
    {
      "id": "north-risk",
      "geometry": { "type": "Polygon", "coordinates": [[[98,38],[112,38],[112,48],[98,48],[98,38]]] },
      "scale": { "type": "categorical", "stops": [{ "value": "low", "color": "#2f6f4f" }, { "value": "high", "color": "#b23a48" }] },
      "states": [
        { "time": "2020-01-10", "value": "high", "label": "高风险" },
        { "time": "2020-04-15", "value": "low", "label": "回落" }
      ],
      "sourceIds": ["demo"]
    },
    {
      "id": "central-risk",
      "geometry": { "type": "Polygon", "coordinates": [[[104,29],[116,29],[116,39],[104,39],[104,29]]] },
      "scale": { "type": "categorical", "stops": [{ "value": "low", "color": "#2f6f4f" }, { "value": "high", "color": "#b23a48" }] },
      "states": [
        { "time": "2020-02-01", "value": "high", "label": "高风险" },
        { "time": "2020-05-01", "value": "low", "label": "回落" }
      ],
      "sourceIds": ["demo"]
    },
    {
      "id": "south-risk",
      "geometry": { "type": "Polygon", "coordinates": [[[109,22],[121,22],[121,31],[109,31],[109,22]]] },
      "scale": { "type": "categorical", "stops": [{ "value": "low", "color": "#2f6f4f" }, { "value": "high", "color": "#b23a48" }] },
      "states": [
        { "time": "2020-02-20", "value": "high", "label": "高风险" },
        { "time": "2020-05-01", "value": "low", "label": "回落" }
      ],
      "sourceIds": ["demo"]
    }
  ],
  "layers": [
    { "id": "regions-main", "kind": "regions", "from": "regions" },
    { "id": "routes-main", "kind": "routes", "from": "routes" },
    { "id": "points-main", "kind": "points", "from": "events" }
  ],
  "story": {
    "scenes": [
      { "id": "first", "from": "2020-01-05", "to": "2020-01-20", "title": "首次报告", "caption": "北区出现首例合成报告。", "camera": { "bbox": [98, 38, 112, 48] }, "durationSeconds": 4 },
      { "id": "spread", "from": "2020-02-01", "to": "2020-02-25", "title": "跨区扩散", "caption": "路线显示合成事件的跨区传播。", "camera": { "bbox": [98, 22, 122, 48] }, "durationSeconds": 5 },
      { "id": "response", "from": "2020-03-01", "to": "2020-04-10", "title": "响应", "caption": "公共卫生部门启动流动服务。", "camera": { "bbox": [104, 22, 125, 42] }, "durationSeconds": 5 },
      { "id": "recovery", "from": "2020-05-01", "to": "2020-05-20", "title": "趋势回落", "caption": "区域状态从高风险切换到回落。", "camera": { "bbox": [104, 22, 121, 39] }, "durationSeconds": 4 }
    ]
  },
  "sources": [
    { "id": "demo", "title": "合成演示数据，非真实疫情记录", "license": "CC0-1.0" }
  ]
}
```

- [ ] **Step 4: Validate and build the example**

Run:

```bash
node --input-type=module -e 'import fs from "node:fs"; import { validateProject } from "./packages/schema/dist/index.js"; const p=JSON.parse(fs.readFileSync("examples/pandemic/data/project.json","utf8")); const r=validateProject(p); if(!r.ok) throw new Error(r.errors.join("; ")); console.log("valid")'
npx vite build examples/pandemic
```

Expected: `valid`; static build succeeds.

- [ ] **Step 5: Commit**

```bash
git add examples/pandemic
git commit -m "example: add synthetic pandemic atlas"
```

---

### Task 8: Add the war example derived from the existing map

**Files:**
- Create: `examples/war/index.html`
- Create: `examples/war/main.ts`
- Create: `examples/war/LICENSE`
- Create: `examples/war/data/project.json`
- Create: `examples/war/data/basemap.geojson`

**Interfaces:**
- Consumes: `createAtlas` from Task 6; selected factual records from `war-map/data/events.js`.
- Produces: a 9-event, 3-route, 3-region, 4-scene offline war demo using the same API as the pandemic example.

- [ ] **Step 1: Create the shell and data license**

Use the same shell as Task 7 with title `Event Atlas War Demo`. `examples/war/LICENSE` states that the simplified geometry and editorial arrangement are CC0; historical names/dates are factual selections and the demo must not be presented as a complete historical atlas.

- [ ] **Step 2: Create a simplified local basemap**

`examples/war/data/basemap.geojson` contains one Polygon with this rough outline:

```json
[[[73,18],[90,20],[105,18],[120,22],[135,28],[132,42],[124,50],[110,54],[95,50],[82,45],[73,35],[73,18]]]
```

This is deliberately simplified demo geometry, not a historical boundary claim.

- [ ] **Step 3: Create the project data**

`examples/war/data/project.json` must contain exactly these records:

- Project: id `war-demo`, title `近代战事演示`, time `1931-09-18`–`1945-09-09`, bbox `[73,18,135,54]`, projection `albers`, local GeoJSON basemap.
- Entities: `gov` 中国政府军, `jp` 日本军队.
- Places and events:

| id | date | place | coords | title | type | entity |
|---|---|---|---|---|---|---|
| `w-01` | 1931-09-18 | 奉天 | [123.43,41.80] | 九一八事变 | battle | jp |
| `w-02` | 1932-01-28 | 上海 | [121.47,31.23] | 一·二八淞沪抗战 | battle | gov |
| `w-03` | 1937-07-07 | 宛平 | [116.22,39.85] | 卢沟桥事变 | battle | jp |
| `w-04` | 1937-08-13 | 上海 | [121.47,31.23] | 淞沪会战 | battle | gov |
| `w-05` | 1937-12-13 | 南京 | [118.78,32.06] | 南京陷落 | battle | jp |
| `w-06` | 1938-03-24 | 台儿庄 | [117.73,34.56] | 台儿庄大捷 | battle | gov |
| `w-07` | 1938-06-12 | 武汉 | [114.30,30.55] | 武汉会战 | battle | gov |
| `w-08` | 1945-08-15 | 重庆 | [106.55,29.56] | 日本宣布投降 | surrender | gov |
| `w-09` | 1945-09-09 | 南京 | [118.78,32.06] | 南京受降 | surrender | gov |

Every event has `sourceIds: ["demo-war"]`, `magnitude` 1–3, and a one-sentence `summary` marked as editorial demo text.

- Routes:
  - `northeast`: 1931-09-18 `[123.43,41.80]` → 1931-11-04 `[123.60,46.70]`, mode `arrow`, entity `jp`.
  - `north`: 1937-07-07 `[116.22,39.85]` → 1937-08-13 `[121.47,31.23]`, mode `arrow`, entity `jp`.
  - `west`: 1937-08-13 `[121.47,31.23]` → 1937-12-13 `[118.78,32.06]`, mode `arrow`, entity `jp`.
- Regions:
  - `northeast-zone`: rectangle `[119,38,134,54]`, states `jp` at 1931-09-18 and `gov` at 1945-08-15.
  - `north-zone`: rectangle `[110,32,122,42]`, states `jp` at 1937-07-07 and `gov` at 1945-08-15.
  - `lower-yangtze-zone`: rectangle `[116,24,124,34]`, states `jp` at 1937-12-13 and `gov` at 1945-08-15.
- Layers: `regions-main`, `routes-main`, `points-main`.
- Authored scenes:
  - `mukden`: 1931-09-18–1931-09-25, camera `[118,38,130,50]`, duration 4.
  - `shanghai`: 1937-08-01–1937-08-20, camera `[110,25,128,42]`, duration 5.
  - `nanjing`: 1937-12-01–1937-12-20, camera `[110,25,125,40]`, duration 5.
  - `victory`: 1945-08-01–1945-09-15, camera `[95,20,130,50]`, duration 6.
  Each has a title and one-sentence editorial caption.
- Source: `{ "id": "demo-war", "title": "演示数据：公开史料编辑整理", "license": "CC0-1.0" }`.

- [ ] **Step 4: Validate, build and compare the two examples**

Run:

```bash
node --input-type=module -e 'import fs from "node:fs"; import { validateProject } from "./packages/schema/dist/index.js"; for (const name of ["pandemic","war"]) { const p=JSON.parse(fs.readFileSync(`examples/${name}/data/project.json`,"utf8")); const r=validateProject(p); if(!r.ok) throw new Error(`${name}: ${r.errors.join("; ")}`); console.log(name, "valid") }'
npx vite build examples/war
```

Expected: both datasets validate; war static build succeeds.

- [ ] **Step 5: Commit**

```bash
git add examples/war
git commit -m "example: add war atlas on the generic engine"
```

---

### Task 9: Add Playwright coverage for behavior, offline, accessibility, mobile and performance

**Files:**
- Create: `playwright.config.ts`
- Create: `packages/adapter-canvas/tests/e2e/atlas.spec.ts`
- Create: `packages/adapter-canvas/tests/e2e/offline.spec.ts`
- Create: `packages/adapter-canvas/tests/e2e/accessibility.spec.ts`
- Create: `packages/adapter-canvas/tests/e2e/mobile.spec.ts`
- Create: `packages/adapter-canvas/tests/e2e/performance.spec.ts`
- Modify: `package.json` dev script to `vite --host 127.0.0.1`

**Interfaces:**
- Consumes: demo/pandemic/war static apps; debug hook `window.__atlasDebug`.
- Produces: browser evidence for the spec's first-version acceptance criteria.

- [ ] **Step 1: Add Playwright config**

`playwright.config.ts`:

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./packages/adapter-canvas/tests/e2e",
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 4173",
    url: "http://127.0.0.1:4173/examples/demo/",
    reuseExistingServer: true,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
```

Install the browser if needed:

```bash
npx playwright install chromium
```

- [ ] **Step 2: Add behavior tests**

`packages/adapter-canvas/tests/e2e/atlas.spec.ts` must assert:

- `/examples/demo/?debug` reaches `window.__atlasDebug` and canvas width/height are positive.
- Play advances `presentationTime`; pause keeps it stable for 250ms.
- `seek(0)`, `seek(duration)` clamp correctly.
- Mode button toggles `story`/`explore`.
- Event list contains visible events after seeking; clicking one opens the media card or summary.
- `destroy()` removes the root and cancels playback.

Use the debug hook for state assertions and DOM locators for user-visible behavior.

- [ ] **Step 3: Add offline tests**

`packages/adapter-canvas/tests/e2e/offline.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("pandemic demo makes no external requests and works offline after load", async ({ page, context }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && url.protocol !== "data:") external.push(request.url());
  });
  await page.goto("/examples/pandemic/?debug");
  await page.waitForFunction(() => Boolean((window as any).__atlasDebug));
  await context.setOffline(true);
  await page.evaluate(() => (window as any).__atlasDebug.controller.play());
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as any).__atlasDebug.controller.pause());
  expect(external).toEqual([]);
  await expect(page.locator("canvas")).toBeVisible();
});
```

- [ ] **Step 4: Add accessibility and mobile tests**

`accessibility.spec.ts` asserts:

- controls have accessible names;
- root has `role="region"` and an aria-label;
- live region exists;
- keyboard Space toggles play, ArrowRight seeks +5, Home seeks 0;
- focus-visible outline is present on the play button;
- reduced-motion context snaps the camera on the first rendered frame after a scene change.

`mobile.spec.ts` uses viewport `390×844` and asserts no horizontal overflow, controls remain inside the viewport, event list opens, and media card stays within the safe area.

- [ ] **Step 5: Add deterministic rendering and performance tests**

`performance.spec.ts`:

1. Load `/examples/demo/?debug` with `reducedMotion: true`.
2. Seek to a fixed time twice, call `renderOnce()` after each, and compare `canvas.toDataURL()` strings. They must be identical.
3. Generate a 10,000-event project in the page by cloning the demo project, assigning unique ids/titles/times and spreading points inside the bbox. Mount it with `controls:false`, `reduceMotion:true`.
4. Warm up 10 renders, then measure 60 `renderOnce()` calls with `performance.now()`.
5. Assert p95 JavaScript render time is below 8ms on the reference machine. If the test is flaky on CI, keep it as a local performance script and make CI assert only that the render count completes without errors; record the measured p95 in the report.

- [ ] **Step 6: Run the browser suite**

Run:

```bash
npm run test:e2e
```

Expected: all specs pass; no external requests; no console errors; deterministic canvas hash matches; mobile has no horizontal overflow.

- [ ] **Step 7: Commit**

```bash
git add playwright.config.ts packages/adapter-canvas/tests package.json
git commit -m "test: cover canvas behavior offline accessibility and performance"
```

---

### Task 10: Document and release the adapter

**Files:**
- Create: `packages/adapter-canvas/LICENSE`
- Create: `packages/adapter-canvas/NOTICE`
- Modify: `README.md`
- Modify: `packages/core/src/release-packaging.test.ts`
- Modify: `package.json` if scripts are missing

**Interfaces:**
- Consumes: completed adapter, examples and test evidence.
- Produces: public quick start, API notes, offline/accessibility/performance guidance, release-packable adapter tarball.

- [ ] **Step 1: Copy license files and extend packaging tests**

Run:

```bash
cp LICENSE packages/adapter-canvas/LICENSE
cp NOTICE packages/adapter-canvas/NOTICE
```

Change the package loop in `packages/core/src/release-packaging.test.ts` from:

```ts
for (const name of ["schema", "core"]) {
```

to:

```ts
for (const name of ["schema", "core", "adapter-canvas"]) {
```

The existing assertions already require `files: ["dist","LICENSE","NOTICE"]`, Apache-2.0, Node `>=20.19`, executable `scripts.prepack`, and no top-level `prepack`.

- [ ] **Step 2: Write the adapter README section**

Add these sections to root `README.md`:

- **Canvas adapter**: install/build both core packages and `@event-atlas/adapter-canvas`.
- **Quick start**:

```ts
import { createAtlas } from "@event-atlas/adapter-canvas";
import "@event-atlas/adapter-canvas/style.css";
import project from "./project.json";

const atlas = createAtlas(document.querySelector("#map")!, { project });
await atlas.ready;
atlas.play();
```

- **API**: `ready`, `play`, `pause`, `seek`, `seekProject`, `setLayers`, `setMode`, `on`, `destroy`, getters.
- **Modes**: story follows scene cameras; explore fits the whole project and supports drag/wheel.
- **Offline assets**: relative local paths or data URLs only; raster basemap requires bbox; no external tiles.
- **Accessibility**: keyboard controls, live region, event list, reduced motion.
- **Performance**: DPR cap 2, projected Path2D cache, static-layer offscreen cache, paused render loop stops.
- **Examples**: `/examples/demo`, `/examples/pandemic`, `/examples/war`.
- **Known limits**: no editor, no video export, no server, no 3D, no exact-date seek for overlapping authored scenes.

- [ ] **Step 3: Run full verification**

Run:

```bash
npm test
npm run typecheck
npm run build
npm run test:e2e
npx vite build examples/demo
npx vite build examples/pandemic
npx vite build examples/war
npm pack --dry-run --json -w @event-atlas/adapter-canvas
```

Expected:
- all unit tests pass;
- typecheck/build exit 0;
- all Playwright specs pass;
- all three examples build;
- adapter tarball contains exactly `LICENSE`, `NOTICE`, `dist/index.d.ts`, `dist/index.js`, `dist/style.css`, and `package.json`, with no `src/` or tests.

- [ ] **Step 4: Commit**

```bash
git add README.md package.json packages/adapter-canvas/LICENSE packages/adapter-canvas/NOTICE packages/core/src/release-packaging.test.ts
git commit -m "docs: document and release event-atlas canvas adapter"
```

---

## Self-Review

**Spec coverage for this adapter plan:**

- Embeddable `createAtlas` API: Task 6.
- Offline GeoJSON/raster basemap: Task 2.
- Point events, routes and region states: Task 3.
- Narrative overlay and authored scenes: Task 3 + core narrative.
- Camera transitions and reduced motion: Tasks 1 and 4.
- Sources and media cards: Task 5.
- Offline runtime: Tasks 2 and 9.
- Controls, keyboard, ARIA, text event list: Task 5 + Task 9.
- Responsive mobile layout: Task 5 CSS + Task 9.
- Performance budgets and caches: Tasks 1, 3, 4 and 9.
- War and pandemic examples: Tasks 7 and 8.
- Public docs and release packaging: Task 10.

**Intentionally not covered:** visual editor, server, accounts, collaboration, video export, geocoding, 3D globe, online map tiles, plugin marketplace.

**Type consistency check:**

- `AtlasProject`, `AtlasEvent`, `Route`, `RegionSeries`, `Layer` come only from `@event-atlas/schema`.
- `ControllerFrame`, `CameraState`, `NarrativeScene`, `createController`, camera helpers come only from `@event-atlas/core`.
- `ViewTransform` is defined in Task 1 and consumed by Tasks 3–4.
- `RenderModel` is defined in Task 2 and consumed by Tasks 3–4.
- `AtlasRuntime` is defined in Task 4 and consumed by Tasks 5–6.
- `AtlasInstance` is defined in Task 6 and is the only public runtime object.
- Scene camera bboxes are geographic until `projectBBox`; `CameraState.zoom` remains reciprocal scale.



