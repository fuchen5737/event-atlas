# Event Atlas

Data-driven, deterministic spatiotemporal storytelling for the web.

Input events, routes and region states; get a timeline map that can be explored or played back automatically.

## Packages

- `@event-atlas/schema` — TypeBox/JSON Schema contract: `validateProject`, the `minimalProject()` fixture, and every project type (`AtlasProject`, `AtlasEvent`, `Place`, `Route`, `RegionSeries`, `Story`, …).
- `@event-atlas/core` — time, projection, state, narrative, camera, controller: `parseTime`, `projectPoint`/`unprojectPoint`/`projectBBox`, `fitBBox`, `indexProject`, `stateAt`, `buildNarrative`/`narrativeAt`, `targetCamera`/`createCameraMove`/`advanceCameraMove`, `createController`.
- `@event-atlas/adapter-canvas` — browser-only ESM Canvas renderer and `createAtlas` runtime with playback, exploration, controls, accessibility, local assets and an importable stylesheet.

None of the packages is published to npm yet. Build the workspace, then install the packages from their local paths (`npm run build`, then e.g. `npm install /path/to/event-atlas/packages/schema /path/to/event-atlas/packages/core /path/to/event-atlas/packages/adapter-canvas`) or reference the workspaces directly. A Canvas consumer needs all three: the adapter validates an `AtlasProject` with `@event-atlas/schema` and drives `@event-atlas/core`.

## Canvas adapter

The adapter is Apache-2.0, ESM-only, strictly typed, offline-capable and supports Node 20.19+ for its build tooling. It renders in a browser with Canvas 2D; it does not require a server or external map service.

### Install and build

From this checkout, install dependencies and build schema, core and the adapter in dependency order:

```bash
npm install
npm run build -w @event-atlas/schema
npm run build -w @event-atlas/core
npm run build -w @event-atlas/adapter-canvas
```

Then install the three local package directories in the consuming application:

```bash
npm install /path/to/event-atlas/packages/schema /path/to/event-atlas/packages/core /path/to/event-atlas/packages/adapter-canvas
```

### Quick start

Import the stylesheet once, give the host element a size, and pass an already-parsed `AtlasProject`:

```ts
import { createAtlas } from "@event-atlas/adapter-canvas";
import "@event-atlas/adapter-canvas/style.css";
import project from "./project.json";

const atlas = createAtlas(document.querySelector("#map")!, { project });
await atlas.ready;
atlas.play();
```

`createAtlas` validates and indexes the project synchronously. `ready` resolves after local basemap loading and runtime setup; call `destroy()` when the host is removed.

### API

`createAtlas(container, options)` accepts a required `project`, plus optional `mode` (`"story"` by default), `controls` (`true` by default), `reduceMotion` (`false` by default) and `theme`. It returns one `AtlasInstance`:

- `ready: Promise<void>` — basemap loading and initial runtime setup.
- `play()` / `pause()` — start or stop story playback; playing from the end rewinds to the start.
- `seek(seconds)` — seek in presentation seconds, clamped to the project duration.
- `seekProject(time)` — pause and seek to an ISO date/time string or epoch milliseconds. This targets the nearest moment shown by the narrative plan, not necessarily the exact requested project time when authored scenes overlap. Invalid input throws `AtlasTimeError` without changing playback state.
- `setLayers(ids)` — replace the visible layer set and re-render.
- `setMode("story" | "explore")` — switch camera behavior.
- `on(name, handler)` — subscribe and return an unsubscribe function. Names are `timechange`, `scenechange`, `playstatechange` and `select`; controller events carry their core payloads, while `select` carries an `AtlasEvent`.
- `destroy()` — idempotently stop playback, cancel the animation frame, remove listeners and UI, and remove the adapter DOM.
- Getters — `duration` (presentation seconds), `playing`, `mode`, the shared readonly `frame` (`ControllerFrame` from `@event-atlas/core`), and `visibleFrame`, which applies the active layer filters for rendering, selection and the text event list. Change state through methods rather than mutating either frame.

### Modes

