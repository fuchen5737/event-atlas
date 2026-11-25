import {
  projectBBox,
  targetCamera,
  type CameraState,
  type NarrativeScene,
} from "@event-atlas/core";
import type { AtlasProject } from "@event-atlas/schema";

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
