import { describe, expect, test } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { indexProject } from "./index-project.js";
import { buildNarrative, narrativeAt, presentationTimeForProject } from "./narrative.js";

function projectWithEvents() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.places.push({ id: "shanghai", name: "Shanghai", coords: [121.5, 31.2] });
  project.events.push(
    { id: "a", time: "2020-01-10", placeId: "beijing", type: "outbreak", title: "A" },
    { id: "b", time: "2020-06-10", placeId: "shanghai", type: "outbreak", title: "B" },
  );
  project.layers.push({ id: "points-main", kind: "points", from: "events" });
  return project;
}

describe("buildNarrative", () => {
  test("creates a full-map scene for a project without changes", () => {
    const project = minimalProject();
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes).toHaveLength(1);
    expect(plan.scenes[0]!.camera).toEqual(project.map.bbox);
    expect(plan.duration).toBe(5);
  });

  test("clusters changes, caps scenes and keeps cameras on data", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project), { maxScenes: 2 });
    expect(plan.scenes.length).toBeLessThanOrEqual(2);
    expect(plan.scenes[0]!.camera[0]).toBeLessThanOrEqual(116.4);
    expect(plan.scenes[0]!.camera[2]).toBeGreaterThanOrEqual(116.4);
    expect(plan.scenes.at(-1)!.layerIds).toEqual(["points-main"]);
  });

  test("uses authored scenes and fills gaps", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "beijing-scene", from: "2020-01-05", to: "2020-01-20", durationSeconds: 3, title: "Beijing" },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes.find((scene) => scene.id === "beijing-scene")?.title).toBe("Beijing");
    expect(plan.scenes[0]!.start).toBe(0);
    expect(plan.scenes.at(-1)!.end).toBe(plan.duration);
    expect(plan.scenes.length).toBeGreaterThanOrEqual(2);
  });
});

describe("narrativeAt", () => {
  test("maps presentation time to project time and clamps at the end", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project));
    const middle = narrativeAt(plan, plan.duration / 2);
    expect(middle.projectTime).toBeGreaterThan(Date.UTC(2020, 0, 1));
    expect(middle.projectTime).toBeLessThan(Date.UTC(2020, 11, 31));
    const end = narrativeAt(plan, plan.duration + 100);
    expect(end.scene).toBe(plan.scenes.at(-1));
    expect(end.progress).toBe(1);
  });

  test("inverts a project time inside a scene", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project));
    const scene = plan.scenes[0]!;
    const projectTime = (scene.projectFrom + scene.projectTo) / 2;
    const presentation = presentationTimeForProject(plan, projectTime);
    expect(narrativeAt(plan, presentation).projectTime).toBeCloseTo(projectTime, -2);
  });
});

function expectPlayable(plan: ReturnType<typeof buildNarrative>) {
  expect(plan.scenes[0]!.start).toBe(0);
  expect(plan.scenes.at(-1)!.end).toBe(plan.duration);
  for (const scene of plan.scenes) {
    expect(scene.end).toBeGreaterThan(scene.start);
    expect(scene.projectTo).toBeGreaterThanOrEqual(scene.projectFrom);
    expect(scene.projectFrom).toBeGreaterThanOrEqual(Date.UTC(2020, 0, 1));
    expect(scene.projectTo).toBeLessThanOrEqual(Date.UTC(2020, 11, 31));
    expect(narrativeAt(plan, (scene.start + scene.end) / 2).scene.id).toBe(scene.id);
  }
}

describe("narrative mapping probes", () => {
  test("keeps overlapping authored scenes in authored order", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "wide", from: "2020-01-05", to: "2020-04-01", durationSeconds: 2, title: "Wide" },
        { id: "inner", from: "2020-02-01", to: "2020-03-01", durationSeconds: 2, title: "Inner" },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes.filter((scene) => scene.title).map((scene) => scene.id)).toEqual(["wide", "inner"]);
    expectPlayable(plan);
  });

  test("clips authored scenes outside the project window to boundary instants", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "before", from: "2019-01-01", to: "2019-02-01", durationSeconds: 2 },
        { id: "after", from: "2021-01-01", to: "2021-02-01", durationSeconds: 2 },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    const before = plan.scenes.find((scene) => scene.id === "before")!;
    const after = plan.scenes.find((scene) => scene.id === "after")!;
    expect([before.projectFrom, before.projectTo]).toEqual([Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 1)]);
    expect([after.projectFrom, after.projectTo]).toEqual([Date.UTC(2020, 11, 31), Date.UTC(2020, 11, 31)]);
    expectPlayable(plan);
  });

  test("keeps zero-duration scenes playable", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "zero-seconds", from: "2020-01-05", to: "2020-02-01", durationSeconds: 0 },
        { id: "zero-window", from: "2020-03-01", to: "2020-03-01", durationSeconds: 2 },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    const zeroSeconds = plan.scenes.find((scene) => scene.id === "zero-seconds")!;
    expect(zeroSeconds.end - zeroSeconds.start).toBeCloseTo(0.1, 9);
    expectPlayable(plan);
  });

  test("plans a single full-window scene for an empty project", () => {
    const project = minimalProject();
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes).toHaveLength(1);
    expect(narrativeAt(plan, 0).projectTime).toBe(Date.UTC(2020, 0, 1));
    expect(narrativeAt(plan, plan.duration).projectTime).toBe(Date.UTC(2020, 11, 31));
    expect(narrativeAt(plan, -5).progress).toBe(0);
    expectPlayable(plan);
  });
});
