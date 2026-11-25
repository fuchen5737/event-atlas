import { describe, expect, test } from "vitest";

import { minimalProject, validateProject, type AtlasProject } from "@event-atlas/schema";

import { createController } from "./controller.js";
import { indexProject } from "./index-project.js";
import { parseTime } from "./time.js";

function validated(project: AtlasProject): AtlasProject {
  const result = validateProject(project);
  if (!result.ok) throw new Error(`expected a valid project, got: ${result.errors.join("; ")}`);
  return result.project;
}

function fullProject(): AtlasProject {
  const project = minimalProject();
  project.places.push(
    { id: "beijing", name: "Beijing", coords: [116.4, 39.9] },
    { id: "shanghai", name: "Shanghai", coords: [121.5, 31.2] },
  );
  project.events.push({
    id: "outbreak",
    time: "2020-02-01",
    placeId: "beijing",
    type: "outbreak",
    title: "First case",
  });
  project.routes.push({
    id: "supply",
    mode: "arrow",
    points: [
      { time: "2020-03-01", coords: [116.4, 39.9] },
      { time: "2020-04-01", coords: [121.5, 31.2] },
    ],
  });
  project.regions.push({
    id: "severity",
    placeId: "beijing",
    scale: {
      type: "categorical",
      stops: [
        { value: "low", color: "#00ff00" },
        { value: "high", color: "#ff0000" },
      ],
    },
    states: [
      { time: "2020-05-01", value: "low" },
      { time: "2020-07-01", value: "high" },
    ],
  });
  project.layers.push(
    { id: "points-main", kind: "points", from: "events" },
    { id: "routes-main", kind: "routes", from: "routes" },
    { id: "regions-main", kind: "regions", from: "regions" },
  );
  project.story = {
    scenes: [{ id: "scene-summit", from: "2020-06-01", to: "2020-06-15", title: "Summit" }],
  };
  return project;
}

describe("validated projects are indexable", () => {
  test("a validated minimal project indexes and drives a controller", () => {
    const project = validated(minimalProject());
    const index = indexProject(project);
    expect(index.project).toBe(project);

    const controller = createController(project);
    expect(Number.isFinite(controller.duration)).toBe(true);
    controller.play();
    controller.advance(1);
    expect(controller.frame.presentationTime).toBeGreaterThan(0);
    expect(Number.isFinite(controller.frame.projectTime)).toBe(true);
    controller.destroy();
  });

  test("a validated project with every time-bearing collection indexes", () => {
    const project = validated(fullProject());
    const index = indexProject(project);
    expect(index.events.map((event) => event.id)).toEqual(["outbreak"]);
    expect(index.routeTimes.get("supply")).toEqual([
      Date.UTC(2020, 2, 1),
      Date.UTC(2020, 3, 1),
    ]);
    expect(index.regionTimes.get("severity")).toEqual([Date.UTC(2020, 4, 1), Date.UTC(2020, 6, 1)]);
  });

  // The contract the review found inverted: anything `validateProject` accepts
  // must survive `indexProject` without an `AtlasTimeError`. Each mutation here
  // used to pass validation and then throw at index time.
  test("nothing validateProject accepts is rejected by indexProject", () => {
    const mutations: Array<(project: AtlasProject) => void> = [
      (project) => {
        project.time.start = "soon";
      },
      (project) => {
        project.time.start = "2021-02-29";
      },
      (project) => {
        project.time.start = "2020-12-31";
        project.time.end = "2020-01-01";
      },
      (project) => {
        project.time.end = "120-01-01";
      },
      (project) => {
        project.events[0]!.time = "March 1st";
      },
      (project) => {
        project.events[0]!.endTime = "2019-01-01";
      },
      (project) => {
        project.events[0]!.endTime = "later";
      },
      (project) => {
        project.routes[0]!.points[1]!.time = "tomorrow";
      },
      (project) => {
        project.regions[0]!.states[0]!.time = "2020-13-01";
      },
      (project) => {
        project.story!.scenes![0]!.to = "2020-02-30";
      },
    ];

    for (const mutate of mutations) {
      const project = fullProject();
      mutate(project);
      const result = validateProject(project);
      if (!result.ok) continue; // rejected at validation time, which is the fix
      expect(() => indexProject(result.project)).not.toThrow();
    }
  });
});

