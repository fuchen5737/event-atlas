# Event Atlas Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the headless `@event-atlas/core` + `@event-atlas/schema` packages: validated project data, deterministic state at any time, automatic narrative planning, camera math, and a framework-free controller.

**Architecture:** Two dependency-light ESM packages under `event-atlas/`. `schema` owns the TypeBox/JSON Schema data contract; `core` owns time, projection, indexing, state reduction, narrative, camera, and controller. Canvas rendering is deliberately excluded and gets its own plan after this core lands.

**Tech Stack:** Node 20+, TypeScript strict, npm workspaces, Vitest, tsup, `@sinclair/typebox`.

**Spec:** `docs/superpowers/specs/2026-11-25-spatiotemporal-event-engine-design.md`

## Global Constraints

- Code license: Apache-2.0.
- Runtime data must not trigger network requests.
- `stateAt()` and all narrative/camera functions must be deterministic: no `Date.now()`, no unseeded randomness.
- Core packages must not reference `window`, `document`, Canvas, DOM, or browser-only APIs.
- Supported project time: ISO 8601 years `0001`–`9999`; no BCE in v1.
- Public package names: `@event-atlas/schema`, `@event-atlas/core`.
- Keep the four core capabilities fixed: point events, routes, region states, timeline narrative.
- Do not add a visual editor, server, video export, geocoding, or map tile service in this plan.

---

## File Structure

```text
event-atlas/
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── LICENSE
├── NOTICE
├── README.md
└── packages/
    └── core/
        ├── package.json
        ├── src/index.ts
        ├── src/version.ts
        ├── src/time.ts
        ├── src/time.test.ts
        ├── src/geo.ts
        ├── src/geo.test.ts
        ├── src/index-project.ts
        ├── src/state.ts
        ├── src/state.test.ts
        ├── src/narrative.ts
        ├── src/narrative.test.ts
        ├── src/camera.ts
        ├── src/camera.test.ts
        ├── src/controller.ts
        ├── src/controller.test.ts
        ├── src/release-packaging.test.ts
        ├── LICENSE
        └── NOTICE
    schema/
        ├── package.json
        ├── LICENSE
        ├── NOTICE
        └── src/
            ├── index.ts
            ├── project-schema.ts
            ├── time-grammar.ts
            ├── validate.ts
            ├── validate.test.ts
            └── fixtures.ts
```

---

### Task 1: Scaffold the core repository

**Files:**
- Create: `event-atlas/package.json`
- Create: `event-atlas/tsconfig.json`
- Create: `event-atlas/vitest.config.ts`
- Create: `event-atlas/.gitignore`
- Create: `event-atlas/LICENSE`
- Create: `event-atlas/packages/core/package.json`
- Create: `event-atlas/packages/core/src/version.ts`
- Test: `event-atlas/packages/core/src/version.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: workspace scripts `npm test`, `npm run typecheck`, `npm run build`; `CORE_VERSION: string`.

- [ ] **Step 1: Create directories and initialize git**

Run:

```bash
mkdir -p event-atlas/packages/core/src
cd event-atlas
git init
```

- [ ] **Step 2: Write the root config files**

`event-atlas/package.json`:

```json
{
  "name": "event-atlas",
  "private": true,
  "type": "module",
  "workspaces": ["packages/*"],
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "build": "npm run build --workspaces --if-present"
  }
}
```

`event-atlas/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"],
    "baseUrl": ".",
    "paths": {
      "@event-atlas/schema": ["packages/schema/src/index.ts"],
      "@event-atlas/core": ["packages/core/src/index.ts"]
    }
  },
  "include": ["packages/**/*.ts", "vitest.config.ts"]
}
```

`event-atlas/vitest.config.ts`:

```ts
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@event-atlas/schema": fileURLToPath(new URL("./packages/schema/src/index.ts", import.meta.url)),
      "@event-atlas/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["packages/**/*.test.ts"],
  },
});
```

`event-atlas/.gitignore`:

```text
node_modules/
dist/
coverage/
.DS_Store
*.log
.superpowers/
```

- [ ] **Step 3: Add the license and core package metadata**

Run:

```bash
curl -fsSL https://www.apache.org/licenses/LICENSE-2.0.txt -o LICENSE
```

Create `event-atlas/NOTICE`:

```text
Event Atlas
Copyright 2026 Event Atlas contributors

This product includes software developed by the Event Atlas contributors.
```

Create `event-atlas/packages/core/package.json`:

```json
{
  "name": "@event-atlas/core",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts --clean"
  }
}
```

- [ ] **Step 4: Write the failing smoke test**

`event-atlas/packages/core/src/version.test.ts`:

```ts
import { expect, test } from "vitest";

import { CORE_VERSION } from "./version.js";

test("core exports a semantic version", () => {
  expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
});
```

- [ ] **Step 5: Install tooling and run the test to verify it fails**

Run:

```bash
npm install -D typescript vitest tsup @types/node
npm test -- packages/core/src/version.test.ts
```

Expected: FAIL because `src/version.ts` does not exist.

- [ ] **Step 6: Write the minimal implementation**

`event-atlas/packages/core/src/version.ts`:

```ts
export const CORE_VERSION = "0.1.0";
```

`event-atlas/packages/core/src/index.ts`:

```ts
export { CORE_VERSION } from "./version.js";
```

- [ ] **Step 7: Run the smoke test**

Run:

```bash
npm test -- packages/core/src/version.test.ts
```

Expected: PASS, 1 test passed.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts .gitignore LICENSE NOTICE packages/core
git commit -m "chore: scaffold event-atlas core workspace"
```

---

### Task 2: Define and validate the project schema

**Files:**
- Create: `event-atlas/packages/schema/package.json`
- Create: `event-atlas/packages/schema/src/project-schema.ts`
- Create: `event-atlas/packages/schema/src/validate.ts`
- Create: `event-atlas/packages/schema/src/fixtures.ts`
- Create: `event-atlas/packages/schema/src/index.ts`
- Test: `event-atlas/packages/schema/src/validate.test.ts`
- Modify: `event-atlas/package.json`
- Modify: `event-atlas/tsconfig.json` (no change expected; paths are already present)

**Interfaces:**
- Consumes: nothing.
- Produces:
  - Types: `AtlasProject`, `Entity`, `Place`, `AtlasEvent`, `Route`, `RegionSeries`, `Layer`, `Story`, `Source`, `MediaRef`, `BasemapRef`, `LayerStyle`, `Geometry`.
  - `ProjectSchema: TObject`.
  - `validateProject(value: unknown): ValidationResult`.
  - `ValidationResult = { ok: true; project: AtlasProject } | { ok: false; errors: string[] }`.
  - Fixture: `minimalProject(): AtlasProject`.

- [ ] **Step 1: Create schema package metadata**

`event-atlas/packages/schema/package.json`:

```json
{
  "name": "@event-atlas/schema",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts --clean"
  },
  "dependencies": {
    "@sinclair/typebox": "^0.34.0"
  }
}
```

Modify the root `package.json` build script so schema builds first:

```json
"build": "npm run build -w @event-atlas/schema && npm run build -w @event-atlas/core"
```

- [ ] **Step 2: Write the failing validation tests**

`event-atlas/packages/schema/src/validate.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { minimalProject } from "./fixtures.js";
import { validateProject } from "./validate.js";

describe("validateProject", () => {
  test("accepts a minimal valid project", () => {
    const result = validateProject(minimalProject());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.project.title).toBe("Minimal atlas");
  });

  test("reports a missing title with its path", () => {
    const value = minimalProject() as Record<string, unknown>;
    delete value.title;
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("title"))).toBe(true);
  });

  test("rejects an unknown projection", () => {
    const value = minimalProject();
    (value.map as { projection: string }).projection = "globe";
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("projection"))).toBe(true);
  });

  test("rejects an event without a time", () => {
    const value = minimalProject();
    value.events.push({
      id: "evt-1",
      type: "outbreak",
      title: "First case",
    } as never);
    const result = validateProject(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((error) => error.includes("time"))).toBe(true);
  });
});
```

