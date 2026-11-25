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
