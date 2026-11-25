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