- [ ] **Step 3: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/schema/src/validate.test.ts
```

Expected: FAIL because `fixtures.ts` and `validate.ts` do not exist.

- [ ] **Step 4: Write the schema**

`event-atlas/packages/schema/src/project-schema.ts`:

```ts
import { type Static, Type } from "@sinclair/typebox";

const GeometrySchema = Type.Object(
  { type: Type.String(), coordinates: Type.Unknown() },
  { additionalProperties: true },
);

const LayerStyleSchema = Type.Object({
  color: Type.Optional(Type.String()),
  opacity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
  width: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  dash: Type.Optional(Type.Array(Type.Number({ minimum: 0 }))),
  size: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  label: Type.Optional(Type.Union([Type.Literal("none"), Type.Literal("always"), Type.Literal("auto")])),
});

export const EntitySchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  kind: Type.String({ minLength: 1 }),
  color: Type.Optional(Type.String()),
  description: Type.Optional(Type.String()),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export const PlaceSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  name: Type.String({ minLength: 1 }),
  coords: Type.Optional(Type.Tuple([Type.Number(), Type.Number()])),
  geometry: Type.Optional(GeometrySchema),
  parentId: Type.Optional(Type.String()),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export const MediaRefSchema = Type.Object({
  type: Type.Union([Type.Literal("image"), Type.Literal("video")]),
  src: Type.String({ minLength: 1 }),
  alt: Type.Optional(Type.String()),
  credit: Type.Optional(Type.String()),
  sourceId: Type.Optional(Type.String()),
});

export const AtlasEventSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  time: Type.String({ minLength: 1 }),
  endTime: Type.Optional(Type.String({ minLength: 1 })),
  placeId: Type.Optional(Type.String()),
  geometry: Type.Optional(GeometrySchema),
  type: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  summary: Type.Optional(Type.String()),
  entityIds: Type.Optional(Type.Array(Type.String())),
  magnitude: Type.Optional(Type.Number()),
  media: Type.Optional(Type.Array(MediaRefSchema)),
  sourceIds: Type.Optional(Type.Array(Type.String())),
  tags: Type.Optional(Type.Array(Type.String())),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export const RouteSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  entityId: Type.Optional(Type.String()),
  mode: Type.Union([Type.Literal("line"), Type.Literal("arrow"), Type.Literal("flow")]),
  points: Type.Array(
    Type.Object({
      time: Type.String({ minLength: 1 }),
      coords: Type.Tuple([Type.Number(), Type.Number()]),
    }),
    { minItems: 2 },
  ),
  style: Type.Optional(LayerStyleSchema),
  sourceIds: Type.Optional(Type.Array(Type.String())),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export const RegionSeriesSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  placeId: Type.Optional(Type.String()),
  geometry: Type.Optional(GeometrySchema),
  scale: Type.Object({
    type: Type.Union([Type.Literal("categorical"), Type.Literal("sequential")]),
    stops: Type.Array(Type.Object({ value: Type.Union([Type.String(), Type.Number()]), color: Type.String() })),
  }),
  states: Type.Array(
    Type.Object({
      time: Type.String({ minLength: 1 }),
      value: Type.Union([Type.String(), Type.Number()]),
      entityId: Type.Optional(Type.String()),
      label: Type.Optional(Type.String()),
    }),
    { minItems: 1 },
  ),
  sourceIds: Type.Optional(Type.Array(Type.String())),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export const LayerSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  kind: Type.Union([Type.Literal("points"), Type.Literal("routes"), Type.Literal("regions")]),
  from: Type.Union([Type.Literal("events"), Type.Literal("routes"), Type.Literal("regions")]),
  filter: Type.Optional(
    Type.Object({
      types: Type.Optional(Type.Array(Type.String())),
      entityIds: Type.Optional(Type.Array(Type.String())),
      tags: Type.Optional(Type.Array(Type.String())),
    }),
  ),
  style: Type.Optional(LayerStyleSchema),
  visible: Type.Optional(Type.Boolean()),
});

export const StorySchema = Type.Object({
  auto: Type.Optional(
    Type.Object({
      gapMs: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
      maxScenes: Type.Optional(Type.Integer({ minimum: 1 })),
      minSceneSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
      maxSceneSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
    }),
  ),
  scenes: Type.Optional(
    Type.Array(
      Type.Object({
        id: Type.String({ minLength: 1 }),
        from: Type.String({ minLength: 1 }),
        to: Type.String({ minLength: 1 }),
        title: Type.Optional(Type.String()),
        subtitle: Type.Optional(Type.String()),
        caption: Type.Optional(Type.String()),
        layers: Type.Optional(Type.Array(Type.String())),
        camera: Type.Optional(
          Type.Object({
            bbox: Type.Optional(Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()])),
            center: Type.Optional(Type.Tuple([Type.Number(), Type.Number()])),
            zoom: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
          }),
        ),
        durationSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
      }),
    ),
  ),
});

export const SourceSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
  url: Type.Optional(Type.String()),
  author: Type.Optional(Type.String()),
  license: Type.Optional(Type.String()),
  accessedAt: Type.Optional(Type.String()),
});

export const BasemapSchema = Type.Object({
  kind: Type.Union([Type.Literal("geojson"), Type.Literal("raster")]),
  src: Type.String({ minLength: 1 }),
  attribution: Type.Optional(Type.String()),
  bbox: Type.Optional(Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()])),
});

export const ProjectSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  version: Type.Literal(1),
  title: Type.String({ minLength: 1 }),
  summary: Type.Optional(Type.String()),
  time: Type.Object({ start: Type.String({ minLength: 1 }), end: Type.String({ minLength: 1 }) }),
  map: Type.Object({
    bbox: Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()]),
    projection: Type.Union([Type.Literal("equirectangular"), Type.Literal("mercator"), Type.Literal("albers")]),
    projectionParams: Type.Optional(Type.Record(Type.String(), Type.Number())),
    basemap: BasemapSchema,
  }),
  entities: Type.Array(EntitySchema),
  places: Type.Array(PlaceSchema),
  events: Type.Array(AtlasEventSchema),
  routes: Type.Array(RouteSchema),
  regions: Type.Array(RegionSeriesSchema),
  layers: Type.Array(LayerSchema),
  story: Type.Optional(StorySchema),
  sources: Type.Array(SourceSchema),
  extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
});

export type Geometry = Static<typeof GeometrySchema>;
export type Entity = Static<typeof EntitySchema>;
export type Place = Static<typeof PlaceSchema>;
export type AtlasEvent = Static<typeof AtlasEventSchema>;
export type Route = Static<typeof RouteSchema>;
export type RegionSeries = Static<typeof RegionSeriesSchema>;
export type Layer = Static<typeof LayerSchema>;
export type Story = Static<typeof StorySchema>;
export type Source = Static<typeof SourceSchema>;
export type MediaRef = Static<typeof MediaRefSchema>;
export type BasemapRef = Static<typeof BasemapSchema>;
export type LayerStyle = Static<typeof LayerStyleSchema>;
export type AtlasProject = Static<typeof ProjectSchema>;
```

- [ ] **Step 5: Write the validator and fixture**

`event-atlas/packages/schema/src/validate.ts`:

```ts
import { TypeCompiler } from "@sinclair/typebox/compiler";

import { ProjectSchema, type AtlasProject } from "./project-schema.js";

const compiled = TypeCompiler.Compile(ProjectSchema);

export type ValidationResult =
  | { ok: true; project: AtlasProject }
  | { ok: false; errors: string[] };

export function validateProject(value: unknown): ValidationResult {
  if (compiled.Check(value)) return { ok: true, project: value as AtlasProject };
  return {
    ok: false,
    errors: [...compiled.Errors(value)].map((error) => `${error.path || "/"}: ${error.message}`),
  };
}
```

`event-atlas/packages/schema/src/fixtures.ts`:

```ts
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
```

`event-atlas/packages/schema/src/index.ts`:

```ts
export * from "./project-schema.js";
export { validateProject, type ValidationResult } from "./validate.js";
export { minimalProject } from "./fixtures.js";
```

- [ ] **Step 6: Install TypeBox and run the tests**

Run:

```bash
npm install
npm test -- packages/schema/src/validate.test.ts
```

Expected: PASS, 4 tests passed.

- [ ] **Step 7: Build both packages**

Run:

```bash
npm run build
```

Expected: schema and core build to their `dist/` directories without errors.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json packages/schema
git commit -m "feat: add validated project schema"
```

