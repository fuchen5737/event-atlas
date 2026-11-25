import { describe, expect, test, vi } from "vitest";

import { minimalProject } from "@event-atlas/schema";

import { createController } from "./controller.js";

function projectWithEvents() {
  const project = minimalProject();
  project.places.push({ id: "beijing", name: "Beijing", coords: [116.4, 39.9] });
  project.events.push({
    id: "first",
    time: "2020-01-10",
    placeId: "beijing",
    type: "outbreak",
    title: "First case",
  });
  project.layers.push({ id: "points-main", kind: "points", from: "events" });
  return project;
}

describe("createController", () => {
  test("starts paused at presentation time zero", () => {
    const controller = createController(projectWithEvents());
    expect(controller.frame.presentationTime).toBe(0);
    expect(controller.frame.map.events).toEqual([]);
    controller.destroy();
  });

  test("advance moves time, emits changes and stops at the end", () => {
    const controller = createController(projectWithEvents(), { narrative: { maxScenes: 2 } });
    const timechange = vi.fn();
    const playstate = vi.fn();
    controller.on("timechange", timechange);
    controller.on("playstatechange", playstate);
    controller.play();
    controller.advance(0.5);
    expect(controller.frame.presentationTime).toBeCloseTo(0.5);
    expect(timechange).toHaveBeenCalled();
    controller.advance(controller.duration + 10);
    expect(controller.frame.presentationTime).toBe(controller.duration);
    expect(playstate).toHaveBeenLastCalledWith({ playing: false });
    controller.destroy();
  });

  test("seekProject maps into presentation time and shows the matching event", () => {
    const controller = createController(projectWithEvents());
    controller.seekProject("2020-01-10");
    expect(controller.frame.map.events.map((event) => event.id)).toEqual(["first"]);
    expect(controller.frame.presentationTime).toBeGreaterThan(0);
    controller.destroy();
  });

  test("setLayers filters the frame and unsubscribe works", () => {
    const controller = createController(projectWithEvents());
    controller.setLayers(["points-main"]);
    expect(controller.frame.layerIds).toEqual(["points-main"]);
    const handler = vi.fn();
    const off = controller.on("timechange", handler);
    off();
    controller.seek(1);
    expect(handler).not.toHaveBeenCalled();
    controller.destroy();
  });
});

describe("controller input guards", () => {
  test("advance before play is a no-op", () => {
    const controller = createController(projectWithEvents());
    const timechange = vi.fn();
    controller.on("timechange", timechange);
    controller.advance(1);
    expect(controller.frame.presentationTime).toBe(0);
    expect(controller.playing).toBe(false);
    expect(timechange).not.toHaveBeenCalled();
    controller.destroy();
  });

  test("a negative dt never rewinds time", () => {
    const controller = createController(projectWithEvents());
    controller.play();
    controller.advance(1);
    const before = controller.frame.presentationTime;
    controller.advance(-5);
    expect(controller.frame.presentationTime).toBe(before);
    expect(controller.playing).toBe(true);
    controller.destroy();
  });

  test("a non-finite dt does not corrupt time or hang playback", () => {
    const controller = createController(projectWithEvents(), { narrative: { maxScenes: 2 } });
    controller.play();
    controller.advance(0.5);
    const before = controller.frame.presentationTime;

    for (const dt of [Number.NaN, Infinity, -Infinity]) controller.advance(dt);

    expect(controller.frame.presentationTime).toBe(before);
    expect(controller.playing).toBe(true);
    expect(Number.isFinite(controller.frame.projectTime)).toBe(true);
    expect(Number.isFinite(controller.frame.scene.camera[0])).toBe(true);

    controller.advance(0.25);
    expect(controller.frame.presentationTime).toBeCloseTo(before + 0.25);
    controller.destroy();
  });

  test("seek clamps beyond both ends and ignores NaN", () => {
    const controller = createController(projectWithEvents());
    controller.seek(-5);
    expect(controller.frame.presentationTime).toBe(0);
    controller.seek(controller.duration + 5);
    expect(controller.frame.presentationTime).toBe(controller.duration);
    controller.seek(Number.NaN);
    expect(controller.frame.presentationTime).toBe(controller.duration);
    expect(Number.isFinite(controller.frame.projectTime)).toBe(true);
    controller.destroy();
  });

  test("seekProject clamps outside the project window", () => {
    const controller = createController(projectWithEvents());
    controller.seekProject("2019-01-01");
    expect(controller.frame.presentationTime).toBe(0);
    expect(controller.frame.map.events).toEqual([]);
    controller.seekProject("2021-01-01");
    expect(controller.frame.presentationTime).toBe(controller.duration);
    expect(controller.frame.map.events.map((event) => event.id)).toEqual(["first"]);
    controller.destroy();
  });

  test("seekProject with an invalid time throws and leaves playback untouched", () => {
    const controller = createController(projectWithEvents());
    controller.play();
    controller.seek(1);
    const before = controller.frame.presentationTime;

    expect(() => controller.seekProject("not-a-date")).toThrow();

    expect(controller.playing).toBe(true);
    expect(controller.frame.presentationTime).toBe(before);
    controller.destroy();
  });
});

