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

/**
 * Camera that frames `target` inside `viewport`.
 *
 * `zoom` is `1 / s`, i.e. map units per screen pixel — not a zoom level. A
 * **larger** value means zoomed farther out (more map units under each pixel);
 * a smaller value means zoomed in.
 *
 * `target` is in the map's *projected* units. A scene camera
 * (`NarrativeScene.camera`) is geographic lon/lat, so project it first with
 * `projectBBox(map, scene.camera)`; framing it directly would center on the
 * wrong place under mercator or albers.
 */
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
    // A non-finite duration would make progress NaN and the move unbounded, so
    // it collapses to 0: the move completes on the first advance.
    duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    elapsed: 0,
  };
}

export function advanceCameraMove(move: CameraMove, dt: number, reducedMotion = false): CameraMoveResult {
  // Clamp a negative start time to zero so it cannot rewind the transition,
  // then advance by a non-negative dt without ever passing the duration.
  const elapsed = reducedMotion
    ? move.duration
    : Math.min(move.duration, Math.max(0, move.elapsed) + Math.max(0, dt));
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