---

### Task 3: Parse project time deterministically

**Files:**
- Create: `event-atlas/packages/core/src/time.ts`
- Test: `event-atlas/packages/core/src/time.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `parseTime(input: string | number): number` — returns UTC epoch milliseconds.
  - `AtlasTimeError extends Error` with `input: string | number`.

- [ ] **Step 1: Write the failing time tests**

`event-atlas/packages/core/src/time.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { AtlasTimeError, parseTime } from "./time.js";

describe("parseTime", () => {
  test("parses a date-only ISO string as UTC midnight", () => {
    expect(parseTime("2020-02-29")).toBe(Date.UTC(2020, 1, 29));
  });

  test("parses time, milliseconds and timezone offset", () => {
    expect(parseTime("2020-01-01T08:00:00.500+08:00")).toBe(Date.UTC(2020, 0, 1, 0, 0, 0, 500));
  });

  test("keeps numeric epoch input", () => {
    expect(parseTime(123456789)).toBe(123456789);
  });

  test("rejects an impossible calendar date", () => {
    expect(() => parseTime("2021-02-29")).toThrow(AtlasTimeError);
  });

  test("rejects BCE and malformed years", () => {
    expect(() => parseTime("-0001-01-01")).toThrow(AtlasTimeError);
    expect(() => parseTime("120-01-01")).toThrow(AtlasTimeError);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/time.test.ts
```

Expected: FAIL because `time.ts` does not exist.

- [ ] **Step 3: Implement the parser**

`event-atlas/packages/core/src/time.ts`:

```ts
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export class AtlasTimeError extends Error {
  constructor(readonly input: string | number, reason: string) {
    super(`Invalid project time ${JSON.stringify(input)}: ${reason}`);
    this.name = "AtlasTimeError";
  }
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseTime(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new AtlasTimeError(input, "must be a finite number");
    return input;
  }

  const match = ISO.exec(input);
  if (!match) throw new AtlasTimeError(input, "expected ISO 8601 date or datetime");

  const [, y, mo, d, h = "0", mi = "0", s = "0", ms = "0", zone] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  const millis = Number(ms.padEnd(3, "0"));

  if (year < 1 || year > 9999) throw new AtlasTimeError(input, "year must be 0001–9999");
  if (month < 1 || month > 12) throw new AtlasTimeError(input, "month must be 01–12");
  if (day < 1 || day > daysInMonth(year, month)) throw new AtlasTimeError(input, "day is out of range");
  if (hour > 23 || minute > 59 || second > 59) throw new AtlasTimeError(input, "time is out of range");

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, millis);
  let stamp = date.getTime();

  if (zone && zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    const [zoneHour, zoneMinute] = zone.slice(1).split(":").map(Number);
    if (zoneHour > 23 || zoneMinute > 59) throw new AtlasTimeError(input, "timezone offset is out of range");
    stamp -= sign * (zoneHour * 60 + zoneMinute) * 60_000;
  }

  return stamp;
}
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export { AtlasTimeError, parseTime } from "./time.js";
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/time.test.ts
npm run typecheck
```

Expected: PASS, 5 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/time.ts packages/core/src/time.test.ts packages/core/src/index.ts
git commit -m "feat: add deterministic project time parsing"
```

---

### Task 4: Add projections and bounding boxes

**Files:**
- Create: `event-atlas/packages/core/src/geo.ts`
- Test: `event-atlas/packages/core/src/geo.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject["map"]` from `@event-atlas/schema`.
- Produces:
  - `type BBox = [number, number, number, number]`.
  - `projectPoint(map: AtlasProject["map"], lon: number, lat: number): [number, number]`.
  - `unprojectPoint(map: AtlasProject["map"], x: number, y: number): [number, number]`.
  - `geometryBBox(geometry: Geometry | undefined): BBox | null`.
  - `placeBBox(place: Place | undefined): BBox | null`.
  - `fitBBox(bbox: BBox, width: number, height: number, padding?: number): { s: number; tx: number; ty: number }`.

- [ ] **Step 1: Write the failing geo tests**

`event-atlas/packages/core/src/geo.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import type { AtlasProject, Geometry } from "@event-atlas/schema";

import { fitBBox, geometryBBox, projectPoint, unprojectPoint } from "./geo.js";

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
    expect(view.ty - 30 * view.s).toBeLessThan(view.ty - 40 * view.s);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/geo.test.ts
```

Expected: FAIL because `geo.ts` does not exist.

- [ ] **Step 3: Implement projections and bbox helpers**

`event-atlas/packages/core/src/geo.ts`:

```ts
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
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export {
  fitBBox,
  geometryBBox,
  placeBBox,
  projectPoint,
  unprojectPoint,
  type BBox,
} from "./geo.js";
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/geo.test.ts
npm run typecheck
```

Expected: PASS, 5 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/geo.ts packages/core/src/geo.test.ts packages/core/src/index.ts
git commit -m "feat: add projections and bbox helpers"
```

---

### Task 5: Index projects and reduce state at a time

**Files:**
- Create: `event-atlas/packages/core/src/index-project.ts`
- Create: `event-atlas/packages/core/src/state.ts`
- Test: `event-atlas/packages/core/src/state.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject`, `parseTime`, `BBox`, `placeBBox`, `geometryBBox`.
- Produces:
  - `AtlasDataError extends Error` with `path: string`.
  - `ProjectIndex` with `project`, `events`, `routes`, `regions`, `places`, `entities`, and per-item time arrays.
  - `indexProject(project: AtlasProject): ProjectIndex`.
  - `upperBound(values: number[], target: number): number`.
  - `stateAt(index: ProjectIndex, projectTime: number): MapSnapshot`.
  - `MapSnapshot = { events: AtlasEvent[]; routes: RouteState[]; regions: RegionState[] }`.
  - `RouteState = { route: Route; progress: number }`.
  - `RegionState = { series: RegionSeries; value: string | number; entityId?: string; label?: string }`.

- [ ] **Step 1: Write the failing state tests**

`event-atlas/packages/core/src/state.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { AtlasDataError, indexProject } from "./index-project.js";
import { stateAt, upperBound } from "./state.js";

function projectWithData() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.events.push(
    { id: "early", time: "2020-01-10", placeId: "beijing", type: "outbreak", title: "Early case" },
    { id: "late", time: "2020-03-10", placeId: "beijing", type: "policy", title: "Late policy" },
  );
  project.routes.push({
    id: "route-1",
    mode: "arrow",
    points: [
      { time: "2020-02-01", coords: [116.4, 39.9] },
      { time: "2020-02-11", coords: [121.5, 31.2] },
    ],
  });
  project.regions.push({
    id: "region-1",
    placeId: "beijing",
    scale: { type: "categorical", stops: [{ value: "low", color: "#00ff00" }] },
    states: [
      { time: "2020-02-01", value: "low" },
      { time: "2020-04-01", value: "high" },
    ],
  });
  return project;
}

describe("stateAt", () => {
  test("events accumulate and respect endTime", () => {
    const project = projectWithData();
    project.events[0]!.endTime = "2020-02-01";
    const index = indexProject(project);
    expect(stateAt(index, Date.UTC(2020, 0, 15)).events.map((event) => event.id)).toEqual(["early"]);
    expect(stateAt(index, Date.UTC(2020, 1, 15)).events).toEqual([]);
    expect(stateAt(index, Date.UTC(2020, 2, 15)).events.map((event) => event.id)).toEqual(["late"]);
  });

  test("route progress interpolates by time and clamps after the last point", () => {
    const index = indexProject(projectWithData());
    expect(stateAt(index, Date.UTC(2020, 0, 15)).routes).toEqual([]);
    const mid = stateAt(index, Date.UTC(2020, 1, 6)).routes[0]!;
    expect(mid.progress).toBeCloseTo(0.5);
    const end = stateAt(index, Date.UTC(2020, 2, 1)).routes[0]!;
    expect(end.progress).toBe(1);
  });

  test("region state uses the latest entry", () => {
    const index = indexProject(projectWithData());
    expect(stateAt(index, Date.UTC(2020, 0, 20)).regions).toEqual([]);
    expect(stateAt(index, Date.UTC(2020, 1, 15)).regions[0]!.value).toBe("low");
    expect(stateAt(index, Date.UTC(2020, 3, 15)).regions[0]!.value).toBe("high");
  });

  test("upperBound finds the first greater timestamp", () => {
    expect(upperBound([1, 3, 3, 5], 3)).toBe(3);
    expect(upperBound([], 1)).toBe(0);
  });

  test("rejects dangling references and unsorted route times", () => {
    const dangling = projectWithData();
    dangling.events[0]!.placeId = "missing";
    expect(() => indexProject(dangling)).toThrow(AtlasDataError);

    const unsorted = projectWithData();
    unsorted.routes[0]!.points.reverse();
    expect(() => indexProject(unsorted)).toThrow(AtlasDataError);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/state.test.ts
```

Expected: FAIL because `index-project.ts` and `state.ts` do not exist.

- [ ] **Step 3: Implement indexing and validation**

`event-atlas/packages/core/src/index-project.ts`:

```ts
import type { AtlasEvent, AtlasProject, Entity, Place, RegionSeries, Route } from "@event-atlas/schema";

import { parseTime } from "./time.js";

export class AtlasDataError extends Error {
  constructor(readonly path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = "AtlasDataError";
  }
}

export interface ProjectIndex {
  project: AtlasProject;
  events: AtlasEvent[];
  routes: Route[];
  regions: RegionSeries[];
  places: Map<string, Place>;
  entities: Map<string, Entity>;
  eventTimes: number[];
  routeTimes: Map<string, number[]>;
  regionTimes: Map<string, number[]>;
}

function uniqueMap<T extends { id: string }>(items: T[], path: string, label: string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) throw new AtlasDataError(`${path}.${item.id}`, `${label} id is duplicated`);
    map.set(item.id, item);
  }
  return map;
}

function assertTimeOrder(times: number[], path: string): void {
  for (let i = 1; i < times.length; i++) {
    if (times[i]! < times[i - 1]!) throw new AtlasDataError(path, "timestamps must be sorted ascending");
  }
}

export function indexProject(project: AtlasProject): ProjectIndex {
  const places = uniqueMap(project.places, "places", "place");
  const entities = uniqueMap(project.entities, "entities", "entity");

  const sortedEvents = [...project.events].sort(
    (a, b) => parseTime(a.time) - parseTime(b.time) || a.id.localeCompare(b.id),
  );

  for (const event of sortedEvents) {
    if (event.placeId && !places.has(event.placeId)) {
      throw new AtlasDataError(`events.${event.id}.placeId`, "references an unknown place");
    }
    for (const entityId of event.entityIds ?? []) {
      if (!entities.has(entityId)) throw new AtlasDataError(`events.${event.id}.entityIds`, `unknown entity ${entityId}`);
    }
    if (event.endTime !== undefined && parseTime(event.endTime) < parseTime(event.time)) {
      throw new AtlasDataError(`events.${event.id}.endTime`, "endTime must not precede time");
    }
  }

  const routeTimes = new Map<string, number[]>();
  for (const route of project.routes) {
    const times = route.points.map((point) => parseTime(point.time));
    assertTimeOrder(times, `routes.${route.id}.points`);
    routeTimes.set(route.id, times);
    if (route.entityId && !entities.has(route.entityId)) {
      throw new AtlasDataError(`routes.${route.id}.entityId`, "references an unknown entity");
    }
  }

  const regionTimes = new Map<string, number[]>();
  for (const series of project.regions) {
    if (series.placeId && !places.has(series.placeId)) {
      throw new AtlasDataError(`regions.${series.id}.placeId`, "references an unknown place");
    }
    const times = series.states.map((state) => parseTime(state.time));
    assertTimeOrder(times, `regions.${series.id}.states`);
    regionTimes.set(series.id, times);
    for (const state of series.states) {
      if (state.entityId && !entities.has(state.entityId)) {
        throw new AtlasDataError(`regions.${series.id}.states`, "references an unknown entity");
      }
    }
  }

  return {
    project,
    events: sortedEvents,
    routes: project.routes,
    regions: project.regions,
    places,
    entities,
    eventTimes: sortedEvents.map((event) => parseTime(event.time)),
    routeTimes,
    regionTimes,
  };
}
```

- [ ] **Step 4: Implement state reduction**

`event-atlas/packages/core/src/state.ts`:

```ts
import type { AtlasEvent, RegionSeries, Route } from "@event-atlas/schema";

import type { ProjectIndex } from "./index-project.js";
import { parseTime } from "./time.js";

export interface RouteState {
  route: Route;
  progress: number;
}

export interface RegionState {
  series: RegionSeries;
  value: string | number;
  entityId?: string;
  label?: string;
}

export interface MapSnapshot {
  events: AtlasEvent[];
  routes: RouteState[];
  regions: RegionState[];
}

export function upperBound(values: number[], target: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (values[mid]! <= target) low = mid + 1;
    else high = mid;
  }
  return low;
}

function routeStateAt(route: Route, times: number[], time: number): RouteState | null {
  if (time < times[0]!) return null;
  let segment = upperBound(times, time) - 1;
  if (segment >= times.length - 1) return { route, progress: 1 };
  segment = Math.max(0, segment);
  const start = times[segment]!;
  const end = times[segment + 1]!;
  const fraction = end === start ? 1 : (time - start) / (end - start);
  return { route, progress: (segment + Math.min(1, Math.max(0, fraction))) / (times.length - 1) };
}

function regionStateAt(series: RegionSeries, times: number[], time: number): RegionState | null {
  const index = upperBound(times, time) - 1;
  if (index < 0) return null;
  const state = series.states[index]!;
  return { series, value: state.value, entityId: state.entityId, label: state.label };
}

export function stateAt(index: ProjectIndex, projectTime: number): MapSnapshot {
  const eventCount = upperBound(index.eventTimes, projectTime);
  const visible = index.events.slice(0, eventCount).filter((event) => {
    if (!event.endTime) return true;
    return parseTime(event.endTime) >= projectTime;
  });
  const routes = index.routes
    .map((route) => routeStateAt(route, index.routeTimes.get(route.id)!, projectTime))
    .filter((value): value is RouteState => value !== null);
  const regions = index.regions
    .map((series) => regionStateAt(series, index.regionTimes.get(series.id)!, projectTime))
    .filter((value): value is RegionState => value !== null);
  return { events: visible, routes, regions };
}
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export { AtlasDataError, indexProject, type ProjectIndex } from "./index-project.js";
export {
  stateAt,
  upperBound,
  type MapSnapshot,
  type RegionState,
  type RouteState,
} from "./state.js";
```

- [ ] **Step 5: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/state.test.ts
npm run typecheck
```

Expected: PASS, 5 tests passed; typecheck exits 0.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/index-project.ts packages/core/src/state.ts packages/core/src/state.test.ts packages/core/src/index.ts
git commit -m "feat: index projects and reduce time-based map state"
```

---

### Task 6: Build automatic narrative plans

**Files:**
- Create: `event-atlas/packages/core/src/narrative.ts`
- Test: `event-atlas/packages/core/src/narrative.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject`, `ProjectIndex`, `parseTime`, `BBox`, `geometryBBox`, `placeBBox`.
- Produces:
  - `NarrativeScene` with `id`, `start`, `end`, `projectFrom`, `projectTo`, `camera: BBox`, `layerIds: string[]`, optional `title`, `subtitle`, `caption`.
  - `NarrativePlan = { duration: number; scenes: NarrativeScene[] }`.
  - `NarrativeMoment = { scene: NarrativeScene; projectTime: number; progress: number }`.
  - `buildNarrative(project: AtlasProject, index: ProjectIndex, options?: NarrativeOptions): NarrativePlan`.
  - `narrativeAt(plan: NarrativePlan, presentationTime: number): NarrativeMoment`.
  - `presentationTimeForProject(plan: NarrativePlan, projectTime: number): number`.

- [ ] **Step 1: Write the failing narrative tests**

`event-atlas/packages/core/src/narrative.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { indexProject } from "./index-project.js";
import { buildNarrative, narrativeAt, presentationTimeForProject } from "./narrative.js";

function projectWithEvents() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.places.push({ id: "shanghai", name: "Shanghai", coords: [121.5, 31.2] });
  project.events.push(
    { id: "a", time: "2020-01-10", placeId: "beijing", type: "outbreak", title: "A" },
    { id: "b", time: "2020-06-10", placeId: "shanghai", type: "outbreak", title: "B" },
  );
  project.layers.push({ id: "points-main", kind: "points", from: "events" });
  return project;
}

describe("buildNarrative", () => {
  test("creates a full-map scene for a project without changes", () => {
    const project = minimalProject();
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes).toHaveLength(1);
    expect(plan.scenes[0]!.camera).toEqual(project.map.bbox);
    expect(plan.duration).toBe(5);
  });

  test("clusters changes, caps scenes and keeps cameras on data", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project), { maxScenes: 2 });
    expect(plan.scenes.length).toBeLessThanOrEqual(2);
    expect(plan.scenes[0]!.camera[0]).toBeLessThanOrEqual(116.4);
    expect(plan.scenes[0]!.camera[2]).toBeGreaterThanOrEqual(116.4);
    expect(plan.scenes.at(-1)!.layerIds).toEqual(["points-main"]);
  });

  test("uses authored scenes and fills gaps", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "beijing-scene", from: "2020-01-05", to: "2020-01-20", durationSeconds: 3, title: "Beijing" },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes.find((scene) => scene.id === "beijing-scene")?.title).toBe("Beijing");
    expect(plan.scenes[0]!.start).toBe(0);
    expect(plan.scenes.at(-1)!.end).toBe(plan.duration);
    expect(plan.scenes.length).toBeGreaterThanOrEqual(2);
  });
});

