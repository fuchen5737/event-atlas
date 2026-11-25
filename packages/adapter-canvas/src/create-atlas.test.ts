import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AtlasController } from "@event-atlas/core";
import { minimalProject, type AtlasProject } from "@event-atlas/schema";

import { loadBasemap, type BasemapAsset } from "./assets.js";
import { drawDynamic } from "./renderer.js";
import { assertValidProject, createAtlas } from "./create-atlas.js";
import { AtlasRuntime } from "./runtime.js";
import type { AtlasEventName, AtlasInstance, CreateAtlasOptions } from "./types.js";
import { installTestDom, keyEvent, TestElement, type TestEventTarget } from "../test/test-dom.js";

vi.mock("./assets.js", () => ({ loadBasemap: vi.fn(), loadMedia: vi.fn() }));
vi.mock("./renderer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("./renderer.js")>(),
  drawStatic: vi.fn(),
  drawDynamic: vi.fn(),
}));

class TestCanvas extends TestElement {
  width = 300;
  height = 150;
  readonly context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  };
  readonly getContext = vi.fn(() => this.context);

  constructor() {
    super("canvas");
  }
}

class TestResizeObserver {
  static instances: TestResizeObserver[] = [];
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();

  constructor(readonly callback: () => void) {
    TestResizeObserver.instances.push(this);
  }
}

interface DebugHook {
  runtime: AtlasRuntime;
  controller: AtlasController;
  project: AtlasProject;
  renderOnce(): void;
}

interface DebugWindow extends TestEventTarget {
  devicePixelRatio: number;
  __atlasDebug?: DebugHook;
}

const basemap: BasemapAsset = {
  kind: "geojson",
  data: { type: "FeatureCollection", features: [] },
};

let testWindow: DebugWindow;
let container: TestElement;
let createElement: ReturnType<typeof vi.fn>;
let instances: AtlasInstance[];

beforeEach(() => {
  instances = [];
  TestResizeObserver.instances = [];
  testWindow = installTestDom() as DebugWindow;
  testWindow.devicePixelRatio = 1;
  createElement = vi.fn((tagName: string) => tagName === "canvas" ? new TestCanvas() : new TestElement(tagName));
  vi.stubGlobal("document", { activeElement: null, createElement });
  vi.stubGlobal("location", { search: "?debug" });
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.stubGlobal("Path2D", class {
    moveTo() {}
    lineTo() {}
    closePath() {}
  });
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.mocked(loadBasemap).mockResolvedValue(basemap);
  container = new TestElement("div");
});

