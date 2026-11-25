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

  test("merges story.auto with explicit options, and explicit options win per field", () => {
    const project = projectWithEvents();
    project.story = { auto: { maxScenes: 1, minSceneSeconds: 2 } };

    const fromStory = buildNarrative(project, indexProject(project));
    expect(fromStory.scenes).toHaveLength(1);
    expect(fromStory.scenes[0]!.end - fromStory.scenes[0]!.start).toBeCloseTo(2, 9);

    const merged = buildNarrative(project, indexProject(project), { maxScenes: 2 });
    expect(merged.scenes).toHaveLength(2);
    expect(merged.scenes[0]!.end - merged.scenes[0]!.start).toBeCloseTo(2, 9);

    const overridden = buildNarrative(project, indexProject(project), { maxScenes: 2, minSceneSeconds: 1 });
    expect(overridden.scenes).toHaveLength(2);
    expect(overridden.scenes[0]!.end - overridden.scenes[0]!.start).toBeCloseTo(1.6, 9);
  });

  test("fills authored gaps with automatic beats built from real changes", () => {
    const project = projectWithEvents();
    project.events.push({ id: "early-2", time: "2020-01-20", placeId: "beijing", type: "outbreak", title: "Early 2" });
    project.story = {
      scenes: [{ id: "summer", from: "2020-06-01", to: "2020-07-01", durationSeconds: 2, title: "Summer" }],
    };
    const plan = buildNarrative(project, indexProject(project));
    const summer = plan.scenes.find((scene) => scene.id === "summer")!;
    const leading = plan.scenes.slice(0, plan.scenes.indexOf(summer));
    expect(leading).toHaveLength(2);
    for (const scene of leading) {
      expect(scene.camera[0]).toBeLessThanOrEqual(116.4);
      expect(scene.camera[1]).toBeLessThanOrEqual(39.9);
      expect(scene.camera[2]).toBeGreaterThanOrEqual(116.4);
      expect(scene.camera[3]).toBeGreaterThanOrEqual(39.9);
    }
    expect(new Set(plan.scenes.map((scene) => scene.id)).size).toBe(plan.scenes.length);
    const tail = plan.scenes.at(-1)!;
    expect(tail.camera).toEqual(project.map.bbox);
    expect(tail.end - tail.start).toBeCloseTo(3, 9);
    expectPlayable(plan);
  });

  test("keeps a full-map scene only for authoring gaps without changes", () => {
    const project = minimalProject();
    project.story = {
      scenes: [{ id: "middle", from: "2020-06-01", to: "2020-07-01", durationSeconds: 2 }],
    };
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes).toHaveLength(3);
    expect(plan.scenes[1]!.id).toBe("middle");
    for (const scene of [plan.scenes[0]!, plan.scenes[2]!]) {
      expect(scene.camera).toEqual(project.map.bbox);
      expect(scene.end - scene.start).toBeCloseTo(3, 9);
    }
    expectPlayable(plan);
  });

  test("caps only automatic scenes and never drops authored ones", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "s1", from: "2020-02-01", to: "2020-03-01", durationSeconds: 1 },
        { id: "s2", from: "2020-04-01", to: "2020-05-01", durationSeconds: 1 },
        { id: "s3", from: "2020-07-01", to: "2020-08-01", durationSeconds: 1 },
      ],
    };
    const plan = buildNarrative(project, indexProject(project), { maxScenes: 1 });
    const authoredIds = new Set(["s1", "s2", "s3"]);
    expect(plan.scenes.filter((scene) => authoredIds.has(scene.id)).map((scene) => scene.id)).toEqual(["s1", "s2", "s3"]);
    expect(plan.scenes.filter((scene) => !authoredIds.has(scene.id))).toHaveLength(1);
    expectPlayable(plan);
  });

  test("does not crash or lose the plan on maxScenes: 0", () => {
    const project = projectWithEvents();
    const plan = buildNarrative(project, indexProject(project), { maxScenes: 0 });
    expect(plan.scenes.length).toBeGreaterThanOrEqual(1);
    expectPlayable(plan);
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
    const zeroWindow = plan.scenes.find((scene) => scene.id === "zero-window")!;
    expect(zeroWindow.projectFrom).toBe(zeroWindow.projectTo);
    expect(zeroWindow.end - zeroWindow.start).toBeCloseTo(2, 9);
    const moment = narrativeAt(plan, (zeroWindow.start + zeroWindow.end) / 2);
    expect(moment.scene.id).toBe("zero-window");
    expect(moment.projectTime).toBe(zeroWindow.projectFrom);
    expect(moment.progress).toBeCloseTo(0.5, 9);
    expectPlayable(plan);
  });

  test("clamps automatic scene ranges to the project window", () => {
    const project = projectWithEvents();
    project.events.push(
      { id: "before-window", time: "2019-06-01", placeId: "beijing", type: "outbreak", title: "Before" },
      { id: "after-window", time: "2021-06-01", placeId: "shanghai", type: "outbreak", title: "After" },
    );
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes.length).toBeGreaterThan(1);
    for (const scene of plan.scenes) {
      expect(scene.projectFrom).toBeGreaterThanOrEqual(Date.UTC(2020, 0, 1));
      expect(scene.projectTo).toBeLessThanOrEqual(Date.UTC(2020, 11, 31));
    }
    expectPlayable(plan);
  });

  test("keeps generated ids unique when they would collide with authored ids", () => {
    const project = projectWithEvents();
    project.events.splice(1, 1);
    project.story = {
      scenes: [{ id: "gap-end", from: "2020-03-01", to: "2020-04-01", durationSeconds: 2 }],
    };
    const plan = buildNarrative(project, indexProject(project));
    const ids = plan.scenes.map((scene) => scene.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("gap-end");
    expect(ids).toContain("gap-end-2");
    expect(plan.scenes.filter((scene) => scene.id === "gap-end")).toHaveLength(1);
    expectPlayable(plan);
  });

  test("gives every scene its own layerIds array", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [{ id: "middle", from: "2020-06-01", to: "2020-07-01", durationSeconds: 2 }],
    };
    const plan = buildNarrative(project, indexProject(project));
    expect(plan.scenes.length).toBeGreaterThan(1);
    const first = plan.scenes[0]!.layerIds;
    const second = plan.scenes[1]!.layerIds;
    expect(first).toEqual(["points-main"]);
    expect(second).toEqual(["points-main"]);
    expect(first).not.toBe(second);
    first.push("mutated");
    expect(second).not.toContain("mutated");

    const autoProject = projectWithEvents();
    const autoPlan = buildNarrative(autoProject, indexProject(autoProject));
    expect(autoPlan.scenes.length).toBeGreaterThan(1);
    expect(autoPlan.scenes[0]!.layerIds).not.toBe(autoPlan.scenes[1]!.layerIds);
  });

  test("does not make overlapping authored scenes invertible", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "wide", from: "2020-01-05", to: "2020-04-01", durationSeconds: 2, title: "Wide" },
        { id: "inner", from: "2020-02-01", to: "2020-03-01", durationSeconds: 2, title: "Inner" },
      ],
    };
    const plan = buildNarrative(project, indexProject(project));
    const withinOverlap = Date.UTC(2020, 1, 15);
    const inner = plan.scenes.find((scene) => scene.id === "inner")!;
    const presentation = presentationTimeForProject(plan, withinOverlap);
    expect(presentation).toBeLessThan(inner.start);
    expect(narrativeAt(plan, presentation).scene.id).toBe("wide");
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