describe("narrativeAt", () => {
  test("maps presentation time to project time and clamps at the end", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project));
    const middle = narrativeAt(plan, plan.duration / 2);
    expect(middle.projectTime).toBeGreaterThan(Date.UTC(2020, 0, 1));
    expect(middle.projectTime).toBeLessThan(Date.UTC(2020, 11, 31));
    const end = narrativeAt(plan, plan.duration + 100);
    expect(end.scene).toBe(plan.scenes.at(-1));
    expect(end.progress).toBe(1);
  });

  test("inverts a project time inside a scene", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project));
    const scene = plan.scenes[0]!;
    const projectTime = (scene.projectFrom + scene.projectTo) / 2;
    const presentation = presentationTimeForProject(plan, projectTime);
    expect(narrativeAt(plan, presentation).projectTime).toBeCloseTo(projectTime, -2);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/narrative.test.ts
```

Expected: FAIL because `narrative.ts` does not exist.

- [ ] **Step 3: Implement the narrative planner**

`event-atlas/packages/core/src/narrative.ts`:

```ts
import type { AtlasProject, Story } from "@event-atlas/schema";

import { type BBox, geometryBBox, placeBBox } from "./geo.js";
import type { ProjectIndex } from "./index-project.js";
import { parseTime } from "./time.js";

