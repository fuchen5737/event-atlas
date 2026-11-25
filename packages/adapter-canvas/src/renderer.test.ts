import { afterEach, expect, test, vi } from "vitest";
import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";
import type { RenderModel } from "./model.js";
import { drawDynamic, drawFrame, drawStatic, filterFrame } from "./renderer.js";
import { shapeForCategory } from "./components/PointLayer.js";
import { DEFAULT_THEME } from "./theme.js";
import { viewFromCamera } from "./view.js";

type Matrix = [number, number, number, number, number, number];

interface RecordedOperation {
  type: string;
  args: unknown[];
  transform: Matrix;
  fillStyle: string | CanvasPattern;
  strokeStyle: string;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
}

function recordingContext() {
  const texts: string[] = [];
  const fills: Array<string | CanvasPattern> = [];
  const operations: RecordedOperation[] = [];
  const counts = { arcs: 0 };
  const stack: Matrix[] = [];
  let transform: Matrix = [1, 0, 0, 1, 0, 0];
  let fillStyle: string | CanvasPattern = "";
  let strokeStyle = "";
  let globalAlpha = 1;
  let font = "";
  let textAlign: CanvasTextAlign = "start";
  const record = (type: string, args: unknown[] = []): void => {
    operations.push({ type, args, transform: [...transform], fillStyle, strokeStyle, globalAlpha, font, textAlign });
  };
  const gradient = { addColorStop() {} };
  const pattern = { pattern: true };
  const target = {
    save() { stack.push([...transform]); record("save"); },
    restore() { transform = stack.pop() ?? [1, 0, 0, 1, 0, 0]; record("restore"); },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      const [ca, cb, cc, cd, ce, cf] = transform;
      transform = [ca * a + cc * b, cb * a + cd * b, ca * c + cc * d, cb * c + cd * d, ca * e + cc * f + ce, cb * e + cd * f + cf];
      record("transform", [a, b, c, d, e, f]);
    },
    setLineDash(segments: number[]) { record("setLineDash", [[...segments]]); },
    drawImage(image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number) { record("drawImage", [image, dx, dy, dw, dh]); },
    fillText(text: string) { texts.push(text); record("fillText", [text]); },
    strokeText(text: string) { record("strokeText", [text]); },
    fillRect(...args: number[]) { record("fillRect", args); },
    measureText(text: string) { return { width: text.length * 10 }; },
    createLinearGradient() { return gradient; },
    createPattern() { record("createPattern"); return pattern; },
    beginPath() { record("beginPath"); },
    moveTo(x: number, y: number) { record("moveTo", [x, y]); },
    lineTo(x: number, y: number) { record("lineTo", [x, y]); },
    arc(x: number, y: number, radius: number, start: number, end: number, counterclockwise?: boolean) { counts.arcs += 1; record("arc", [x, y, radius, start, end, counterclockwise]); },
    closePath() { record("closePath"); },
    fill(path?: Path2D, rule?: CanvasFillRule) { fills.push(fillStyle); record("fill", path ? [path, rule] : []); },
    stroke(path?: Path2D) { record("stroke", path ? [path] : []); },
  };
  return {
    ctx: new Proxy(target, {
      get: (obj, key) => {
        if (key === "fillStyle") return fillStyle;
        if (key === "strokeStyle") return strokeStyle;
        if (key === "globalAlpha") return globalAlpha;
        if (key === "font") return font;
        if (key === "textAlign") return textAlign;
        return obj[key as keyof typeof target] ?? (() => {});
      },
      set: (obj, key, value) => {
        if (key === "fillStyle") fillStyle = value as string | CanvasPattern;
        else if (key === "strokeStyle") strokeStyle = String(value);
        else if (key === "globalAlpha") globalAlpha = Number(value);
        else if (key === "font") font = String(value);
        else if (key === "textAlign") textAlign = value as CanvasTextAlign;
        else Reflect.set(obj, key, value);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D,
    texts,
    fills,
    counts,
    operations,
  };
}

afterEach(() => vi.unstubAllGlobals());

test("renderer draws the scene caption exactly once", () => {
  const project = minimalProject();
  project.story = { scenes: [{ id: "one", from: "2020-02-01", to: "2020-03-01", title: "Chapter", caption: "唯一字幕" }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const view = viewFromCamera({ centerX: 105, centerY: 35, zoom: 0.1 }, 1000, 600);
  const { ctx, texts } = recordingContext();
  drawFrame(ctx, controller.frame, model, view, DEFAULT_THEME);
  expect(texts.filter((text) => text === "唯一字幕")).toHaveLength(1);
  expect(() => drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME)).not.toThrow();
  expect(() => drawDynamic(ctx, controller.frame, model, view, DEFAULT_THEME)).not.toThrow();
});

test("filterFrame exports the visible layer intersection without mutating the controller frame", () => {
  const project = minimalProject();
  project.places = [{ id: "place", name: "Place", coords: [105, 35] }];
  project.events = [
    { id: "shown", time: "2020-02-01", placeId: "place", type: "battle", title: "Shown" },
    { id: "hidden", time: "2020-02-01", placeId: "place", type: "treaty", title: "Hidden" },
  ];
  project.layers = [{ id: "points", kind: "points", from: "events", filter: { types: ["battle"] } }];
  const controller = createController(project);
  controller.setLayers(["points"]);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };

  const visible = filterFrame(controller.frame, model);

  expect(visible.map.events.map((event) => event.id)).toEqual(["shown"]);
  expect(controller.frame.map.events.map((event) => event.id).sort()).toEqual(["hidden", "shown"]);
  expect(visible).not.toBe(controller.frame);
  expect(visible.map).not.toBe(controller.frame.map);
});

test("renderer unions same-kind layer filters and uses the first visible style", () => {
  const project = minimalProject();
  project.places = [{ id: "place", name: "Place", coords: [105, 35] }];
  project.events = [
    { id: "a", time: "2020-02-01", placeId: "place", type: "battle", title: "A" },
    { id: "b", time: "2020-02-02", placeId: "place", type: "treaty", title: "B" },
    { id: "c", time: "2020-02-03", placeId: "place", type: "other", title: "C" },
  ];
  project.layers = [
    { id: "first", kind: "points", from: "events", filter: { types: ["battle"] }, style: { color: "#123456" } },
    { id: "second", kind: "points", from: "events", filter: { types: ["treaty"] }, style: { color: "#abcdef" } },
  ];
  project.story = { scenes: [{ id: "one", from: "2020-02-01", to: "2020-03-01" }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(project.events.map((event) => [event.id, { id: event.id, event, point: [0, 0] }])),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const view = viewFromCamera({ centerX: 0, centerY: 0, zoom: 1 }, 1000, 600);
  const { ctx, texts, fills, operations } = recordingContext();
  expect(controller.frame.map.events.map((event) => event.id)).toEqual(["a", "b", "c"]);
  drawDynamic(ctx, controller.frame, model, view, DEFAULT_THEME);
  expect(operations.filter((operation) => operation.type === "beginPath")).toHaveLength(2);
  expect(operations.filter((operation) => operation.type === "closePath")).toHaveLength(0);
  expect(operations.filter((operation) => operation.type === "lineTo").length).toBeGreaterThan(0);
  expect(fills).toContain("#123456");
  expect(fills).not.toContain("#abcdef");
  expect(texts).not.toContain("C");
});

test("renderer draws an upright projected raster in screen space before vector map paths", () => {
  const project = minimalProject();
  const controller = createController(project);
  const image = {} as HTMLImageElement;
  const path = {} as Path2D;
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [path],
    raster: image,
    rasterBBox: [100, 200, 300, 500],
  };
  const view = { s: 2, tx: 40, ty: 500, width: 1000, height: 600 };
  const { ctx, operations } = recordingContext();
  drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME);

  const rasterIndex = operations.findIndex((operation) => operation.type === "drawImage");
  const mapIndex = operations.findIndex((operation) => operation.type === "transform");
  expect(rasterIndex).toBeGreaterThanOrEqual(0);
  expect(operations[rasterIndex]).toMatchObject({
    transform: [1, 0, 0, 1, 0, 0],
    args: [image, 240, -500, 400, 600],
  });
  expect(rasterIndex).toBeLessThan(mapIndex);

  const landIndex = operations.findIndex((operation) => operation.type === "fill" && operation.args[0] === path);
  const coastIndex = operations.findIndex((operation) => operation.type === "stroke" && operation.args[0] === path);
  expect(landIndex).toBeGreaterThan(mapIndex);
  expect(coastIndex).toBeGreaterThan(mapIndex);
  expect(operations[landIndex]?.transform).toEqual([2, 0, 0, -2, 40, 500]);
  expect(operations[coastIndex]?.transform).toEqual([2, 0, 0, -2, 40, 500]);
});

test("renderer scales route dashes once for the map transform", () => {
  const project = minimalProject();
  project.routes.push({
    id: "flow",
    mode: "flow",
    points: [
      { time: "2020-02-01", coords: [0, 0] },
      { time: "2020-03-01", coords: [10, 10] },
    ],
  });
  project.layers = [{ id: "routes", kind: "routes", from: "routes" }];
  project.story = { scenes: [{ id: "one", from: "2020-01-01", to: "2020-12-31", layers: ["routes"] }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const route = project.routes[0]!;
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map([[route.id, {
      id: route.id,
      route,
      points: [{ time: 0, xy: [0, 0] }, { time: 1000, xy: [10, 10] }],
      path: {} as Path2D,
    }]]),
    regions: new Map(),
    basemapPaths: [],
  };
  const view = { s: 2, tx: 100, ty: 300, width: 1000, height: 600 };
  const { ctx, operations } = recordingContext();
  drawDynamic(ctx, controller.frame, model, view, DEFAULT_THEME);

  const dash = operations.find((operation) => operation.type === "setLineDash" && (operation.args[0] as number[]).length > 0);
  expect(dash?.args[0]).toEqual([2.5, 2]);
  expect(dash?.transform).toEqual([2, 0, 0, -2, 100, 300]);
  expect(operations.filter((operation) => operation.type === "moveTo")).toEqual([
    expect.objectContaining({ args: [0, 0], transform: [2, 0, 0, -2, 100, 300] }),
  ]);
  expect(operations.some((operation) => operation.type === "lineTo")).toBe(true);
  expect(operations.some((operation) => operation.type === "stroke")).toBe(true);
});

test("renderer fills each region with its own current series value", () => {
  const project = minimalProject();
  project.places = [{ id: "place", name: "Place", coords: [0, 0] }];
  project.regions = [
    {
      id: "alpha",
      placeId: "place",
      scale: { type: "categorical", stops: [{ value: "shared", color: "#112233" }] },
      states: [{ time: "2020-01-01", value: "shared" }],
    },
    {
      id: "beta",
      placeId: "place",
      scale: {
        type: "categorical",
        stops: [{ value: "old", color: "#aabbcc" }, { value: "shared", color: "#778899" }],
      },
      states: [
        { time: "2020-01-01", value: "old" },
        { time: "2020-02-01", value: "shared" },
      ],
    },
  ];
  project.layers = [{ id: "regions", kind: "regions", from: "regions" }];
  project.story = { scenes: [{ id: "one", from: "2020-01-01", to: "2020-12-31", layers: ["regions"] }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const alphaPath = {} as Path2D;
  const betaPath = {} as Path2D;
  const [alpha, beta] = project.regions;
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map([
      [alpha!.id, { id: alpha!.id, series: alpha!, stateTimes: [0], path: alphaPath }],
      [beta!.id, { id: beta!.id, series: beta!, stateTimes: [0, 1000], path: betaPath }],
    ]),
    basemapPaths: [],
  };
  const view = { s: 2, tx: 100, ty: 300, width: 1000, height: 600 };
  const { ctx, operations } = recordingContext();
  drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME);

  const alphaFill = operations.find((operation) => operation.type === "fill" && operation.args[0] === alphaPath);
  const betaFill = operations.find((operation) => operation.type === "fill" && operation.args[0] === betaPath);
  expect(alphaFill?.fillStyle).toBe("#112233");
  expect(betaFill?.fillStyle).toBe("#778899");
  expect(operations.filter((operation) => operation.type === "stroke" && (operation.args[0] === alphaPath || operation.args[0] === betaPath))).toHaveLength(2);
});

test("narrative overlay includes an optional subtitle and the ISO project date", () => {
  const project = minimalProject();
  project.story = { scenes: [{ id: "one", from: "2020-02-01", to: "2020-03-01", title: "Chapter", subtitle: "Subheading", caption: "Caption" }] };
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const { ctx, texts } = recordingContext();
  drawDynamic(ctx, controller.frame, model, viewFromCamera({ centerX: 0, centerY: 0, zoom: 1 }, 1000, 600), DEFAULT_THEME);
  expect(texts).toEqual(expect.arrayContaining(["Chapter", "Subheading", "Caption", "2020-02-15"]));
});

test("place labels use viewport and collision rules and yield to nearer labels", () => {
  const project = minimalProject();
  const controller = createController(project);
  const model: RenderModel = {
    project,
    places: new Map([
      ["place", { id: "place", name: "Place label", point: [0, 0] }],
      ["overlap", { id: "overlap", name: "Overlapping place", point: [0, 0] }],
      ["third", { id: "third", name: "Third overlapping place", point: [0, 0] }],
      ["offscreen", { id: "offscreen", name: "Offscreen place", point: [2000, 0] }],
    ]),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const { ctx, texts } = recordingContext();
  drawDynamic(ctx, controller.frame, model, viewFromCamera({ centerX: 0, centerY: 0, zoom: 1 }, 1000, 600), DEFAULT_THEME);

  expect(texts).toContain("Place label");
  expect(texts).not.toContain("Third overlapping place");
  expect(texts).not.toContain("Offscreen place");
});

test("basemap attribution is drawn in screen space", () => {
  const project = minimalProject();
  project.map.basemap.attribution = "Local basemap";
  const controller = createController(project);
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const { ctx, operations } = recordingContext();
  drawStatic(ctx, controller.frame, model, { s: 2, tx: 100, ty: 300, width: 1000, height: 600 }, DEFAULT_THEME);

  const attribution = operations.find((operation) => operation.type === "fillText" && operation.args[0] === "Local basemap");
  expect(attribution).toBeDefined();
  expect(attribution?.transform).toEqual([1, 0, 0, 1, 0, 0]);
  expect(attribution?.textAlign).toBe("right");
});

test("region legend shows current labels and values at full opacity in screen space", () => {
  const project = minimalProject();
  project.regions.push({
    id: "risk",
    scale: { type: "categorical", stops: [{ value: "high", color: "#b23a48" }] },
    states: [{ time: "2020-01-01", value: "high", label: "Current risk" }],
  });
  project.layers.push({ id: "regions", kind: "regions", from: "regions" });
  const controller = createController(project);
  const path = {} as Path2D;
  const series = project.regions[0]!;
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map([[series.id, { id: series.id, series, stateTimes: [0], path }]]),
    basemapPaths: [],
  };
  const { ctx, operations } = recordingContext();
  drawDynamic(ctx, controller.frame, model, { s: 2, tx: 100, ty: 300, width: 1000, height: 600 }, DEFAULT_THEME);

  const legend = operations.find((operation) => operation.type === "fillText" && operation.args[0] === "Current risk: high");
  expect(legend).toBeDefined();
  expect(legend?.transform).toEqual([1, 0, 0, 1, 0, 0]);
  expect(legend?.globalAlpha).toBe(1);
  expect(operations.some((operation) => operation.type === "fillRect" && operation.transform[0] === 1)).toBe(true);
});

test("region hatching reuses a cached CanvasPattern without replacing the value fill", () => {
  const project = minimalProject();
  project.regions.push({
    id: "risk",
    scale: { type: "categorical", stops: [{ value: "high", color: "#b23a48" }] },
    states: [{ time: "2020-01-01", value: "high" }],
  });
  project.layers.push({ id: "regions", kind: "regions", from: "regions" });
  const controller = createController(project);
  const path = {} as Path2D;
  const series = project.regions[0]!;
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(),
    routes: new Map(),
    regions: new Map([[series.id, { id: series.id, series, stateTimes: [0], path }]]),
    basemapPaths: [],
  };
  const tileContext = {
    strokeStyle: "",
    lineWidth: 0,
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  };
  const tile = { width: 0, height: 0, getContext: vi.fn(() => tileContext) };
  vi.stubGlobal("document", { createElement: vi.fn(() => tile) });
  const { ctx, operations } = recordingContext();
  const view = { s: 2, tx: 100, ty: 300, width: 1000, height: 600 };

  drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME);
  drawStatic(ctx, controller.frame, model, view, DEFAULT_THEME);

  expect(operations.filter((operation) => operation.type === "createPattern")).toHaveLength(1);
  const fills = operations.filter((operation) => operation.type === "fill" && operation.args[0] === path);
  expect(fills).toHaveLength(4);
  expect(fills[0]?.fillStyle).toBe("#b23a48");
  expect(fills[1]?.fillStyle).toEqual({ pattern: true });
  expect(fills[0]?.globalAlpha).toBe(DEFAULT_THEME.regionOpacity);
  expect(fills[1]?.globalAlpha).toBeLessThan(DEFAULT_THEME.regionOpacity);
});

test("event categories use four deterministic shapes batched by shape", () => {
  const project = minimalProject();
  project.events = ["battle", "treaty", "aid", "move"].map((type, index) => ({
    id: type,
    time: "2020-02-01",
    type,
    title: type,
    geometry: { type: "Point", coordinates: [index * 10, 0] },
  }));
  project.layers.push({ id: "points", kind: "points", from: "events" });
  const controller = createController(project);
  controller.seekProject("2020-02-15");
  const model: RenderModel = {
    project,
    places: new Map(),
    events: new Map(project.events.map((event, index) => [event.id, { id: event.id, event, point: [index * 10, 0] }])),
    routes: new Map(),
    regions: new Map(),
    basemapPaths: [],
  };
  const shapes = project.events.map((event) => shapeForCategory(event.type));
  expect(new Set(shapes)).toEqual(new Set(["circle", "square", "diamond", "triangle"]));
  expect(project.events.map((event) => shapeForCategory(event.type))).toEqual(shapes);
  const { ctx, operations, counts } = recordingContext();

  drawDynamic(ctx, controller.frame, model, viewFromCamera({ centerX: 15, centerY: 0, zoom: 1 }, 1000, 600), DEFAULT_THEME);

  expect(operations.filter((operation) => operation.type === "beginPath")).toHaveLength(4);
  expect(counts.arcs).toBe(1);
  expect(operations.filter((operation) => operation.type === "closePath")).toHaveLength(0);
  expect(operations.filter((operation) => operation.type === "lineTo").length).toBeGreaterThan(0);
});
