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
  /**
   * Not read by this controller: reduced motion only affects camera transitions,
   * which the adapter drives (see `camera.ts`). It is accepted so a caller can
   * pass one options object to both the controller and the adapter.
   */
  reduceMotion?: boolean;
  narrative?: NarrativeOptions;
}

/**
 * A snapshot of the playhead that is also handed to event handlers as their payload.
 * Do not mutate it: change the controller through its methods instead.
 */
export interface ControllerFrame {
  readonly presentationTime: number;
  readonly projectTime: number;
  readonly scene: NarrativeScene;
  readonly map: MapSnapshot;
  readonly layerIds: string[];
}

export interface AtlasController {
  readonly duration: number;
  readonly frame: ControllerFrame;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /**
   * Seeks to the nearest moment the plan shows for the given project time, which
   * with overlapping authored scenes is not necessarily the exact date asked for.
   */
  seekProject(time: string | number): void;
  setLayers(ids: string[]): void;
  on(event: ControllerEvent, handler: (payload: unknown) => void): Unsubscribe;
  advance(dt: number): void;
  destroy(): void;
}

export function createController(project: AtlasProject, options: ControllerOptions = {}): AtlasController {
  // `indexProject` and `buildNarrative` both run once: the index is immutable
  // after this point and the plan is a pure function of it.
  const index = indexProject(project);
  const plan = buildNarrative(project, index, options.narrative);
  const listeners = new Map<ControllerEvent, Set<(payload: unknown) => void>>();
  let presentationTime = 0;
  let playing = false;
  let currentSceneId = "";
  let layerIds = project.layers.filter((layer) => layer.visible !== false).map((layer) => layer.id);
  let destroyed = false;

  function emit(event: ControllerEvent, payload: unknown): void {
    const handlers = listeners.get(event);
    if (!handlers) return;
    // Snapshot the set: a handler may unsubscribe itself or a sibling, and
    // mutating a Set mid-iteration would silently skip handlers. A handler may
    // also destroy the controller, after which no further handler may run.
    for (const handler of [...handlers]) {
      if (destroyed) return;
      if (handlers.has(handler)) handler(payload);
    }
  }

  // One frame costs a `narrativeAt` plus a `stateAt`, and `stateAt` re-parses
  // `endTime` for every visible event. A single advance used to build the frame
  // twice (once for the scene-change check, once for the `timechange` payload),
  // so a frame is built once per write, cached until the next write, and shared
  // by the getter and both event payloads.
  let latest: ControllerFrame | null = null;

  function buildFrame(): ControllerFrame {
    const moment = narrativeAt(plan, presentationTime);
    // The selection is captured once per frame; the getter below copies it on
    // every read.
    const selection = [...layerIds];
    return {
      presentationTime,
      projectTime: moment.projectTime,
      scene: moment.scene,
      map: stateAt(index, moment.projectTime),
      // Copied on read, not aliased: the frame object is shared with event
      // payloads, so a listener that mutates `payload.layerIds` must not change
      // the controller's selection nor what the next reader sees.
      get layerIds(): string[] {
        return [...selection];
      },
    };
  }

  function currentFrame(): ControllerFrame {
    latest ??= buildFrame();
    return latest;
  }

  function syncScene(snapshot: ControllerFrame): void {
    if (snapshot.scene.id === currentSceneId) return;
    currentSceneId = snapshot.scene.id;
    emit("scenechange", snapshot);
  }

  function setTime(next: number): void {
    // `seek`/`advance` sanitise their input, but `setTime` is the single funnel
    // for every write to `presentationTime`, so it owns the final guard: a NaN
    // would poison the clamp (`Math.min` propagates it) and leave playback
    // stuck at an unusable time forever.
    if (Number.isNaN(next)) return;
    presentationTime = Math.min(plan.duration, Math.max(0, next));
    // Capture the frame for this write in a local. A listener may write again
    // (a `scenechange` handler that seeks, for instance), which replaces
    // `latest`; both events for *this* write must still carry the snapshot that
    // was taken before the handler ran, or the outer `timechange` would silently
    // describe the inner write.
    const snapshot = buildFrame();
    latest = snapshot;
    syncScene(snapshot);
    emit("timechange", snapshot);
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
      return currentFrame();
    },
    get playing() {
      return playing;
    },
    play() {
      if (destroyed) return;
      // Replaying from the end rewinds to zero, which emits; a listener may
      // destroy the controller, so the state change is re-checked afterwards.
      if (presentationTime >= plan.duration) setTime(0);
      if (destroyed) return;
      setPlaying(true);
    },
    pause() {
      if (destroyed) return;
      setPlaying(false);
    },
    seek(seconds) {
      if (destroyed) return;
      // ±Infinity clamps to the ends; NaN means "no time given" and leaves the
      // playhead alone rather than jumping to zero.
      if (Number.isNaN(seconds)) return;
      setTime(seconds);
    },
    seekProject(time) {
      if (destroyed) return;
      // Parse before pausing: an invalid time throws `AtlasTimeError` and must
      // leave the controller exactly as it was, still playing if it was.
      const target = presentationTimeForProject(plan, parseTime(time));
      setPlaying(false);
      // The pause emits `playstatechange`, and a listener may destroy the
      // controller; do not write the playhead or emit afterwards.
      if (destroyed) return;
      setTime(target);
    },
    setLayers(ids) {
      if (destroyed) return;
      layerIds = [...new Set(ids)];
      // No dedicated layer event in the published interface, so a layer change
      // is reported as a timechange with the new layer set. The snapshot is a
      // local for the same reason as in `setTime`: a listener may write again.
      const snapshot = buildFrame();
      latest = snapshot;
      emit("timechange", snapshot);
    },
    on(event, handler) {
      if (destroyed) return () => {};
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
      // A non-finite dt is dropped instead of being clamped: `Math.max(0, NaN)`
      // is NaN, which would freeze the playhead and never reach the end, and
      // ±Infinity would jump straight to the last frame. A zero or negative dt
      // is a no-op so no spurious timechange is emitted.
      if (!Number.isFinite(dt) || dt <= 0) return;
      // Compute the next time from the playhead before the write. `setTime` can
      // run listeners that seek or destroy, so reading `presentationTime` after
      // it would test the handler's position instead of where this step ended.
      const next = presentationTime + dt;
      setTime(next);
      if (destroyed) return;
      if (next >= plan.duration) setPlaying(false);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      playing = false;
      listeners.clear();
      // `latest` is kept: the last frame stays readable after destroy (the
      // playhead is frozen, so it stays correct) without rebuilding it.
    },
  };
}