export interface NarrativeScene {
  id: string;
  start: number;
  end: number;
  projectFrom: number;
  projectTo: number;
  camera: BBox;
  layerIds: string[];
  title?: string;
  subtitle?: string;
  caption?: string;
}

export interface NarrativePlan {
  duration: number;
  scenes: NarrativeScene[];
}

export interface NarrativeMoment {
  scene: NarrativeScene;
  projectTime: number;
  progress: number;
}

export interface NarrativeOptions {
  gapMs?: number;
  maxScenes?: number;
  minSceneSeconds?: number;
  maxSceneSeconds?: number;
}

interface Change {
  id: string;
  time: number;
  weight: number;
  bbox: BBox;
}

interface Cluster {
  changes: Change[];
  start: number;
  end: number;
  bbox: BBox;
}

const DEFAULTS = {
  maxScenes: 40,
  minSceneSeconds: 1.2,
  maxSceneSeconds: 4,
};

function unionBBox(a: BBox, b: BBox): BBox {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

function paddedBBox(bbox: BBox, fallback: BBox): BBox {
  const [minX, minY, maxX, maxY] = bbox;
  if (maxX - minX > 1e-9 || maxY - minY > 1e-9) {
    const padX = Math.max((maxX - minX) * 0.18, 0.1);
    const padY = Math.max((maxY - minY) * 0.18, 0.1);
    return [minX - padX, minY - padY, maxX + padX, maxY + padY];
  }
  const spanX = Math.max(fallback[2] - fallback[0], 1e-9);
  const spanY = Math.max(fallback[3] - fallback[1], 1e-9);
  const padX = Math.max(spanX * 0.08, 0.1);
  const padY = Math.max(spanY * 0.08, 0.1);
  return [minX - padX, minY - padY, maxX + padX, maxY + padY];
}

function collectChanges(project: AtlasProject, index: ProjectIndex): Change[] {
  const changes: Change[] = [];
  for (const event of index.events) {
    const place = event.placeId ? index.places.get(event.placeId) : undefined;
    const bbox = geometryBBox(event.geometry) ?? placeBBox(place) ?? project.map.bbox;
    changes.push({ id: `event:${event.id}`, time: parseTime(event.time), weight: 1, bbox });
  }
  for (const route of index.routes) {
    const times = index.routeTimes.get(route.id)!;
    for (let i = 1; i < route.points.length; i++) {
      const [lon, lat] = route.points[i]!.coords;
      changes.push({ id: `route:${route.id}:${i}`, time: times[i]!, weight: 1, bbox: [lon, lat, lon, lat] });
    }
  }
  for (const series of index.regions) {
    const place = series.placeId ? index.places.get(series.placeId) : undefined;
    const bbox = geometryBBox(series.geometry) ?? placeBBox(place) ?? project.map.bbox;
    for (const state of series.states) {
      changes.push({ id: `region:${series.id}:${state.time}`, time: parseTime(state.time), weight: 1, bbox });
    }
  }
  return changes.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

function buildClusters(project: AtlasProject, changes: Change[], gapMs: number, maxScenes: number): Cluster[] {
  if (!changes.length) {
    return [{ changes: [], start: 0, end: 0, bbox: project.map.bbox }];
  }
  const clusters: Cluster[] = [];
  for (const change of changes) {
    const last = clusters.at(-1);
    if (!last || change.time - last.end > gapMs) {
      clusters.push({ changes: [change], start: change.time, end: change.time, bbox: change.bbox });
    } else {
      last.changes.push(change);
      last.end = change.time;
      last.bbox = unionBBox(last.bbox, change.bbox);
    }
  }
  while (clusters.length > maxScenes) {
    let mergeAt = 0;
    let smallestGap = Infinity;
    for (let i = 1; i < clusters.length; i++) {
      const gap = clusters[i]!.start - clusters[i - 1]!.end;
      if (gap < smallestGap) {
        smallestGap = gap;
        mergeAt = i;
      }
    }
    const left = clusters[mergeAt - 1]!;
    const right = clusters[mergeAt]!;
    clusters.splice(mergeAt - 1, 2, {
      changes: [...left.changes, ...right.changes],
      start: left.start,
      end: right.end,
      bbox: unionBBox(left.bbox, right.bbox),
    });
  }
  return clusters;
}

function sceneDuration(weight: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, 1 + Math.sqrt(weight) * 0.6));
}

