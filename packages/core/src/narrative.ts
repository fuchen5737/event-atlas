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

// Code-unit comparison, not `localeCompare`: change ordering must not depend on
// the host locale or on the ICU data available to the runtime.
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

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
  return changes.sort((a, b) => a.time - b.time || compareIds(a.id, b.id));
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
      .sort((a, b) => parseTime(a.from) - parseTime(b.from) || compareIds(a.id, b.id))
      .map((scene) => {
        // Authored windows are clipped to both ends of the project window, then
        // guarded against inversion. A scene authored entirely outside the window
        // therefore collapses to an instant on the nearest boundary frame instead
        // of producing a project range that escapes the project.
        const projectFrom = Math.min(projectEnd, Math.max(projectStart, parseTime(scene.from)));
        const projectTo = Math.max(projectFrom, Math.min(projectEnd, parseTime(scene.to)));
        return {
          id: scene.id,
          title: scene.title,
          subtitle: scene.subtitle,
          caption: scene.caption,
          projectFrom,
          projectTo,
          duration: scene.durationSeconds ?? 5,
          camera: storyCameraBBox(project, scene),
          layerIds: scene.layers ?? layerIds,
        };
      });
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