describe("controller listeners", () => {
  test("unsubscribing during emit does not disturb the remaining handlers", () => {
    const controller = createController(projectWithEvents());
    const calls: string[] = [];
    let offSecond: () => void = () => {};
    controller.on("timechange", () => {
      calls.push("first");
      offSecond();
    });
    offSecond = controller.on("timechange", () => calls.push("second"));

    controller.seek(1);
    expect(calls).toEqual(["first"]);

    calls.length = 0;
    controller.seek(2);
    expect(calls).toEqual(["first"]);
    controller.destroy();
  });

  test("a handler that destroys the controller stops the remaining handlers", () => {
    const controller = createController(projectWithEvents());
    const second = vi.fn();
    controller.on("timechange", () => controller.destroy());
    controller.on("timechange", second);

    expect(() => controller.seek(1)).not.toThrow();
    expect(second).not.toHaveBeenCalled();
    expect(controller.playing).toBe(false);
  });
});

describe("controller lifecycle", () => {
  test("play after the end restarts from zero and keeps playing", () => {
    const controller = createController(projectWithEvents());
    controller.seek(controller.duration);
    controller.play();
    expect(controller.frame.presentationTime).toBe(0);
    expect(controller.playing).toBe(true);
    controller.destroy();
  });

  test("scenechange fires once per scene boundary crossing", () => {
    const project = projectWithEvents();
    project.places.push({ id: "shanghai", name: "Shanghai", coords: [121.5, 31.2] });
    project.events.push({
      id: "second",
      time: "2020-09-10",
      placeId: "shanghai",
      type: "outbreak",
      title: "Second case",
    });
    const controller = createController(project, { narrative: { maxScenes: 2 } });
    const scenes: string[] = [];
    controller.on("scenechange", (payload) => {
      scenes.push((payload as { scene: { id: string } }).scene.id);
    });

    controller.seek(0);
    const first = controller.frame.scene.id;
    expect(scenes).toEqual([first]);

    // Well inside the first scene: no boundary is crossed, so no event fires.
    controller.seek(controller.duration * 0.25);
    controller.seek(controller.duration * 0.25 + 0.01);
    expect(scenes).toEqual([first]);

    controller.seek(controller.duration);
    expect(scenes).toHaveLength(2);
    expect(scenes[1]).not.toBe(first);
    controller.destroy();
  });

  test("two controllers over the same project produce identical frames", () => {
    const project = projectWithEvents();
    const a = createController(project);
    const b = createController(project);
    for (const t of [0, 0.25, 0.5, 1, a.duration]) {
      a.seek(t);
      b.seek(t);
      expect(a.frame).toEqual(b.frame);
    }
    a.destroy();
    b.destroy();
  });

  test("every public method is inert after destroy", () => {
    const controller = createController(projectWithEvents());
    controller.seek(1);
    const before = controller.frame.presentationTime;
    const beforeScene = controller.frame.scene.id;
    controller.destroy();

    expect(() => {
      // `pause()` is already stopped here (destroy stopped playback), so it is
      // unobservable even without its guard; it is only checked for throwing.
      // It runs before `play()` so it cannot mask the guard on `play()`.
      controller.pause();
      controller.play();
      controller.advance(1);
      controller.seek(0);
      controller.seekProject("2020-01-10");
      // An empty selection is not what the controller holds, so this would
      // clear `layerIds` if `setLayers` were not destroyed-guarded.
      controller.setLayers([]);
      controller.on("timechange", () => {})();
      controller.destroy();
    }).not.toThrow();

    expect(controller.playing).toBe(false); // play() would have set this true
    expect(controller.frame.presentationTime).toBe(before); // seek(0)/seekProject would move it
    expect(controller.frame.layerIds).toEqual(["points-main"]); // setLayers([]) would empty it
    expect(controller.frame.scene.id).toBe(beforeScene);
    expect(Number.isFinite(controller.frame.projectTime)).toBe(true);
  });

  test("a playstatechange handler that destroys during seekProject stops the seek", () => {
    const controller = createController(projectWithEvents());
    controller.play();
    controller.advance(0.5);
    const before = controller.frame;

    // The pause inside seekProject emits playstatechange; destroying there must
    // stop the seek before it writes time or emits a timechange.
    controller.on("playstatechange", () => controller.destroy());

    expect(() => controller.seekProject("2021-01-01")).not.toThrow();
    expect(controller.playing).toBe(false);
    expect(controller.frame).toBe(before);
    expect(controller.frame.presentationTime).toBe(before.presentationTime);
  });

  test("a handler registered after destroy never fires", () => {
    const controller = createController(projectWithEvents());
    controller.destroy();
    const handler = vi.fn();
    controller.on("timechange", handler);
    controller.setLayers([]);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("controller frames are snapshots", () => {
  test("the getter returns the same object that event payloads receive", () => {
    const controller = createController(projectWithEvents());
    const payloads: unknown[] = [];
    controller.on("timechange", (payload) => payloads.push(payload));
    controller.on("scenechange", (payload) => payloads.push(payload));

    controller.seek(1);
    const frame = controller.frame;
    expect(payloads.length).toBeGreaterThan(0);
    for (const payload of payloads) expect(payload).toBe(frame);

    payloads.length = 0;
    controller.setLayers(["points-main"]);
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toBe(controller.frame);

    controller.destroy();
  });

  test("mutating a returned layerIds array does not change controller state", () => {
    const controller = createController(projectWithEvents());
    controller.setLayers(["points-main"]);

    const frame = controller.frame;
    frame.layerIds.push("injected");
    frame.layerIds.length = 0;

    expect(controller.frame.layerIds).toEqual(["points-main"]);

    // A fresh write must not inherit the mutation either.
    controller.seek(1);
    expect(controller.frame.layerIds).toEqual(["points-main"]);

    controller.destroy();
  });
});

describe("controller degenerate projects", () => {
  test("a point-place-only project yields finite frames and a playable duration", () => {
    const project = minimalProject();
    project.places.push({ id: "spot", name: "Spot", coords: [100, 30] });
    project.events.push({
      id: "only",
      time: "2020-03-01",
      placeId: "spot",
      type: "outbreak",
      title: "Only event",
    });
    project.layers.push({ id: "points-main", kind: "points", from: "events" });

    const controller = createController(project);
    expect(Number.isFinite(controller.duration)).toBe(true);
    expect(controller.duration).toBeGreaterThan(0);

    const [mapMinX, mapMinY, mapMaxX, mapMaxY] = project.map.bbox;
    const mapWidth = mapMaxX - mapMinX;
    const mapHeight = mapMaxY - mapMinY;

    for (let step = 0; step <= 20; step++) {
      controller.seek((controller.duration * step) / 20);
      const frame = controller.frame;
      expect(Number.isFinite(frame.presentationTime)).toBe(true);
      expect(Number.isFinite(frame.projectTime)).toBe(true);
      for (const value of frame.scene.camera) expect(Number.isFinite(value)).toBe(true);
      // Non-degenerate and not absurd: a zero-span place bbox must be inflated
      // into a real viewport, and that viewport must stay within the map.
      expect(frame.scene.camera[2]).toBeGreaterThan(frame.scene.camera[0]);
      expect(frame.scene.camera[3]).toBeGreaterThan(frame.scene.camera[1]);
      expect(frame.scene.camera[2] - frame.scene.camera[0]).toBeLessThan(mapWidth);
      expect(frame.scene.camera[3] - frame.scene.camera[1]).toBeLessThan(mapHeight);
      expect(Array.isArray(frame.map.events)).toBe(true);
    }

    controller.play();
    controller.advance(controller.duration);
    expect(controller.frame.presentationTime).toBe(controller.duration);
    expect(controller.playing).toBe(false);
    controller.destroy();
  });

  test("seekProject into overlapping authored scenes stays inside the plan", () => {
    const project = projectWithEvents();
    project.story = {
      scenes: [
        { id: "a", from: "2020-01-01", to: "2020-06-01" },
        { id: "b", from: "2020-03-01", to: "2020-09-01" },
      ],
    };
    const controller = createController(project);

    for (const time of ["2020-01-01", "2020-04-01", "2020-08-01", "2020-12-31"]) {
      controller.seekProject(time);
      const frame = controller.frame;
      expect(Number.isFinite(frame.presentationTime)).toBe(true);
      expect(frame.presentationTime).toBeGreaterThanOrEqual(0);
      expect(frame.presentationTime).toBeLessThanOrEqual(controller.duration);
      expect(Number.isFinite(frame.projectTime)).toBe(true);
      const target = Date.parse(`${time}T00:00:00.000Z`);
      expect(Math.abs(frame.projectTime - target)).toBeLessThan(2_000);
    }

    controller.destroy();
  });
});

describe("re-entrant writes keep one snapshot per write", () => {
  function twoSceneProject() {
    const project = projectWithEvents();
    project.places.push({ id: "shanghai", name: "Shanghai", coords: [121.5, 31.2] });
    project.events.push({
      id: "second",
      time: "2020-09-10",
      placeId: "shanghai",
      type: "outbreak",
      title: "Second case",
    });
    project.story = {
      scenes: [
        { id: "first-scene", from: "2020-01-01", to: "2020-05-01" },
        { id: "second-scene", from: "2020-05-01", to: "2020-09-30" },
      ],
    };
    return project;
  }

  test("a scenechange handler that seeks does not change the outer timechange payload", () => {
    const controller = createController(twoSceneProject());
    const timechanges: { projectTime: number; sceneId: string; presentationTime: number }[] = [];
    let seeked = false;

    // Jumping to the second scene emits scenechange; the handler seeks away.
    controller.on("scenechange", (payload) => {
      const sceneId = (payload as { scene: { id: string } }).scene.id;
      if (sceneId === "second-scene" && !seeked) {
        seeked = true;
        controller.seek(0.25);
      }
    });
    controller.on("timechange", (payload) => {
      const frame = payload as { projectTime: number; scene: { id: string }; presentationTime: number };
      timechanges.push({
        projectTime: frame.projectTime,
        sceneId: frame.scene.id,
        presentationTime: frame.presentationTime,
      });
    });

    // Presentation time 7 is inside the second authored scene (5..10).
    const target = 7;
    controller.seek(target);

    expect(seeked).toBe(true);

    // The handler's seek emitted its own timechange, then the outer write emitted
    // its own. The outer payload must carry the snapshot taken before the seek.
    const outer = timechanges.filter((change) => Math.abs(change.presentationTime - target) < 1e-9);
    expect(outer).toHaveLength(1);
    expect(outer[0]!.sceneId).toBe("second-scene");

    // The outer project time is the one that belongs to the outer write, not the
    // 0.25-second playhead the handler moved to.
    const inner = timechanges.find((change) => Math.abs(change.presentationTime - 0.25) < 1e-9);
    expect(inner).toBeDefined();
    expect(outer[0]!.projectTime).not.toBeCloseTo(inner!.projectTime, 0);
    expect(outer[0]!.projectTime).toBeGreaterThan(inner!.projectTime);

    // The final state is the handler's seek, not the outer write.
    expect(controller.frame.presentationTime).toBeCloseTo(0.25);

    controller.destroy();
  });

  test("every listener for one write receives the same frame object", () => {
    const controller = createController(twoSceneProject());
    const seen: unknown[] = [];
    controller.on("scenechange", (payload) => seen.push(payload));
    controller.on("timechange", (payload) => seen.push(payload));

    controller.seek(controller.duration - 0.5);

    // scenechange and timechange for a single write share one frame object.
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);

    controller.destroy();
  });

  test("advance computes the next time from the pre-write playhead", () => {
    const controller = createController(twoSceneProject());
    const timechanges: number[] = [];
    controller.on("timechange", (payload) => {
      timechanges.push((payload as { presentationTime: number }).presentationTime);
    });

    controller.play();
    controller.advance(1);
    controller.advance(1);

    expect(timechanges).toHaveLength(2);
    expect(timechanges[0]).toBeCloseTo(1);
    expect(timechanges[1]).toBeCloseTo(2);

    controller.destroy();
  });
});
