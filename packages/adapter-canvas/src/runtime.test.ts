import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createController, type CameraMove, type CameraState } from "@event-atlas/core";
import { minimalProject, type AtlasProject } from "@event-atlas/schema";

import { loadBasemap } from "./assets.js";
import { AtlasRuntime, shouldScheduleFrame, type RuntimeOptions } from "./runtime.js";

vi.mock("./assets.js", () => ({ loadBasemap: vi.fn() }));
vi.mock("./renderer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("./renderer.js")>(),
  drawStatic: vi.fn(),
  drawDynamic: vi.fn(),
}));

class TestContext {
  readonly setTransform = vi.fn();
  readonly clearRect = vi.fn();
  readonly drawImage = vi.fn();
}

class TestCanvas {
  width = 300;
  height = 150;
  className = "";
  readonly style: Record<string, string> = {};
  readonly context = new TestContext();
  readonly getContext = vi.fn(() => this.context);
  readonly remove = vi.fn();
}

class TestMediaQuery {
  matches: boolean;
  readonly listeners = new Set<(event: { matches: boolean }) => void>();
  readonly addEventListener = vi.fn((_type: string, listener: (event: { matches: boolean }) => void) => {
    this.listeners.add(listener);
  });
  readonly removeEventListener = vi.fn((_type: string, listener: (event: { matches: boolean }) => void) => {
    this.listeners.delete(listener);
  });

  constructor(matches: boolean) { this.matches = matches; }

  setMatches(matches: boolean): void {
    this.matches = matches;
    for (const listener of [...this.listeners]) listener({ matches });
  }
}

let frames: Map<number, FrameRequestCallback>;
let requestFrame: ReturnType<typeof vi.fn>;
let canvases: TestCanvas[];
let motionQuery: TestMediaQuery;

