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
  /**
   * Geographic lon/lat bbox in degrees, not projected map units. `targetCamera`
   * frames in projected units, so pass this through `projectBBox(map, camera)`
   * before framing it.
   */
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

interface Settings {
  gapMs: number;
  maxScenes: number;
  minSceneSeconds: number;
  maxSceneSeconds: number;
}

// A scene before presentation times are assigned.
interface DraftScene {
  id: string;
  projectFrom: number;
  projectTo: number;
  camera: BBox;
  layerIds: string[];
  duration: number;
  title?: string;
  subtitle?: string;
  caption?: string;
}

// A project-time gap between authored scenes. `changes` drives whether the gap
// gets automatic beats (when it has real changes) or a single full-map shot.
interface GapPlan {
  anchor: string;
  start: number;
  end: number;
  changes: Change[];
  clusters: Cluster[];
  dropped: boolean;
}

const DEFAULTS = {
  maxScenes: 40,
  minSceneSeconds: 1.2,
  maxSceneSeconds: 4,
};

const GAP_SCENE_SECONDS = 3;
const EMPTY_SCENE_SECONDS = 5;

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

function clampToWindow(value: number, start: number, end: number): number {
  return Math.min(end, Math.max(start, value));
}

function uniqueSceneId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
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

function clusterChanges(changes: Change[], gapMs: number): Cluster[] {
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
  return clusters;
}

function mergeClusterPair(left: Cluster, right: Cluster): Cluster {
  return {
    changes: [...left.changes, ...right.changes],
    start: left.start,
    end: right.end,
    bbox: unionBBox(left.bbox, right.bbox),
  };
}

