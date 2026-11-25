import type { AtlasEvent, AtlasProject, Entity, Place, RegionSeries, Route } from "@event-atlas/schema";

import { parseTime } from "./time.js";

export class AtlasDataError extends Error {
  constructor(readonly path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = "AtlasDataError";
  }
}

export interface ProjectIndex {
  project: AtlasProject;
  events: AtlasEvent[];
  routes: Route[];
  regions: RegionSeries[];
  places: Map<string, Place>;
  entities: Map<string, Entity>;
  eventTimes: number[];
  routeTimes: Map<string, number[]>;
  regionTimes: Map<string, number[]>;
}

function uniqueMap<T extends { id: string }>(items: T[], path: string, label: string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) throw new AtlasDataError(`${path}.${item.id}`, `${label} id is duplicated`);
    map.set(item.id, item);
  }
  return map;
}

function assertTimeOrder(times: number[], path: string): void {
  for (let i = 1; i < times.length; i++) {
    if (times[i]! < times[i - 1]!) throw new AtlasDataError(path, "timestamps must be sorted ascending");
  }
}

// Code-unit comparison, not `localeCompare`: the sort must not depend on the
// host locale or on the ICU data available to the runtime.
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function indexProject(project: AtlasProject): ProjectIndex {
  const places = uniqueMap(project.places, "places", "place");
  const entities = uniqueMap(project.entities, "entities", "entity");

  const sortedEvents = [...project.events].sort(
    (a, b) => parseTime(a.time) - parseTime(b.time) || compareIds(a.id, b.id),
  );

  for (const event of sortedEvents) {
    if (event.placeId && !places.has(event.placeId)) {
      throw new AtlasDataError(`events.${event.id}.placeId`, "references an unknown place");
    }
    for (const entityId of event.entityIds ?? []) {
      if (!entities.has(entityId)) throw new AtlasDataError(`events.${event.id}.entityIds`, `unknown entity ${entityId}`);
    }
    if (event.endTime !== undefined && parseTime(event.endTime) < parseTime(event.time)) {
      throw new AtlasDataError(`events.${event.id}.endTime`, "endTime must not precede time");
    }
  }

  const routeTimes = new Map<string, number[]>();
  for (const route of project.routes) {
    if (routeTimes.has(route.id)) throw new AtlasDataError(`routes.${route.id}`, "route id is duplicated");
    if (route.points.length < 2) {
      throw new AtlasDataError(`routes.${route.id}.points`, "a route needs at least two points");
    }
    const times = route.points.map((point) => parseTime(point.time));
    assertTimeOrder(times, `routes.${route.id}.points`);
    routeTimes.set(route.id, times);
    if (route.entityId && !entities.has(route.entityId)) {
      throw new AtlasDataError(`routes.${route.id}.entityId`, "references an unknown entity");
    }
  }

  const regionTimes = new Map<string, number[]>();
  for (const series of project.regions) {
    if (regionTimes.has(series.id)) throw new AtlasDataError(`regions.${series.id}`, "region id is duplicated");
    if (series.placeId && !places.has(series.placeId)) {
      throw new AtlasDataError(`regions.${series.id}.placeId`, "references an unknown place");
    }
    const times = series.states.map((state) => parseTime(state.time));
    assertTimeOrder(times, `regions.${series.id}.states`);
    regionTimes.set(series.id, times);
    for (const state of series.states) {
      if (state.entityId && !entities.has(state.entityId)) {
        throw new AtlasDataError(`regions.${series.id}.states`, "references an unknown entity");
      }
    }
  }

  return {
    project,
    events: sortedEvents,
    routes: project.routes,
    regions: project.regions,
    places,
    entities,
    eventTimes: sortedEvents.map((event) => parseTime(event.time)),
    routeTimes,
    regionTimes,
  };
}