afterEach(() => {
  for (const atlas of instances) atlas.destroy();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void } {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function selectableProject(): AtlasProject {
  const project = minimalProject();
  project.map.bbox = [0, 0, 100, 100];
  project.places.push({ id: "center", name: "Center", coords: [50, 50] });
  project.events.push({
    id: "event",
    time: "2020-06-01",
    placeId: "center",
    type: "moment",
    title: "Center event",
  });
  project.layers.push({ id: "points", kind: "points", from: "events" });
  return project;
}

function makeAtlas(
  project: AtlasProject = selectableProject(),
  options: Omit<CreateAtlasOptions, "project"> = { mode: "explore" },
): AtlasInstance {
  const atlas = createAtlas(container as unknown as HTMLElement, { project, ...options });
  instances.push(atlas);
  return atlas;
}

function debugHook(): DebugHook {
  const hook = testWindow.__atlasDebug;
  if (!hook) throw new Error("Expected installed debug hook");
  return hook;
}

function root(): TestElement {
  const element = container.children[0];
  if (!element) throw new Error("Expected atlas root");
  return element;
}

function dispatch(atlas: AtlasInstance, event: AtlasEventName): void {
  if (event === "select") {
    const { runtime } = debugHook();
    atlas.seekProject("2020-06-01");
    runtime.handlePointerDown(1, 400, 300);
    runtime.handlePointerUp(1, 400, 300);
  } else {
    atlas.seek(1);
  }
}

test("assertValidProject rejects invalid time before runtime creation", () => {
  const project = minimalProject();
  project.time.start = "not-a-date";
  expect(() => assertValidProject(project)).toThrow(/time/);
});

describe("createAtlas integration", () => {
  test("validates the project before creating DOM, runtime assets, or an observer", () => {
    const project = minimalProject();
    project.time.start = "not-a-date";

    expect(() => makeAtlas(project)).toThrow(/time/);
    expect(createElement).not.toHaveBeenCalled();
    expect(loadBasemap).not.toHaveBeenCalled();
    expect(TestResizeObserver.instances).toHaveLength(0);
    expect(container.children).toHaveLength(0);
  });

  test("rejects schema-valid structural errors before creating or appending DOM", () => {
    const project = minimalProject();
    project.places.push({ id: "alpha", name: "First", coords: [100, 30] });
    project.places.push({ id: "alpha", name: "Duplicate", coords: [110, 40] });
    const existing = new TestElement("span");
    container.append(existing);
    expect(() => assertValidProject(project)).not.toThrow();

    expect(() => makeAtlas(project)).toThrow(/duplicated/);
    expect(createElement).not.toHaveBeenCalled();
    expect(loadBasemap).not.toHaveBeenCalled();
    expect(TestResizeObserver.instances).toHaveLength(0);
    expect(container.children).toEqual([existing]);
  });

  test("assembles the runtime and UI and forwards public controls and getters", async () => {
    const project = selectableProject();
    const atlas = makeAtlas(project);
    await atlas.ready;
    const hook = debugHook();
    const element = root();
    const controls = element.querySelector('[role="group"]');

    expect(element.className).toBe("event-atlas-root");
    expect(element.getAttribute("role")).toBe("region");
    expect(element.getAttribute("aria-label")).toBe("Minimal atlas");
    expect(element.querySelector("canvas")).toBe(hook.runtime.canvas);
    expect(controls).not.toBeNull();
    expect(hook.project).toEqual(project);
    expect(atlas.duration).toBe(hook.controller.duration);
    expect(atlas.mode).toBe("explore");

    atlas.play();
    expect(atlas.playing).toBe(true);
    atlas.pause();
    expect(atlas.playing).toBe(false);
    atlas.seek(1);
    expect(atlas.frame.presentationTime).toBe(1);
    atlas.seekProject("2020-06-01");
    expect(atlas.frame.map.events.map((event) => event.id)).toContain("event");
    atlas.setLayers([]);
    expect(atlas.frame.layerIds).toEqual([]);
    atlas.setMode("story");
    expect(atlas.mode).toBe("story");
    expect(element.querySelector('[data-action="mode"]')?.textContent).toBe("探索");
  });

  test("applies authored scene layers on entry and excludes hidden points from rendering and UI", async () => {
    const project = selectableProject();
    project.events.push({
      id: "later-event",
      time: "2020-07-01",
      placeId: "center",
      type: "moment",
      title: "Later event",
    });
    project.routes.push({
      id: "route",
      mode: "line",
      points: [
        { time: "2020-01-01", coords: [0, 0] },
        { time: "2020-12-31", coords: [100, 100] },
      ],
    });
    project.layers.push({ id: "routes", kind: "routes", from: "routes" });
    project.story = {
      scenes: [
        { id: "routes-only", from: "2020-01-01", to: "2020-06-30", layers: ["routes"], durationSeconds: 1 },
        { id: "points-only", from: "2020-07-01", to: "2020-12-31", layers: ["points"], durationSeconds: 1 },
      ],
    };
    const atlas = makeAtlas(project, { mode: "story" });
    await atlas.ready;

    expect(atlas.frame.layerIds).toEqual(["routes"]);
    expect(debugHook().renderOnce).toBeTypeOf("function");
    debugHook().renderOnce();
    const initialFrame = vi.mocked(drawDynamic).mock.calls.at(-1)?.[1];
    expect(initialFrame?.map.events).toEqual([]);
    expect(initialFrame?.map.routes).toHaveLength(1);
    expect(root().querySelector('[data-role="events"]')?.querySelectorAll("button")).toEqual([]);

    debugHook().controller.seekProject("2020-07-01");

    expect(atlas.frame.layerIds).toEqual(["points"]);
    debugHook().renderOnce();
    expect(root().querySelector('[data-role="events"]')?.textContent).toContain("Center event");
    expect(root().querySelector('[data-role="events"]')?.textContent).toContain("Later event");
  });

  test("observes the root and routes resize notifications to the runtime", async () => {
    const atlas = makeAtlas();
    await atlas.ready;
    const observer = TestResizeObserver.instances[0];
    if (!observer) throw new Error("Expected resize observer");
    const resize = vi.spyOn(debugHook().runtime, "resize");

    expect(observer.observe).toHaveBeenCalledWith(root());
    observer.callback();
    expect(resize).toHaveBeenCalledTimes(1);
    atlas.destroy();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  test("waits for runtime readiness, synchronizes the UI, and starts once", async () => {
    const loading = deferred<BasemapAsset>();
    vi.mocked(loadBasemap).mockReturnValue(loading.promise);
    const start = vi.spyOn(AtlasRuntime.prototype, "start");
    const atlas = makeAtlas();

    expect(start).not.toHaveBeenCalled();
    loading.resolve(basemap);
    await atlas.ready;
    expect(start).toHaveBeenCalledTimes(1);
    expect(debugHook().runtime.canvas.width).toBe(800);
    expect(debugHook().runtime.canvas.height).toBe(600);
  });

  test("keeps the UI frame handler wired after readiness", async () => {
    const atlas = makeAtlas();
    await atlas.ready;
    const range = root().querySelector('input[type="range"]');
    if (!range) throw new Error("Expected playback range");

    atlas.seek(1);
    debugHook().renderOnce();
    expect(range.value).toBe("1");
  });

  test.each<AtlasEventName>(["timechange", "select"])("fans out %s and honors unsubscribe", async (event) => {
    const atlas = makeAtlas();
    await atlas.ready;
    const first = vi.fn();
    const removed = vi.fn();
    atlas.on(event, first);
    const unsubscribe = atlas.on(event, removed);
    unsubscribe();

    dispatch(atlas, event);
    expect(first).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
    if (event === "select") {
      expect(first.mock.calls[0]?.[0]).toMatchObject({ id: "event", title: "Center event" });
      expect(root().querySelector("aside")?.querySelector("h3")?.textContent).toBe("Center event");
    } else {
      expect(first.mock.calls[0]?.[0]).toBe(atlas.frame);
    }
  });

  test("forwards controls:false while retaining runtime controls", async () => {
    const atlas = makeAtlas(selectableProject(), { controls: false, mode: "explore" });
    await atlas.ready;

    expect(root().querySelector("canvas")).not.toBeNull();
    expect(root().querySelector('[role="group"]')).toBeNull();
    expect(root().querySelector('[data-role="events"]')).toBeNull();
    expect(root().querySelector("aside")).toBeNull();
    atlas.play();
    expect(atlas.playing).toBe(true);
    atlas.pause();
    expect(atlas.playing).toBe(false);
  });

  test("installs and removes its debug hook on destroy", async () => {
    const project = selectableProject();
    const atlas = makeAtlas(project);
    await atlas.ready;
    const hook = debugHook();

    expect(hook.project).toEqual(project);
    expect(hook.renderOnce).toBeTypeOf("function");
    atlas.destroy();
    expect(testWindow.__atlasDebug).toBeUndefined();
  });

  test("does not let an older instance delete a newer instance's debug hook", async () => {
    const older = makeAtlas();
    await older.ready;
    const olderHook = debugHook();
    container = new TestElement("div");
    const newer = makeAtlas();
    await newer.ready;
    const newerHook = debugHook();

    expect(newerHook).not.toBe(olderHook);
    older.destroy();
    expect(testWindow.__atlasDebug).toBe(newerHook);
    newer.destroy();
    expect(testWindow.__atlasDebug).toBeUndefined();
  });

  test("leaves an unrelated debug hook untouched when debug mode is not requested", async () => {
    vi.stubGlobal("location", { search: "" });
    const unrelated = { owner: "embedder" };
    testWindow.__atlasDebug = unrelated as unknown as DebugHook;
    const atlas = makeAtlas();
    await atlas.ready;

    expect(testWindow.__atlasDebug).toBe(unrelated);
    atlas.destroy();
    expect(testWindow.__atlasDebug).toBe(unrelated);
  });

  test("destroys runtime, UI, observer, root, and debug hook only once", async () => {
    const atlas = makeAtlas();
    await atlas.ready;
    const { runtime } = debugHook();
    const destroy = vi.spyOn(runtime, "destroy");
    const play = vi.spyOn(runtime, "play");
    const observer = TestResizeObserver.instances[0];
    if (!observer) throw new Error("Expected resize observer");

    atlas.destroy();
    atlas.destroy();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(container.children).toHaveLength(0);
    expect(runtime.canvas.parentElement).toBeNull();
    expect(testWindow.__atlasDebug).toBeUndefined();
    testWindow.dispatch("keydown", keyEvent(container, " ", "Space"));
    expect(play).not.toHaveBeenCalled();
  });

  test("cleans up every resource before rethrowing a readiness rejection", async () => {
    const failure = new Error("basemap unavailable");
    vi.mocked(loadBasemap).mockRejectedValue(failure);
    const destroy = vi.spyOn(AtlasRuntime.prototype, "destroy");
    const play = vi.spyOn(AtlasRuntime.prototype, "play");
    const atlas = makeAtlas();
    const observer = TestResizeObserver.instances[0];
    if (!observer) throw new Error("Expected resize observer");

    await expect(atlas.ready).rejects.toBe(failure);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(container.children).toHaveLength(0);
    expect(testWindow.__atlasDebug).toBeUndefined();
    testWindow.dispatch("keydown", keyEvent(container, " ", "Space"));
    expect(play).not.toHaveBeenCalled();
    atlas.destroy();
    atlas.destroy();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });
});

describe.each<AtlasEventName>(["timechange", "select"])("%s dispatch snapshots", (event) => {
  test("does not run a sibling unsubscribed during the same dispatch", async () => {
    const atlas = makeAtlas();
    await atlas.ready;
    const sibling = vi.fn();
    let unsubscribeSibling = (): void => {};
    const first = vi.fn(() => { unsubscribeSibling(); });
    atlas.on(event, first);
    unsubscribeSibling = atlas.on(event, sibling);

    dispatch(atlas, event);
    expect(first).toHaveBeenCalledTimes(1);
    expect(sibling).not.toHaveBeenCalled();
  });

  test("defers a listener added during dispatch until the next dispatch", async () => {
    const atlas = makeAtlas();
    await atlas.ready;
    const late = vi.fn();
    const first = vi.fn(() => { atlas.on(event, late); });
    atlas.on(event, first);

    dispatch(atlas, event);
    expect(first).toHaveBeenCalledTimes(1);
    expect(late).not.toHaveBeenCalled();
    dispatch(atlas, event);
    expect(first).toHaveBeenCalledTimes(2);
    expect(late).toHaveBeenCalledTimes(1);
  });
});