function mergeClusters(clusters: Cluster[], maxScenes: number): void {
  while (clusters.length > maxScenes && clusters.length > 1) {
    let mergeAt = 1;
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
    clusters.splice(mergeAt - 1, 2, mergeClusterPair(left, right));
  }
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

function resolveSettings(
  project: AtlasProject,
  options: NarrativeOptions,
  projectStart: number,
  projectEnd: number,
): Settings {
  const auto = project.story?.auto;
  const requestedMaxScenes = options.maxScenes ?? auto?.maxScenes ?? DEFAULTS.maxScenes;
  return {
    gapMs: options.gapMs ?? auto?.gapMs ?? Math.max(1, (projectEnd - projectStart) / 80),
    // Runtime callers can bypass the schema (which requires maxScenes >= 1);
    // a non-positive or non-finite cap would otherwise crash cluster merging.
    maxScenes: Number.isFinite(requestedMaxScenes) ? Math.max(1, Math.floor(requestedMaxScenes)) : DEFAULTS.maxScenes,
    minSceneSeconds: options.minSceneSeconds ?? auto?.minSceneSeconds ?? DEFAULTS.minSceneSeconds,
    maxSceneSeconds: options.maxSceneSeconds ?? auto?.maxSceneSeconds ?? DEFAULTS.maxSceneSeconds,
  };
}

function layoutScenes(drafts: DraftScene[]): NarrativeScene[] {
  let elapsed = 0;
  return drafts.map((draft) => {
    const duration = Math.max(0.1, draft.duration);
    const scene: NarrativeScene = {
      id: draft.id,
      start: elapsed,
      end: elapsed + duration,
      projectFrom: draft.projectFrom,
      projectTo: draft.projectTo,
      camera: draft.camera,
      layerIds: draft.layerIds,
    };
    if (draft.title !== undefined) scene.title = draft.title;
    if (draft.subtitle !== undefined) scene.subtitle = draft.subtitle;
    if (draft.caption !== undefined) scene.caption = draft.caption;
    elapsed += duration;
    return scene;
  });
}

function buildAutoPlan(
  project: AtlasProject,
  changes: Change[],
  settings: Settings,
  projectStart: number,
  projectEnd: number,
  layerIds: string[],
): NarrativePlan {
  if (!changes.length) {
    const scenes = layoutScenes([
      {
        id: "scene-1",
        projectFrom: projectStart,
        projectTo: projectEnd,
        camera: project.map.bbox,
        layerIds: [...layerIds],
        duration: EMPTY_SCENE_SECONDS,
      },
    ]);
    return { duration: scenes.at(-1)!.end, scenes };
  }
  const clusters = clusterChanges(changes, settings.gapMs);
  mergeClusters(clusters, settings.maxScenes);
  const drafts = clusters.map((cluster, i): DraftScene => {
    // Automatic windows are clamped to the project window on both ends so
    // changes authored outside it cannot drag a scene past the boundaries.
    const rawFrom = i === 0 ? projectStart : cluster.start;
    const rawTo = i === clusters.length - 1 ? projectEnd : clusters[i + 1]!.start;
    const projectFrom = clampToWindow(rawFrom, projectStart, projectEnd);
    return {
      id: `scene-${i + 1}`,
      projectFrom,
      projectTo: Math.max(projectFrom, clampToWindow(rawTo, projectStart, projectEnd)),
      camera: cluster.changes.length ? paddedBBox(cluster.bbox, project.map.bbox) : project.map.bbox,
      layerIds: [...layerIds],
      duration: sceneDuration(cluster.changes.length, settings.minSceneSeconds, settings.maxSceneSeconds),
    };
  });
  const scenes = layoutScenes(drafts);
  return { duration: scenes.at(-1)!.end, scenes };
}

function createGapPlan(
  anchor: string,
  start: number,
  end: number,
  changes: Change[],
  includeEnd: boolean,
  settings: Settings,
): GapPlan {
  const within = changes.filter(
    (change) => change.time >= start && (change.time < end || (includeEnd && change.time === end)),
  );
  return { anchor, start, end, changes: within, clusters: clusterChanges(within, settings.gapMs), dropped: false };
}

function automaticSceneCount(gap: GapPlan): number {
  if (gap.dropped) return 0;
  return Math.max(1, gap.clusters.length);
}

// Keeps the number of automatic scenes within `limit` without ever touching
// authored scenes: first merge the closest pair of beats, then drop the least
// informative gap coverage (gaps with the fewest changes, later gaps first).
function compressGapPlans(gaps: GapPlan[], limit: number): void {
  let total = gaps.reduce((sum, gap) => sum + automaticSceneCount(gap), 0);
  while (total > limit) {
    let mergeGap = -1;
    let mergeAt = -1;
    let smallestGap = Infinity;
    for (let g = 0; g < gaps.length; g++) {
      const gap = gaps[g]!;
      if (gap.dropped) continue;
      for (let i = 1; i < gap.clusters.length; i++) {
        const span = gap.clusters[i]!.start - gap.clusters[i - 1]!.end;
        if (span < smallestGap) {
          smallestGap = span;
          mergeGap = g;
          mergeAt = i;
        }
      }
    }
    if (mergeGap >= 0) {
      const clusters = gaps[mergeGap]!.clusters;
      const left = clusters[mergeAt - 1]!;
      const right = clusters[mergeAt]!;
      clusters.splice(mergeAt - 1, 2, mergeClusterPair(left, right));
      total -= 1;
      continue;
    }
    let dropGap = -1;
    for (let g = 0; g < gaps.length; g++) {
      const gap = gaps[g]!;
      if (gap.dropped) continue;
      if (dropGap < 0 || gap.changes.length <= gaps[dropGap]!.changes.length) dropGap = g;
    }
    if (dropGap < 0) break;
    gaps[dropGap]!.dropped = true;
    total -= 1;
  }
}

function gapDrafts(
  project: AtlasProject,
  gap: GapPlan,
  settings: Settings,
  layerIds: string[],
  usedIds: Set<string>,
): DraftScene[] {
  if (!gap.clusters.length) {
    return [
      {
        id: uniqueSceneId(`gap-${gap.anchor}`, usedIds),
        projectFrom: gap.start,
        projectTo: gap.end,
        camera: project.map.bbox,
        layerIds: [...layerIds],
        duration: GAP_SCENE_SECONDS,
      },
    ];
  }
  return gap.clusters.map((cluster, i): DraftScene => {
    const from = i === 0 ? gap.start : clampToWindow(cluster.start, gap.start, gap.end);
    const to =
      i === gap.clusters.length - 1 ? gap.end : clampToWindow(gap.clusters[i + 1]!.start, gap.start, gap.end);
    return {
      id: uniqueSceneId(`gap-${gap.anchor}-${i + 1}`, usedIds),
      projectFrom: from,
      projectTo: Math.max(from, to),
      camera: paddedBBox(cluster.bbox, project.map.bbox),
      layerIds: [...layerIds],
      duration: sceneDuration(cluster.changes.length, settings.minSceneSeconds, settings.maxSceneSeconds),
    };
  });
}

function buildAuthoredPlan(
  project: AtlasProject,
  changes: Change[],
  authored: NonNullable<Story["scenes"]>,
  settings: Settings,
  projectStart: number,
  projectEnd: number,
  layerIds: string[],
): NarrativePlan {
  const sorted = [...authored].sort(
    (a, b) => parseTime(a.from) - parseTime(b.from) || compareIds(a.id, b.id),
  );
  const usedIds = new Set(sorted.map((scene) => scene.id));
  const entries: Array<{ kind: "authored"; draft: DraftScene } | { kind: "gap"; gap: GapPlan }> = [];
  const gaps: GapPlan[] = [];
  let cursor = projectStart;
  for (const scene of sorted) {
    // Authored windows are clipped to both ends of the project window, then
    // guarded against inversion. A scene authored entirely outside the window
    // therefore collapses to an instant on the nearest boundary frame instead
    // of producing a project range that escapes the project.
    const projectFrom = clampToWindow(parseTime(scene.from), projectStart, projectEnd);
    const projectTo = Math.max(projectFrom, clampToWindow(parseTime(scene.to), projectStart, projectEnd));
    if (projectFrom > cursor) {
      const gap = createGapPlan(scene.id, cursor, projectFrom, changes, false, settings);
      gaps.push(gap);
      entries.push({ kind: "gap", gap });
    }
    entries.push({
      kind: "authored",
      draft: {
        id: scene.id,
        projectFrom,
        projectTo,
        camera: storyCameraBBox(project, scene),
        layerIds: scene.layers ? [...scene.layers] : [...layerIds],
        duration: scene.durationSeconds ?? 5,
        ...(scene.title !== undefined ? { title: scene.title } : {}),
        ...(scene.subtitle !== undefined ? { subtitle: scene.subtitle } : {}),
        ...(scene.caption !== undefined ? { caption: scene.caption } : {}),
      },
    });
    cursor = Math.max(cursor, projectTo);
  }
  if (cursor < projectEnd) {
    const gap = createGapPlan("end", cursor, projectEnd, changes, true, settings);
    gaps.push(gap);
    entries.push({ kind: "gap", gap });
  }

  compressGapPlans(gaps, settings.maxScenes);

  const drafts: DraftScene[] = [];
  for (const entry of entries) {
    if (entry.kind === "authored") {
      drafts.push(entry.draft);
    } else if (!entry.gap.dropped) {
      drafts.push(...gapDrafts(project, entry.gap, settings, layerIds, usedIds));
    }
  }
  const scenes = layoutScenes(drafts);
  return { duration: scenes.at(-1)!.end, scenes };
}

export function buildNarrative(
  project: AtlasProject,
  index: ProjectIndex,
  options: NarrativeOptions = {},
): NarrativePlan {
  const projectStart = parseTime(project.time.start);
  const projectEnd = parseTime(project.time.end);
  const settings = resolveSettings(project, options, projectStart, projectEnd);
  const layerIds = project.layers.filter((layer) => layer.visible !== false).map((layer) => layer.id);
  const changes = collectChanges(project, index);

  const authored = project.story?.scenes;
  if (authored?.length) {
    return buildAuthoredPlan(project, changes, authored, settings, projectStart, projectEnd, layerIds);
  }
  return buildAutoPlan(project, changes, settings, projectStart, projectEnd, layerIds);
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
