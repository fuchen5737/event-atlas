import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { AtlasDataError, indexProject } from "./index-project.js";
import { stateAt, upperBound } from "./state.js";

function projectWithData() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.events.push(
    { id: "early", time: "2020-01-10", placeId: "beijing", type: "outbreak", title: "Early case" },
    { id: "late", time: "2020-03-10", placeId: "beijing", type: "policy", title: "Late policy" },
  );
  project.routes.push({
    id: "route-1",
    mode: "arrow",
    points: [
      { time: "2020-02-01", coords: [116.4, 39.9] },
      { time: "2020-02-11", coords: [121.5, 31.2] },
    ],
  });
  project.regions.push({
    id: "region-1",
    placeId: "beijing",
    scale: { type: "categorical", stops: [{ value: "low", color: "#00ff00" }] },
    states: [
      { time: "2020-02-01", value: "low" },
      { time: "2020-04-01", value: "high" },
    ],
  });
  return project;
}

describe("stateAt", () => {
  test("events accumulate and respect endTime", () => {
    const project = projectWithData();
    project.events[0]!.endTime = "2020-02-01";
    const index = indexProject(project);
    expect(stateAt(index, Date.UTC(2020, 0, 15)).events.map((event) => event.id)).toEqual(["early"]);
    expect(stateAt(index, Date.UTC(2020, 1, 15)).events).toEqual([]);
    expect(stateAt(index, Date.UTC(2020, 2, 15)).events.map((event) => event.id)).toEqual(["late"]);
  });

  test("route progress interpolates by time and clamps after the last point", () => {
    const index = indexProject(projectWithData());
    expect(stateAt(index, Date.UTC(2020, 0, 15)).routes).toEqual([]);
    const mid = stateAt(index, Date.UTC(2020, 1, 6)).routes[0]!;
    expect(mid.progress).toBeCloseTo(0.5);
    const end = stateAt(index, Date.UTC(2020, 2, 1)).routes[0]!;
    expect(end.progress).toBe(1);
  });

  test("region state uses the latest entry", () => {
    const index = indexProject(projectWithData());
    expect(stateAt(index, Date.UTC(2020, 0, 20)).regions).toEqual([]);
    expect(stateAt(index, Date.UTC(2020, 1, 15)).regions[0]!.value).toBe("low");
    expect(stateAt(index, Date.UTC(2020, 3, 15)).regions[0]!.value).toBe("high");
  });

  test("upperBound finds the first greater timestamp", () => {
    expect(upperBound([1, 3, 3, 5], 3)).toBe(3);
    expect(upperBound([], 1)).toBe(0);
  });

  test("rejects dangling references and unsorted route times", () => {
    const dangling = projectWithData();
    dangling.events[0]!.placeId = "missing";
    expect(() => indexProject(dangling)).toThrow(AtlasDataError);

    const unsorted = projectWithData();
    unsorted.routes[0]!.points.reverse();
    expect(() => indexProject(unsorted)).toThrow(AtlasDataError);
  });
});