function storyCameraBBox(project: AtlasProject, scene: NonNullable<Story["scenes"]>[number]): BBox {
  if (scene.camera?.bbox) return scene.camera.bbox;
  if (scene.camera?.center) {
    const spanX = (project.map.bbox[2] - project.map.bbox[0]) / (scene.camera.zoom ?? 1);
    const spanY = (project.map.bbox[3] - project.map.bbox[1]) / (scene.camera.zoom ?? 1);
    return [
      scene.camera.center[0] - spanX / 2,
      scene.camera.center[1] - spanY / 2,
      scene.camera.center[0] + spanX / 2,
      scene.camera.center[1] + spanY / 2,
    ];
  }
  return project.map.bbox;
}

export function buildNarrative(
  project: AtlasProject,
  index: ProjectIndex,
  options: NarrativeOptions = {},
): NarrativePlan {
  const projectStart = parseTime(project.time.start);
  const projectEnd = parseTime(project.time.end);
  const minDuration = options.minSceneSeconds ?? DEFAULTS.minSceneSeconds;
  const maxDuration = options.maxSceneSeconds ?? DEFAULTS.maxSceneSeconds;
  const layerIds = project.layers.filter((layer) => layer.visible !== false).map((layer) => layer.id);

  const authored = project.story?.scenes;
  if (authored?.length) {
    const scenes = [...authored]
      .sort((a, b) => parseTime(a.from) - parseTime(b.from))
      .map((scene, i) => ({
        id: scene.id,
        title: scene.title,
        subtitle: scene.subtitle,
        caption: scene.caption,
        projectFrom: Math.max(projectStart, parseTime(scene.from)),
        projectTo: Math.min(projectEnd, parseTime(scene.to)),
        duration: scene.durationSeconds ?? 5,
        camera: storyCameraBBox(project, scene),
        layerIds: scene.layers ?? layerIds,
        order: i,
      }));
    const filled: Array<NarrativeScene & { duration?: number }> = [];
    let cursor = projectStart;
    for (const scene of scenes) {
      if (scene.projectFrom > cursor) {
        filled.push({
          id: `gap-${scene.id}`,
          start: 0,
          end: 0,
          projectFrom: cursor,
          projectTo: scene.projectFrom,
          camera: project.map.bbox,
          layerIds,
          duration: 3,
        });
      }
      filled.push({ ...scene, start: 0, end: 0 });
      cursor = Math.max(cursor, scene.projectTo);
    }
    if (cursor < projectEnd) {
      filled.push({
        id: "gap-end",
        start: 0,
        end: 0,
        projectFrom: cursor,
        projectTo: projectEnd,
        camera: project.map.bbox,
        layerIds,
        duration: 3,
      });
    }
    let elapsed = 0;
    const timeline = filled.map((scene) => {
      const duration = Math.max(0.1, (scene as { duration?: number }).duration ?? 5);
      const result: NarrativeScene = { ...scene, start: elapsed, end: elapsed + duration };
      delete (result as { duration?: number }).duration;
      elapsed += duration;
      return result;
    });
    return { duration: elapsed, scenes: timeline };
  }

  const gapMs = options.gapMs ?? Math.max(1, (projectEnd - projectStart) / 80);
  const clusters = buildClusters(project, collectChanges(project, index), gapMs, options.maxScenes ?? DEFAULTS.maxScenes);
  let elapsed = 0;
  const scenes = clusters.map((cluster, i) => {
    const duration = cluster.changes.length === 0 ? 5 : sceneDuration(cluster.changes.length, minDuration, maxDuration);
    const projectFrom = i === 0 ? projectStart : cluster.start;
    const projectTo = i === clusters.length - 1 ? projectEnd : clusters[i + 1]!.start;
    const result: NarrativeScene = {
      id: `scene-${i + 1}`,
      start: elapsed,
      end: elapsed + duration,
      projectFrom,
      projectTo: Math.max(projectFrom, projectTo),
      camera: cluster.changes.length ? paddedBBox(cluster.bbox, project.map.bbox) : project.map.bbox,
      layerIds,
    };
    elapsed += duration;
    return result;
  });
  return { duration: elapsed, scenes };
}

export function narrativeAt(plan: NarrativePlan, presentationTime: number): NarrativeMoment {
  const time = Math.min(Math.max(0, presentationTime), plan.duration);
  const scene = plan.scenes.find((candidate) => time < candidate.end) ?? plan.scenes.at(-1)!;
  const span = Math.max(1e-9, scene.end - scene.start);
  const progress = Math.min(1, Math.max(0, (time - scene.start) / span));
  return {
    scene,
    projectTime: scene.projectFrom + (scene.projectTo - scene.projectFrom) * progress,
    progress,
  };
}

export function presentationTimeForProject(plan: NarrativePlan, projectTime: number): number {
  const scene = plan.scenes.find((candidate) => projectTime <= candidate.projectTo) ?? plan.scenes.at(-1)!;
  const span = Math.max(1e-9, scene.projectTo - scene.projectFrom);
  const progress = Math.min(1, Math.max(0, (projectTime - scene.projectFrom) / span));
  return scene.start + (scene.end - scene.start) * progress;
}
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export {
  buildNarrative,
  narrativeAt,
  presentationTimeForProject,
  type NarrativeMoment,
  type NarrativeOptions,
  type NarrativePlan,
  type NarrativeScene,
} from "./narrative.js";
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/narrative.test.ts
npm run typecheck
```

Expected: PASS, 5 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/narrative.ts packages/core/src/narrative.test.ts packages/core/src/index.ts
git commit -m "feat: add deterministic automatic narrative planning"
```

---

### Task 7: Add camera transition math

**Files:**
- Create: `event-atlas/packages/core/src/camera.ts`
- Test: `event-atlas/packages/core/src/camera.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: `BBox`, `fitBBox`.
- Produces:
  - `CameraState = { centerX: number; centerY: number; zoom: number }`.
  - `targetCamera(bbox: BBox, viewportBBox: BBox): CameraState`.
  - `createCameraMove(from: CameraState, to: CameraState, durationSeconds?: number): CameraMove`.
  - `advanceCameraMove(move: CameraMove, dt: number, reducedMotion?: boolean): CameraMoveResult`.
  - `CameraMoveResult = { move: CameraMove; camera: CameraState; done: boolean }`.

- [ ] **Step 1: Write the failing camera tests**

`event-atlas/packages/core/src/camera.test.ts`:

```ts
import { describe, expect, test } from "vitest";

import { advanceCameraMove, createCameraMove, targetCamera } from "./camera.js";

const from = { centerX: 0, centerY: 0, zoom: 1 };
const to = { centerX: 10, centerY: 20, zoom: 3 };