describe("schema grammar and parseTime stay in lockstep", () => {
  // The schema package cannot import core (core depends on schema), so the
  // grammar exists twice. This pins the two copies together: for every probe,
  // validation accepts the string if and only if `parseTime` parses it.
  test("validation accepts exactly the strings parseTime parses", () => {
    const probes = [
      "2020-01-01",
      "2020-02-29",
      "2021-02-29",
      "2020-12-31T23:59:59",
      "2020-01-01T08:00",
      "2020-01-01T08:00:00.5",
      "2020-01-01T08:00:00.500+08:00",
      "2020-01-01T08:00:00Z",
      "2020-01-01T08:00:00-05:30",
      "2020-01-01T24:00:00",
      "2020-13-01",
      "2020-00-10",
      "2020-04-31",
      "2020-01-01T08:60:00",
      "2020-01-01T08:00:60",
      "2020-01-01T08:00:00+24:00",
      "0000-01-01",
      "10000-01-01",
      "120-01-01",
      "-0001-01-01",
      "2020-1-1",
      "2020-01-01 08:00",
      "March 1st",
      "soon",
      "",
      "2020-01-01T08",
    ];

    for (const probe of probes) {
      const project = minimalProject();
      // Both ends get the probe so a zero-length window isolates the grammar:
      // an inverted window would fail the ordering rule instead.
      project.time.start = probe;
      project.time.end = probe;
      const accepted = validateProject(project).ok;
      let parses = true;
      try {
        parseTime(probe);
      } catch {
        parses = false;
      }
      expect({ probe, accepted }).toEqual({ probe, accepted: parses });
    }
  });
});

describe("four capabilities end to end", () => {
  test("events, routes, regions and an authored scene share one validated timeline", () => {
    const project = validated(fullProject());
    const controller = createController(project);

    const sceneIds: string[] = [];
    controller.on("scenechange", (payload) => {
      sceneIds.push((payload as { scene: { id: string } }).scene.id);
    });

    // The point event appears once the playhead passes its time.
    controller.seekProject("2020-02-01");
    expect(controller.frame.map.events.map((event) => event.id)).toEqual(["outbreak"]);

    // Route progress advances between its two points (2020-03-01 to 2020-04-01).
    controller.seekProject("2020-03-05");
    const early = controller.frame.map.routes[0]!;
    expect(early.route.id).toBe("supply");
    expect(early.progress).toBeGreaterThan(0);
    expect(early.progress).toBeLessThan(1);

    controller.seekProject("2020-03-16T12:00:00Z");
    expect(controller.frame.map.routes[0]!.progress).toBeCloseTo(0.5, 6);

    controller.seekProject("2020-04-15");
    expect(controller.frame.map.routes[0]!.progress).toBeCloseTo(1, 6);

    // The region value switches exactly at its second state time.
    controller.seekProject("2020-06-01");
    expect(controller.frame.map.regions[0]!.value).toBe("low");
    controller.seekProject("2020-07-01");
    expect(controller.frame.map.regions[0]!.value).toBe("high");

    // The authored scene is announced exactly once over one ascending pass.
    expect(sceneIds.filter((id) => id === "scene-summit")).toHaveLength(1);
    expect(controller.frame.layerIds).toEqual(["points-main", "routes-main", "regions-main"]);

    controller.destroy();
  });

  test("an authored scene keeps its window while events stay visible", () => {
    const project = validated(fullProject());
    const controller = createController(project);

    controller.seekProject("2020-06-08");
    const frame = controller.frame;
    expect(frame.scene.id).toBe("scene-summit");
    expect(frame.scene.title).toBe("Summit");
    expect(frame.map.events.map((event) => event.id)).toEqual(["outbreak"]);
    expect(frame.map.regions[0]!.value).toBe("low");

    controller.destroy();
  });

  test("two adjacent authored scenes each emit scenechange exactly once", () => {
    const project = validated(fullProject());
    project.story = {
      scenes: [
        { id: "opening", from: "2020-02-01", to: "2020-03-01" },
        { id: "closing", from: "2020-03-01", to: "2020-04-01" },
      ],
    };
    const controller = createController(project);

    const sceneIds: string[] = [];
    controller.on("scenechange", (payload) => {
      sceneIds.push((payload as { scene: { id: string } }).scene.id);
    });

    controller.seekProject("2020-02-15");
    expect(controller.frame.scene.id).toBe("opening");
    controller.seekProject("2020-03-15");
    expect(controller.frame.scene.id).toBe("closing");

    expect(sceneIds.filter((id) => id === "opening")).toHaveLength(1);
    expect(sceneIds.filter((id) => id === "closing")).toHaveLength(1);

    controller.destroy();
  });
});