- **Story** follows the current authored or generated scene camera and eases between scene cameras during playback. Entering a scene applies its `layerIds`, including the initial scene. Explicit seeks and switching to story mode reapply the current scene's layer selection.
- **Explore** fits the whole project when selected and supports pointer drag and mouse-wheel zoom. Playback and seeking still update data and story overlays, but the camera does not follow scene changes.

### Offline assets

Use relative local paths, data URLs or blob URLs for GeoJSON basemaps, raster basemaps and media. Ship the referenced files with the application; the adapter does not bundle project data. A raster basemap requires `map.basemap.bbox`; GeoJSON does not. There are no external tiles, tile servers or online map dependencies. An unavailable local asset rejects `ready`.

### Accessibility

With controls enabled, the adapter provides a named region, labeled playback buttons and progress slider, a polite live region for scene changes, and a keyboard-accessible text event list with details. Keyboard shortcuts are Space for play/pause, Left/Right for ±5 seconds, Home/End for the start/end, and Escape to dismiss event details. The adapter honors the system `prefers-reduced-motion` setting, including changes during an active transition. Pass `reduceMotion: true` to snap camera transitions regardless of the system setting.

### Performance

Rendering caps device pixel ratio at 2, caches projected geometry as `Path2D`, and reuses a detached offscreen canvas for static layers while their camera, region state, theme and layer set are unchanged. Dynamic content is drawn separately. The animation loop stops when playback is paused, no camera transition remains and no dirty frame is pending; state changes schedule only the work they need.

### Examples

- `/examples/demo` — minimal synthetic timeline.
- `/examples/pandemic` — fictional public-health story with routes and region states.
- `/examples/war` — synthetic historical demonstration using an Albers projection.

Run them with `npm run dev` and open the corresponding path, or build each with `npx vite build examples/demo`, `npx vite build examples/pandemic` and `npx vite build examples/war`. Built examples use origin-root `/assets` paths, so serve each `dist/` at the intended origin and do not assume deployment under an arbitrary subpath. The examples resolve their small GeoJSON basemaps locally and defer reduced-motion behavior to the system setting.

### Known limits

There is no visual editor, server, video export, 3D globe or external tile support. Exact-date seek is unavailable for overlapping authored scenes: `seekProject` selects the nearest moment represented by the narrative plan. Raster basemaps require a bbox, and the built examples depend on origin-root `/assets` paths.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
```

`npm run build` emits `packages/schema/dist`, `packages/core/dist` and `packages/adapter-canvas/dist`, including ESM JavaScript and TypeScript declarations; the adapter also emits `dist/style.css`. Package tarballs include only `dist`, `LICENSE`, `NOTICE` and the package's own `package.json`.

## Minimal usage

```ts
import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";

const controller = createController(minimalProject());
controller.play();
controller.advance(1);
console.log(controller.frame.projectTime);
```

The core does not touch the DOM. `frame.projectTime` is epoch milliseconds (`parseTime` converts project dates to the same scale), and `frame.presentationTime` is seconds of story playback. A renderer adapter drives `controller.advance(dt)` from its own animation loop:

```ts
let last = performance.now();