describe("camera", () => {
  test("centers a target bbox", () => {
    const camera = targetCamera([100, 30, 110, 40], [0, 0, 1000, 600]);
    expect(camera.centerX).toBe(105);
    expect(camera.centerY).toBe(35);
    expect(camera.zoom).toBeGreaterThan(0);
  });

  test("reaches the target in bounded time", () => {
    const move = createCameraMove(from, to, 1);
    const start = advanceCameraMove(move, 0);
    expect(start.camera).toEqual(from);
    expect(start.done).toBe(false);

    const end = advanceCameraMove({ ...move, elapsed: 0.5 }, 0.5);
    expect(end.camera).toEqual(to);
    expect(end.done).toBe(true);
  });

  test("clamps overshoot and supports reduced motion", () => {
    const move = createCameraMove(from, to, 1);
    const end = advanceCameraMove(move, 3);
    expect(end.elapsed).toBe(1);
    expect(end.camera).toEqual(to);

    const reduced = advanceCameraMove(move, 1 / 60, true);
    expect(reduced.camera).toEqual(to);
    expect(reduced.done).toBe(true);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/camera.test.ts
```

Expected: FAIL because `camera.ts` does not exist.

- [ ] **Step 3: Implement camera math**

`event-atlas/packages/core/src/camera.ts`:

```ts
import { type BBox, fitBBox } from "./geo.js";

export interface CameraState {
  centerX: number;
  centerY: number;
  zoom: number;
}

export interface CameraMove {
  from: CameraState;
  to: CameraState;
  duration: number;
  elapsed: number;
}

export interface CameraMoveResult {
  move: CameraMove;
  camera: CameraState;
  done: boolean;
}

export function targetCamera(target: BBox, viewport: BBox): CameraState {
  const view = fitBBox(target, Math.max(1, viewport[2] - viewport[0]), Math.max(1, viewport[3] - viewport[1]));
  return {
    centerX: (target[0] + target[2]) / 2,
    centerY: (target[1] + target[3]) / 2,
    zoom: 1 / Math.max(view.s, 1e-9),
  };
}

export function createCameraMove(from: CameraState, to: CameraState, duration = 1.15): CameraMove {
  return {
    from: { ...from },
    to: { ...to },
    duration: Math.max(0, duration),
    elapsed: 0,
  };
}

export function advanceCameraMove(move: CameraMove, dt: number, reducedMotion = false): CameraMoveResult {
  const elapsed = Math.min(move.duration, move.elapsed + Math.max(0, dt));
  const progress = move.duration === 0 ? 1 : elapsed / move.duration;
  const eased = reducedMotion ? 1 : 1 - (1 - progress) ** 3;
  const mix = (a: number, b: number) => a + (b - a) * eased;
  return {
    move: { ...move, elapsed },
    camera: {
      centerX: mix(move.from.centerX, move.to.centerX),
      centerY: mix(move.from.centerY, move.to.centerY),
      zoom: mix(move.from.zoom, move.to.zoom),
    },
    done: reducedMotion || progress >= 1,
  };
}
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export {
  advanceCameraMove,
  createCameraMove,
  targetCamera,
  type CameraMove,
  type CameraMoveResult,
  type CameraState,
} from "./camera.js";
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/camera.test.ts
npm run typecheck
```

Expected: PASS, 3 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/camera.ts packages/core/src/camera.test.ts packages/core/src/index.ts
git commit -m "feat: add bounded camera transitions"
```

---

### Task 8: Add the framework-free controller

**Files:**
- Create: `event-atlas/packages/core/src/controller.ts`
- Test: `event-atlas/packages/core/src/controller.test.ts`
- Modify: `event-atlas/packages/core/src/index.ts`

**Interfaces:**
- Consumes: `AtlasProject`, `indexProject`, `buildNarrative`, `narrativeAt`, `presentationTimeForProject`, `stateAt`, `NarrativePlan`, `MapSnapshot`.
- Produces:
  - `createController(project: AtlasProject, options?: ControllerOptions): AtlasController`.
  - `ControllerFrame = { presentationTime; projectTime; scene; map; layerIds }`.
  - `AtlasController` methods from the spec: `duration`, `frame`, `play`, `pause`, `seek`, `seekProject`, `setLayers`, `on`, `destroy`.
  - `ControllerOptions = { reduceMotion?: boolean; narrative?: NarrativeOptions }`.
  - `ControllerEvent = "timechange" | "scenechange" | "playstatechange"`.
  - `Unsubscribe = () => void`.

- [ ] **Step 1: Write the failing controller tests**

`event-atlas/packages/core/src/controller.test.ts`:

```ts
import { describe, expect, test, vi } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { createController } from "./controller.js";

function projectWithEvents() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.events.push({
    id: "first",
    time: "2020-01-10",
    placeId: "beijing",
    type: "outbreak",
    title: "First case",
  });
  project.layers.push({ id: "points-main", kind: "points", from: "events" });
  return project;
}

describe("createController", () => {
  test("starts paused at presentation time zero", () => {
    const controller = createController(projectWithEvents());
    expect(controller.frame.presentationTime).toBe(0);
    expect(controller.frame.map.events).toEqual([]);
    controller.destroy();
  });

  test("advance moves time, emits changes and stops at the end", () => {
    const controller = createController(projectWithEvents(), { narrative: { maxScenes: 2 } });
    const timechange = vi.fn();
    const playstate = vi.fn();
    controller.on("timechange", timechange);
    controller.on("playstatechange", playstate);
    controller.play();
    controller.advance(0.5);
    expect(controller.frame.presentationTime).toBeCloseTo(0.5);
    expect(timechange).toHaveBeenCalled();
    controller.advance(controller.duration + 10);
    expect(controller.frame.presentationTime).toBe(controller.duration);
    expect(playstate).toHaveBeenLastCalledWith({ playing: false });
    controller.destroy();
  });

  test("seekProject maps into presentation time and shows the matching event", () => {
    const controller = createController(projectWithEvents());
    controller.seekProject("2020-01-10");
    expect(controller.frame.map.events.map((event) => event.id)).toEqual(["first"]);
    expect(controller.frame.presentationTime).toBeGreaterThan(0);
    controller.destroy();
  });

  test("setLayers filters the frame and unsubscribe works", () => {
    const controller = createController(projectWithEvents());
    controller.setLayers(["points-main"]);
    expect(controller.frame.layerIds).toEqual(["points-main"]);
    const handler = vi.fn();
    const off = controller.on("timechange", handler);
    off();
    controller.seek(1);
    expect(handler).not.toHaveBeenCalled();
    controller.destroy();
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```bash
npm test -- packages/core/src/controller.test.ts
```

Expected: FAIL because `controller.ts` does not exist.

- [ ] **Step 3: Implement the controller**

`event-atlas/packages/core/src/controller.ts`:

```ts
import type { AtlasProject } from "@event-atlas/schema";

import { indexProject } from "./index-project.js";
import {
  buildNarrative,
  narrativeAt,
  presentationTimeForProject,
  type NarrativeOptions,
  type NarrativeScene,
} from "./narrative.js";
import { type MapSnapshot, stateAt } from "./state.js";
import { parseTime } from "./time.js";

export type ControllerEvent = "timechange" | "scenechange" | "playstatechange";
export type Unsubscribe = () => void;

export interface ControllerOptions {
  reduceMotion?: boolean;
  narrative?: NarrativeOptions;
}

export interface ControllerFrame {
  presentationTime: number;
  projectTime: number;
  scene: NarrativeScene;
  map: MapSnapshot;
  layerIds: string[];
}

export interface AtlasController {
  readonly duration: number;
  readonly frame: ControllerFrame;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  seekProject(time: string | number): void;
  setLayers(ids: string[]): void;
  on(event: ControllerEvent, handler: (payload: unknown) => void): Unsubscribe;
  advance(dt: number): void;
  destroy(): void;
}

export function createController(project: AtlasProject, options: ControllerOptions = {}): AtlasController {
  const index = indexProject(project);
  const plan = buildNarrative(project, index, options.narrative);
  const listeners = new Map<ControllerEvent, Set<(payload: unknown) => void>>();
  let presentationTime = 0;
  let playing = false;
  let currentSceneId = "";
  let layerIds = project.layers.filter((layer) => layer.visible !== false).map((layer) => layer.id);
  let destroyed = false;

  function emit(event: ControllerEvent, payload: unknown): void {
    for (const handler of listeners.get(event) ?? []) handler(payload);
  }

  function frame(): ControllerFrame {
    const moment = narrativeAt(plan, presentationTime);
    return {
      presentationTime,
      projectTime: moment.projectTime,
      scene: moment.scene,
      map: stateAt(index, moment.projectTime),
      layerIds,
    };
  }

  function syncScene(): void {
    const sceneId = narrativeAt(plan, presentationTime).scene.id;
    if (sceneId !== currentSceneId) {
      currentSceneId = sceneId;
      emit("scenechange", frame());
    }
  }

  function setTime(next: number): void {
    presentationTime = Math.min(plan.duration, Math.max(0, next));
    syncScene();
    emit("timechange", frame());
  }

  function setPlaying(next: boolean): void {
    if (playing === next) return;
    playing = next;
    emit("playstatechange", { playing });
  }

  return {
    get duration() {
      return plan.duration;
    },
    get frame() {
      return frame();
    },
    get playing() {
      return playing;
    },
    play() {
      if (destroyed) return;
      if (presentationTime >= plan.duration) setTime(0);
      setPlaying(true);
    },
    pause() {
      setPlaying(false);
    },
    seek(seconds) {
      if (destroyed) return;
      setTime(seconds);
    },
    seekProject(time) {
      if (destroyed) return;
      setPlaying(false);
      setTime(presentationTimeForProject(plan, parseTime(time)));
    },
    setLayers(ids) {
      layerIds = [...new Set(ids)];
      emit("timechange", frame());
    },
    on(event, handler) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return () => set!.delete(handler);
    },
    advance(dt) {
      if (destroyed || !playing) return;
      const next = presentationTime + Math.max(0, dt);
      setTime(next);
      if (presentationTime >= plan.duration) setPlaying(false);
    },
    destroy() {
      destroyed = true;
      playing = false;
      listeners.clear();
    },
  };
}
```

Add to `event-atlas/packages/core/src/index.ts`:

```ts
export {
  createController,
  type AtlasController,
  type ControllerEvent,
  type ControllerFrame,
  type ControllerOptions,
  type Unsubscribe,
} from "./controller.js";
```

- [ ] **Step 4: Run the tests and verify they pass**

Run:

```bash
npm test -- packages/core/src/controller.test.ts
npm run typecheck
```

Expected: PASS, 4 tests passed; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/controller.ts packages/core/src/controller.test.ts packages/core/src/index.ts
git commit -m "feat: add framework-free timeline controller"
```

---

### Task 9: Document, build and verify the core deliverable

**Files:**
- Create: `event-atlas/README.md`
- Modify: `event-atlas/package.json` if any scripts are missing.

**Interfaces:**
- Consumes: all public exports from Tasks 1–8.
- Produces: installable package output in `packages/schema/dist` and `packages/core/dist`; README quick start.

- [ ] **Step 1: Write the README quick start**

`event-atlas/README.md`:

```md
# Event Atlas

Data-driven, deterministic spatiotemporal storytelling for the web.

Input events, routes and region states; get a timeline map that can be explored or played back automatically.

## Packages

- `@event-atlas/schema` — TypeBox/JSON Schema contract
- `@event-atlas/core` — time, projection, state, narrative, camera, controller
- `@event-atlas/adapter-canvas` — Canvas renderer (separate plan)

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
```

## Minimal usage

```ts
import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";

const controller = createController(minimalProject());
controller.play();
controller.advance(1);
console.log(controller.frame.projectTime);
```

The core does not touch the DOM. A renderer adapter drives `controller.advance(dt)` from its own animation loop.

## Determinism

`stateAt(project, time)` and narrative/camera functions depend only on their arguments. Calling them twice with the same values returns the same result.

## License

Code: Apache-2.0. Sample datasets are licensed separately.
```

- [ ] **Step 2: Run the full verification**

Run:

```bash
npm test
npm run typecheck
npm run build
```

Expected:
- `npm test`: all test files pass.
- `npm run typecheck`: exit 0.
- `npm run build`: schema and core emit `dist/index.js` and `dist/index.d.ts`.

- [ ] **Step 3: Check package contents**

Run:

```bash
ls packages/schema/dist packages/core/dist
```

Expected: each directory contains `index.js`, `index.d.ts`, and no test files.

- [ ] **Step 4: Commit**

```bash
git add README.md package.json packages
git commit -m "docs: document and build event-atlas core"
```

---

### Task 10: Make both packages release-packable

**Files:**
- Create: `event-atlas/packages/schema/LICENSE`
- Create: `event-atlas/packages/schema/NOTICE`
- Create: `event-atlas/packages/core/LICENSE`
- Create: `event-atlas/packages/core/NOTICE`
- Modify: `event-atlas/packages/schema/package.json`
- Modify: `event-atlas/packages/core/package.json`
- Test: `event-atlas/packages/core/src/release-packaging.test.ts`

**Interfaces:**
- Consumes: root `LICENSE` and `NOTICE`; existing `build` scripts.
- Produces: each package tarball contains `dist/index.js`, `dist/index.d.ts`, `LICENSE`, `NOTICE`, and `package.json`; `npm pack` from a clean checkout runs the package build through `prepack`.

- [ ] **Step 1: Write the failing packaging test**

`event-atlas/packages/core/src/release-packaging.test.ts`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const root = new URL("../../../", import.meta.url);

for (const name of ["schema", "core"]) {
  const dir = new URL(`packages/${name}/`, root);
  const manifest = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as {
    license?: string;
    engines?: { node?: string };
    files?: string[];
    prepack?: string;
  };

  describe(`${name} release packaging`, () => {
    test("declares the license, runtime floor and published files", () => {
      expect(manifest.license).toBe("Apache-2.0");
      expect(manifest.engines?.node).toBe(">=20.19");
      expect(manifest.files).toEqual(["dist", "LICENSE", "NOTICE"]);
    });

    test("builds before packing and ships license files", () => {
      expect(manifest.prepack).toBe("npm run build");
      expect(existsSync(new URL("LICENSE", dir))).toBe(true);
      expect(existsSync(new URL("NOTICE", dir))).toBe(true);
    });
  });
}
```

- [ ] **Step 2: Run the test and verify it fails**

Run:

```bash
npm test -- packages/core/src/release-packaging.test.ts
```

Expected: FAIL because the package manifests do not declare `files`/`prepack` and the package-local license files do not exist.

- [ ] **Step 3: Copy the license files into both packages**

Run:

```bash
cp LICENSE packages/schema/LICENSE
cp NOTICE packages/schema/NOTICE
cp LICENSE packages/core/LICENSE
cp NOTICE packages/core/NOTICE
```

- [ ] **Step 4: Update both package manifests**

In each of `packages/schema/package.json` and `packages/core/package.json`, add:

```json
"files": ["dist", "LICENSE", "NOTICE"],
"prepack": "npm run build"
```

Keep the existing `license` and `engines` fields unchanged.

- [ ] **Step 5: Verify tests, typecheck, build and tarballs**

Run:

```bash
npm test
npm run typecheck
npm run build
npm pack --dry-run --json -w @event-atlas/schema
npm pack --dry-run --json -w @event-atlas/core
```

Expected:
- all tests pass;
- typecheck and build exit 0;
- each dry-run file list contains `dist/index.js`, `dist/index.d.ts`, `LICENSE`, `NOTICE`, and `package.json`;
- neither dry-run file list contains `src/` or `*.test.ts`.

- [ ] **Step 6: Commit**

```bash
git add packages/schema/LICENSE packages/schema/NOTICE packages/schema/package.json packages/core/LICENSE packages/core/NOTICE packages/core/package.json packages/core/src/release-packaging.test.ts
git commit -m "build: make event-atlas packages release-packable"
```

---

## Self-Review

**Spec coverage for this core plan:**

- Schema and types: Task 2.
- ISO time and no BCE: Task 3.
- Three projections and bbox: Task 4.
- Point events, routes and region states: Task 5.
- Automatic narrative plus authored scenes and gap filling: Task 6.
- Bounded camera transitions and reduced motion: Task 7.
- Framework-free `createAtlas`-level controller API, play/pause/seek/layers/events: Task 8. The Canvas `createAtlas(container, …)` wrapper belongs to the adapter plan.
- Release packaging: Task 10.
- Offline, rendering components, controls, examples, performance budgets and public demo: adapter plan.

**Not covered here, intentionally:** Canvas rendering, DOM, examples, Playwright, offline request tests, visual accessibility, docs site. Those are the second plan and must be written after this core package passes its tests.

**Type consistency check:**

- `AtlasProject` comes only from `@event-atlas/schema`.
- `ProjectIndex` is defined in Task 5 and consumed by Tasks 6 and 8.
- `NarrativeScene`/`NarrativePlan` are defined in Task 6 and consumed by Task 8.
- `MapSnapshot` is defined in Task 5 and consumed by Task 8.
- `CameraState` is defined in Task 7.
- Controller exposes `presentationTime`, `projectTime`, `scene`, `map`, `layerIds` exactly as declared in Task 8.