describe("stateAt edge cases", () => {
  test("events with equal timestamps are all visible and ordered by id", () => {
    const project = minimalProject();
    project.events.push(
      { id: "b", time: "2020-05-01", type: "policy", title: "B" },
      { id: "a", time: "2020-05-01", type: "policy", title: "A" },
    );
    const index = indexProject(project);
    expect(index.events.map((event) => event.id)).toEqual(["a", "b"]);
    // The event at the query instant is included, even with no endTime.
    expect(stateAt(index, Date.UTC(2020, 4, 1)).events.map((event) => event.id)).toEqual(["a", "b"]);
    expect(stateAt(index, Date.UTC(2020, 3, 30)).events).toEqual([]);
  });

  test("equal timestamps tie-break by code unit, not locale", () => {
    const project = minimalProject();
    project.events.push(
      { id: "a", time: "2020-05-01", type: "policy", title: "lower" },
      { id: "B", time: "2020-05-01", type: "policy", title: "upper" },
    );
    // "B" (0x42) sorts before "a" (0x61) under code-unit order; a locale-aware
    // comparator would put "a" first and make the index depend on the host.
    expect(indexProject(project).events.map((event) => event.id)).toEqual(["B", "a"]);
  });

  test("event stays visible while endTime equals the query time", () => {
    const project = minimalProject();
    project.events.push({
      id: "window",
      time: "2020-02-01",
      endTime: "2020-03-01",
      type: "outbreak",
      title: "Window",
    });
    const index = indexProject(project);
    expect(stateAt(index, Date.UTC(2020, 1, 1)).events.map((event) => event.id)).toEqual(["window"]);
    expect(stateAt(index, Date.UTC(2020, 2, 1)).events.map((event) => event.id)).toEqual(["window"]);
    // One millisecond later the window is closed.
    expect(stateAt(index, Date.UTC(2020, 2, 1) + 1).events).toEqual([]);
  });

  test("an empty project yields an empty snapshot at any time", () => {
    const index = indexProject(minimalProject());
    const snapshot = stateAt(index, Date.UTC(2020, 6, 1));
    expect(snapshot).toEqual({ events: [], routes: [], regions: [] });
    expect(stateAt(index, Number.MIN_SAFE_INTEGER)).toEqual({ events: [], routes: [], regions: [] });
    expect(stateAt(index, Number.MAX_SAFE_INTEGER)).toEqual({ events: [], routes: [], regions: [] });
  });

  test("a route with a repeated timestamp resolves deterministically", () => {
    const project = minimalProject();
    project.routes.push({
      id: "repeat",
      mode: "line",
      points: [
        { time: "2020-02-01", coords: [0, 0] },
        { time: "2020-02-01", coords: [1, 1] },
        { time: "2020-02-11", coords: [2, 2] },
      ],
    });
    const index = indexProject(project);
    expect(stateAt(index, Date.UTC(2020, 0, 31)).routes).toEqual([]);
    // At the repeated instant the upper bound lands after both equal entries,
    // so progress is (segment 1 + fraction 0) / (3 points - 1) = 0.5.
    expect(stateAt(index, Date.UTC(2020, 1, 1)).routes[0]!.progress).toBeCloseTo(0.5);
    expect(stateAt(index, Date.UTC(2020, 1, 6)).routes[0]!.progress).toBeCloseTo(0.75);
    expect(stateAt(index, Date.UTC(2020, 1, 11)).routes[0]!.progress).toBe(1);
  });

  test("region value switches exactly at its state time", () => {
    const project = minimalProject();
    project.regions.push({
      id: "series",
      scale: { type: "categorical", stops: [{ value: 1, color: "#ff0000" }] },
      states: [
        { time: "2020-02-01", value: 1 },
        { time: "2020-02-01", value: 2 },
      ],
    });
    const index = indexProject(project);
    expect(stateAt(index, Date.UTC(2020, 0, 31)).regions).toEqual([]);
    // Equal state times resolve to the last entry at that instant.
    expect(stateAt(index, Date.UTC(2020, 1, 1)).regions[0]!.value).toBe(2);
  });

  test("index validation reports the offending path", () => {
    const danglingEntity = projectWithData();
    danglingEntity.events[0]!.entityIds = ["ghost"];
    expect(() => indexProject(danglingEntity)).toThrow(/events\.early\.entityIds/);

    const descendingEnd = projectWithData();
    descendingEnd.events[0]!.endTime = "2019-12-31";
    expect(() => indexProject(descendingEnd)).toThrow(AtlasDataError);

    const duplicatePlace = projectWithData();
    duplicatePlace.places.push({ id: "beijing", name: "Beijing again", coords: [0, 0] });
    expect(() => indexProject(duplicatePlace)).toThrow(/places\.beijing/);

    const shortRoute = projectWithData();
    shortRoute.routes[0]!.points.length = 1;
    expect(() => indexProject(shortRoute)).toThrow(/routes\.route-1\.points/);

    const duplicateRoute = projectWithData();
    duplicateRoute.routes.push({ ...duplicateRoute.routes[0]!, points: [...duplicateRoute.routes[0]!.points] });
    expect(() => indexProject(duplicateRoute)).toThrow(/routes\.route-1/);

    const duplicateRegion = projectWithData();
    duplicateRegion.regions.push({
      ...duplicateRegion.regions[0]!,
      states: [...duplicateRegion.regions[0]!.states],
    });
    expect(() => indexProject(duplicateRegion)).toThrow(/regions\.region-1/);
  });
});

describe("indexProject event ordering", () => {
  test("sorts non-chronological input events by time without mutating the project", () => {
    const project = minimalProject();
    // Pushed out of chronological order, with ids whose lexical order disagrees
    // with time order: "a-late" sorts first but happens last, "z-early" sorts
    // last but happens first. Sorting by id alone, or deriving eventTimes from
    // the unsorted input, both produce a wrong order here.
    project.events.push(
      { id: "a-late", time: "2020-03-10", type: "policy", title: "Late" },
      { id: "z-early", time: "2020-01-10", type: "outbreak", title: "Early" },
    );
    const inputBefore = structuredClone(project.events);

    const index = indexProject(project);

    expect(index.events.map((event) => event.id)).toEqual(["z-early", "a-late"]);
    expect(index.eventTimes).toEqual([Date.UTC(2020, 0, 10), Date.UTC(2020, 2, 10)]);
    for (let i = 1; i < index.eventTimes.length; i++) {
      expect(index.eventTimes[i]!).toBeGreaterThan(index.eventTimes[i - 1]!);
    }
    // February: only the January event has happened yet.
    expect(stateAt(index, Date.UTC(2020, 1, 15)).events.map((event) => event.id)).toEqual(["z-early"]);
    // Indexing copies rather than reordering or rewriting the input.
    expect(index.events).not.toBe(project.events);
    expect(project.events).toEqual(inputBefore);
    expect(project.events.map((event) => event.id)).toEqual(["a-late", "z-early"]);
  });
});

describe("region state propagation", () => {
  test("region state carries entityId and label, absent ones stay undefined", () => {
    const project = minimalProject();
    project.entities.push({ id: "org-1", name: "Beijing CDC", kind: "organization" });
    project.regions.push({
      id: "region-tagged",
      scale: { type: "categorical", stops: [{ value: "low", color: "#00ff00" }] },
      states: [
        { time: "2020-02-01", value: "low", entityId: "org-1", label: "Beijing CDC" },
        { time: "2020-04-01", value: "high" },
      ],
    });
    const index = indexProject(project);

    const tagged = stateAt(index, Date.UTC(2020, 1, 15)).regions[0]!;
    expect(tagged.value).toBe("low");
    expect(tagged.entityId).toBe("org-1");
    expect(tagged.label).toBe("Beijing CDC");

    // The second state carries neither field; they must not leak from the first.
    const bare = stateAt(index, Date.UTC(2020, 3, 15)).regions[0]!;
    expect(bare.value).toBe("high");
    expect(bare.entityId).toBeUndefined();
    expect(bare.label).toBeUndefined();
  });
});