function tick(now: number) {
  controller.advance((now - last) / 1000);
  last = now;
  // draw controller.frame.map; frame it with targetCamera(projectBBox(map, frame.scene.camera), viewport)
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
```

## Frames, layers and seeking

- `controller.frame` is one shared snapshot: the getter and the `timechange` / `scenechange` payloads return the same object until the next write. Its fields are `readonly` in TypeScript; change state through the controller's methods, never by mutating a frame.
- `frame.layerIds` is a fresh array on every read, so do not rely on `frame.layerIds === frame.layerIds`.
- `setLayers(ids)` replaces the visible set. There is no dedicated layer event, so the current frame is re-emitted as `timechange`.
- `seekProject(time)` seeks to the nearest moment the plan shows for that project time and pauses playback, so call `play()` again to resume. When authored scenes overlap, that is not necessarily the exact date requested. An unparseable time throws `AtlasTimeError` and leaves the controller exactly as it was, still playing if it was.
- `advance(dt)` ignores a non-finite or non-positive `dt`, and a paused controller ignores it entirely. `play()` at the end rewinds to the start. `seek(±Infinity)` clamps to the ends; `seek(NaN)` is a no-op.
- `ControllerOptions.reduceMotion` is accepted but not read by the controller. Reduced motion applies to camera transitions (`advanceCameraMove`), which a renderer adapter drives; passing it changes nothing about controller playback.
- A handler may write back into the controller (a `scenechange` handler that seeks, for example). Each write captures its frame once and hands that same snapshot to every event it emits, so the outer `timechange` still describes the position before the handler moved the playhead, and one write never emits two `timechange`s. The getter then returns the newest frame.

## Camera

`CameraState.zoom` is `1 / s`, i.e. map units per screen pixel — not a zoom level. A larger value means farther out, a smaller value means closer in.

`targetCamera(target, viewport)` frames a bbox; `advanceCameraMove(move, dt, reducedMotion)` eases between two states and finishes on the first step when `reducedMotion` is true. A project whose geometry is only point places is framed with a padded box, so the camera stays finite and usable.

**Scene cameras are geographic; `targetCamera` is not.** `NarrativeScene.camera` (and an authored `story.scenes[].camera`) is a lon/lat bbox in degrees, the same coordinates as `project.places[].coords`. `targetCamera`/`fitBBox` frame in *projected* units, so a renderer must project the bbox first:

```ts
import { projectBBox, targetCamera } from "@event-atlas/core";

const projected = projectBBox(project.map, controller.frame.scene.camera);
const camera = targetCamera(projected, [0, 0, width, height]);
```

`projectBBox(map, bbox)` projects all four corners and returns their union, because a projected bbox is not the projection of two opposite corners: mercator stretches latitude and albers rotates the graticule. Passing a geographic bbox straight to `targetCamera` frames the wrong place under any projection other than equirectangular.

## Determinism

`stateAt(index, projectTime)` and the narrative/camera functions depend only on their arguments. Calling them twice with the same values returns equal values, not the same object.

`indexProject(project)` is the one-time validation and indexing step: it sorts events for you, but rejects duplicate place, entity, route and region ids, unknown references, routes with fewer than two points, and unsorted route points or region states with `AtlasDataError`; its output is treated as immutable afterwards. Invalid project files are reported by `validateProject` as `{ ok: false, errors }` rather than thrown.

`validateProject` rejects every time problem that `indexProject` would otherwise throw on, so a validated project never fails indexing with `AtlasTimeError`:

- every `time.start`, `time.end`, event `time`/`endTime`, route point `time`, region state `time` and authored scene `from`/`to` must match the ISO 8601 grammar `parseTime` accepts (years `0001`–`9999`, real calendar dates, optional time, seconds, milliseconds and timezone);
- `time.start` must not be after `time.end`;
- an event's `endTime` must not precede its `time`;
- authored scene ids and layer ids must be unique.

The remaining `indexProject` rejections (duplicate place/entity/route/region ids, unknown references, routes with fewer than two points, unsorted route points or region states) are structural checks over references and ordering that `validateProject` does not duplicate; they are reported by `indexProject` as `AtlasDataError`.

## Known differences from the design

The implementation is faithful to the design's intent but differs in these specific, deliberate ways:

- **`loadProject(url)` is not implemented.** Fetching and parsing are the host's job: core's `createController(project)` and the adapter's `createAtlas(container, { project })` take an already-parsed `AtlasProject` object, not an asset URL or path.
- **`NarrativeScene.camera` is a flat bbox.** The design sketched `camera: { bbox: [...] }`; the implementation stores the bbox directly as `[minX, minY, maxX, maxY]` (geographic — see Camera above).
- **`frame.scene` is never null.** The design allowed `NarrativeScene | null`; the narrative planner always produces at least one scene, so `frame.scene` is always defined.
- **The Canvas adapter requires `basemap.bbox` for raster images.** The shared schema keeps `basemap.bbox` optional so core projects can omit it, but the adapter needs it to place a raster image geographically; GeoJSON basemaps do not require it.

## License

Code: Apache-2.0. Sample datasets are licensed separately.
