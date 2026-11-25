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
