# Event Atlas

Data-driven, deterministic spatiotemporal storytelling for the web.

Input events, routes and region states; get a timeline map that can be explored or played back automatically.

## Packages

- `@event-atlas/schema` — TypeBox/JSON Schema contract: `validateProject`, the `minimalProject()` fixture, and every project type (`AtlasProject`, `AtlasEvent`, `Place`, `Route`, `RegionSeries`, `Story`, …).
- `@event-atlas/core` — time, projection, state, narrative, camera, controller: `parseTime`, `projectPoint`/`unprojectPoint`, `fitBBox`, `indexProject`, `stateAt`, `buildNarrative`/`narrativeAt`, `targetCamera`/`createCameraMove`/`advanceCameraMove`, `createController`.
- `@event-atlas/adapter-canvas` — Canvas renderer (separate plan; not in this repository yet).

Neither package is published to npm yet. Build the workspace, then install from the local paths (`npm run build`, then e.g. `npm install /path/to/event-atlas/packages/core`) or reference the workspaces directly.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build
```

`npm run build` emits `packages/schema/dist` and `packages/core/dist`, each with `index.js` and `index.d.ts`. Only `dist` is published.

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
  // draw controller.frame.map against controller.frame.scene.camera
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

## Camera

`CameraState.zoom` is `1 / s`, i.e. map units per screen pixel — not a zoom level. A larger value means farther out, a smaller value means closer in.

`targetCamera(target, viewport)` frames a bbox; `advanceCameraMove(move, dt, reducedMotion)` eases between two states and finishes on the first step when `reducedMotion` is true. A project whose geometry is only point places is framed with a padded box, so the camera stays finite and usable.

## Determinism

`stateAt(index, projectTime)` and the narrative/camera functions depend only on their arguments. Calling them twice with the same values returns equal values, not the same object.

`indexProject(project)` is the one-time validation and indexing step: it sorts events for you, but rejects duplicate place, entity, route and region ids, unknown references, routes with fewer than two points, and unsorted route points or region states with `AtlasDataError`; its output is treated as immutable afterwards. Invalid project files are reported by `validateProject` as `{ ok: false, errors }` rather than thrown.

## What is not here yet

- **No renderer.** The core never touches the DOM: no Canvas, no SVG, no controls. It produces plain data (`ControllerFrame`) and a renderer adapter owns the pixels and the animation loop.
- **No `createAtlas(container, …)` wrapper.** `createController(project)` is the framework-free core; the container-bound wrapper belongs to the Canvas adapter plan.
- **No examples, demo, docs site, offline tests or Playwright tests.** Those ship with the adapter plan.

## License

Code: Apache-2.0. Sample datasets are licensed separately.