beforeEach(() => {
  frames = new Map();
  canvases = [];
  motionQuery = new TestMediaQuery(false);
  let nextId = 0;
  requestFrame = vi.fn((callback: FrameRequestCallback) => {
    frames.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => frames.delete(id)));
  vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: vi.fn(() => motionQuery) });
  vi.stubGlobal("Path2D", class {
    moveTo = vi.fn();
    lineTo = vi.fn();
    closePath = vi.fn();
  });
  vi.stubGlobal("document", {
    createElement: vi.fn(() => {
      const canvas = new TestCanvas();
      canvases.push(canvas);
      return canvas;
    }),
  });
  vi.mocked(loadBasemap).mockResolvedValue({
    kind: "geojson",
    data: { type: "FeatureCollection", features: [] },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function createRuntime(
  options: Partial<Pick<RuntimeOptions, "mode" | "reduceMotion" | "onSelect">> = {},
  project: AtlasProject = minimalProject(),
  width = 800,
  height = 600,
) {
  const controller = createController(project);
  const append = vi.fn();
  const getBoundingClientRect = vi.fn(() => ({ width, height }));
  const container = { append, getBoundingClientRect } as unknown as HTMLElement;
  const runtime = new AtlasRuntime(container, { project, controller, ...options });
  return { runtime, controller, append, getBoundingClientRect };
}

function runNextFrame(now: number): void {
  const next = frames.entries().next().value as [number, FrameRequestCallback] | undefined;
  if (!next) throw new Error("Expected a scheduled animation frame");
  frames.delete(next[0]);
  next[1](now);
}

function cameraState(runtime: AtlasRuntime): { camera: CameraState; cameraMove: CameraMove | null } {
  return runtime as unknown as { camera: CameraState; cameraMove: CameraMove | null };
}

function motionProject(): AtlasProject {
  const project = minimalProject();
  project.story = {
    scenes: [
      { id: "first", from: "2020-01-01", to: "2020-01-31", camera: { bbox: [90, 20, 110, 40] }, durationSeconds: 1 },
      { id: "second", from: "2020-02-01", to: "2020-03-31", camera: { bbox: [115, 30, 130, 50] }, durationSeconds: 1 },
    ],
  };
  return project;
}

describe("frame demand", () => {
  test.each([
    { playing: false, cameraMoving: false, needsRender: false, expected: false },
    { playing: true, cameraMoving: false, needsRender: false, expected: true },
    { playing: false, cameraMoving: true, needsRender: false, expected: true },
    { playing: false, cameraMoving: false, needsRender: true, expected: true },
  ])("schedules=$expected for playing=$playing cameraMoving=$cameraMoving needsRender=$needsRender", (state) => {
    expect(shouldScheduleFrame(state.playing, state.cameraMoving, state.needsRender)).toBe(state.expected);
  });

  test("stops after a paused render and wakes for later state changes", async () => {
    const { runtime } = createRuntime({ mode: "explore" });
    await runtime.ready;
    const onFrame = vi.fn();
    runtime.setFrameHandler(onFrame);

    runtime.start();
    expect(requestFrame).toHaveBeenCalledTimes(1);
    runNextFrame(0);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(requestFrame).toHaveBeenCalledTimes(1);

    runtime.seek(1);
    expect(requestFrame).toHaveBeenCalledTimes(2);
    runNextFrame(1_000);
    expect(onFrame).toHaveBeenCalledTimes(2);
    expect(requestFrame).toHaveBeenCalledTimes(2);
    runtime.destroy();
  });
});

describe("system reduced motion", () => {
  test.each([false, true])("honors the media query with reduceMotion=%s and leaves no camera move", async (reduceMotion) => {
    motionQuery.matches = true;
    const { runtime, controller } = createRuntime({ reduceMotion }, motionProject());
    await runtime.ready;
    runtime.start();
    runNextFrame(0);
    const initialScene = controller.frame.scene.id;

    controller.play();
    controller.advance(1.1);

    expect(controller.frame.scene.id).not.toBe(initialScene);
    expect(cameraState(runtime).cameraMove).toBeNull();
    controller.pause();
    runNextFrame(16);
    expect(frames.size).toBe(0);
    runtime.destroy();
  });

  test("snaps an active transition when the media query changes and removes its listener", async () => {
    const { runtime, controller } = createRuntime({ reduceMotion: false }, motionProject());
    await runtime.ready;
    runtime.start();
    runNextFrame(0);
    controller.play();
    controller.advance(1.1);
    const moving = cameraState(runtime).cameraMove;
    expect(moving).not.toBeNull();
    if (!moving) throw new Error("Expected an active camera move");

    motionQuery.setMatches(true);

    expect(cameraState(runtime).cameraMove).toBeNull();
    expect(cameraState(runtime).camera).toEqual(moving.to);
    runtime.destroy();
    expect(motionQuery.listeners.size).toBe(0);
  });
});

describe("runtime lifecycle and input", () => {
  test("does not initialize after destruction while the basemap is loading", async () => {
    let resolveBasemap!: (value: Awaited<ReturnType<typeof loadBasemap>>) => void;
    vi.mocked(loadBasemap).mockReturnValue(new Promise((resolve) => { resolveBasemap = resolve; }));
    const { runtime, controller, getBoundingClientRect } = createRuntime();
    const onControllerChange = vi.spyOn(controller, "on");
    const canvas = canvases[0];
    if (!canvas) throw new Error("Expected the runtime canvas");

    runtime.destroy();
    resolveBasemap({
      kind: "geojson",
      data: {
        type: "FeatureCollection",
        features: [{ type: "Feature", geometry: { type: "Point", coordinates: [Number.NaN, 0] } }],
      },
    });

    await expect(runtime.ready).resolves.toBeUndefined();
    expect(canvas.width).toBe(300);
    expect(getBoundingClientRect).not.toHaveBeenCalled();
    expect(onControllerChange).not.toHaveBeenCalled();
  });

  test("uses the filtered visible frame for selection and never selects a hidden event", async () => {
    const project = minimalProject();
    project.map.bbox = [0, 0, 100, 100];
    project.places.push({ id: "center", name: "Center", coords: [50, 50] });
    project.events.push(
      { id: "shown", time: "2020-06-01", placeId: "center", type: "battle", title: "Shown" },
      { id: "hidden", time: "2020-06-01", placeId: "center", type: "treaty", title: "Hidden" },
    );
    project.layers.push({ id: "points", kind: "points", from: "events", filter: { types: ["battle"] } });
    const onSelect = vi.fn();
    const { runtime, controller } = createRuntime({ mode: "explore", onSelect }, project);
    await runtime.ready;
    controller.setLayers(["points"]);
    runtime.seekProject("2020-06-01");

    expect(runtime.frame.map.events.map((event) => event.id).sort()).toEqual(["hidden", "shown"]);
    expect(runtime.visibleFrame.map.events.map((event) => event.id)).toEqual(["shown"]);
    runtime.handlePointerDown(1, 400, 300);
    runtime.handlePointerUp(1, 400, 300);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "shown" }));
    runtime.destroy();
  });

  test("does not select an event after a drag returns to its starting point", async () => {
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
    const onSelect = vi.fn();
    const { runtime } = createRuntime({ mode: "explore", onSelect }, project);
    await runtime.ready;
    runtime.seekProject("2020-06-01");

    runtime.handlePointerDown(1, 400, 300);
    runtime.handlePointerMove(1, 500, 300);
    runtime.handlePointerMove(1, 400, 300);
    runtime.handlePointerUp(1, 400, 300);

    expect(onSelect).not.toHaveBeenCalled();
    runtime.destroy();
  });
});
