import { expect, test } from "vitest";
import { minimalProject } from "@event-atlas/schema";
import { createController } from "@event-atlas/core";
import type { RenderModel } from "./model.js";
import { drawDynamic, drawFrame, drawStatic } from "./renderer.js";
import { DEFAULT_THEME } from "./theme.js";
import { viewFromCamera } from "./view.js";

function recordingContext() {
  const texts: string[] = [];
  const fills: string[] = [];
  const counts = { arcs: 0 };
  let fillStyle = "";
  const gradient = { addColorStop() {} };
  const target = {
    fillText(text: string) { texts.push(text); },
    measureText(text: string) { return { width: text.length * 10 }; },
    createLinearGradient() { return gradient; },
    fill() { fills.push(fillStyle); },
    arc() { counts.arcs += 1; },
  };
  return {
    ctx: new Proxy(target, {
      get: (obj, key) => key === "fillStyle" ? fillStyle : obj[key as keyof typeof obj] ?? (() => {}),
      set: (obj, key, value) => {
        if (key === "fillStyle") fillStyle = String(value);
        else Reflect.set(obj, key, value);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D,
    texts,
    fills,
    counts,
  };
}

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
  const { ctx, texts, fills, counts } = recordingContext();
  expect(controller.frame.map.events.map((event) => event.id)).toEqual(["a", "b", "c"]);
  drawDynamic(ctx, controller.frame, model, view, DEFAULT_THEME);
  expect(counts.arcs).toBe(2);
  expect(fills).toContain("#123456");
  expect(fills).not.toContain("#abcdef");
  expect(texts).not.toContain("C");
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
