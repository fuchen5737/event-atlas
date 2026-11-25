import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createController, type AtlasController, type ControllerFrame } from "@event-atlas/core";
import { minimalProject, type AtlasEvent, type AtlasProject } from "@event-atlas/schema";

import { loadMedia } from "./assets.js";
import type { AtlasRuntime } from "./runtime.js";
import { createUI, formatTime, sameEventIds, type UIHandle } from "./ui.js";
import { installTestDom, keyEvent, TestElement, type TestEventTarget } from "../test/test-dom.js";

vi.mock("./assets.js", () => ({ loadMedia: vi.fn() }));

class TestRuntime {
  readonly canvas = new TestElement("canvas");
  readonly controller: AtlasController;
  readonly handleWheel = vi.fn();
  readonly handlePointerDown = vi.fn();
  readonly handlePointerMove = vi.fn();
  readonly handlePointerUp = vi.fn();
  mode: "story" | "explore" = "story";
  private frameHandler: ((frame: ControllerFrame) => void) | null = null;

  constructor(project: AtlasProject) {
    this.controller = createController(project);
  }

  get duration(): number { return this.controller.duration; }
  get frame(): ControllerFrame { return this.controller.frame; }
  get playing(): boolean { return this.controller.playing; }
  play(): void { this.controller.play(); }
  pause(): void { this.controller.pause(); }
  seek(seconds: number): void { this.controller.seek(seconds); }
  seekProject(time: string | number): void { this.controller.seekProject(time); }
  setMode(mode: "story" | "explore"): void { this.mode = mode; }
  setFrameHandler(handler: (frame: ControllerFrame) => void): void { this.frameHandler = handler; }
}

let testWindow: TestEventTarget;
let container: TestElement;
let project: AtlasProject;
let runtime: TestRuntime;
let ui: UIHandle;

beforeEach(() => {
  testWindow = installTestDom();
  project = minimalProject();
  runtime = new TestRuntime(project);
  container = new TestElement("div");
  ui = createUI(
    container as unknown as HTMLElement,
    runtime as unknown as AtlasRuntime,
    project,
  );
});

afterEach(() => {
  ui.destroy();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mediaEvent(): AtlasEvent {
  return {
    id: "event",
    time: "2020-06-01",
    type: "moment",
    title: "Event title",
    summary: "Event summary",
    media: [{ type: "image", src: "event.jpg" }],
    sourceIds: ["source"],
  };
}

describe("UI helpers", () => {
  test("compares visible event ID sequences without rebuilding for equal IDs", () => {
    expect(sameEventIds(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameEventIds([], [])).toBe(true);
    expect(sameEventIds(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameEventIds(["a"], ["a", "b"])).toBe(false);
    expect(sameEventIds(["a"], ["b"])).toBe(false);
  });

  test.each([
    [0, "0"],
    [0.99, "0"],
    [5, "5"],
    [59.9, "59"],
    [142, "142"],
  ])("formats %s elapsed seconds as whole seconds", (seconds, expected) => {
    expect(formatTime(seconds)).toBe(expected);
  });
});

describe("Canvas UI regressions", () => {
  test("sets the range maximum before restoring a value beyond one second", () => {
    expect(runtime.duration).toBeGreaterThan(1);
    ui.destroy();
    runtime.seek(75);
    ui = createUI(
      container as unknown as HTMLElement,
      runtime as unknown as AtlasRuntime,
      project,
    );
    const range = container.querySelector('input[type="range"]');
    if (!range) throw new Error("Expected playback range");

    expect(range.max).toBe(String(runtime.duration));
    expect(range.value).toBe(String(runtime.frame.presentationTime));
    expect(Number(range.value)).toBeGreaterThan(1);
  });

  test("lists only events admitted by the visible layer filters", () => {
    ui.destroy();
    project.layers = [{ id: "points", kind: "points", from: "events", filter: { types: ["battle"] } }];
    project.events = [
      { id: "shown", time: "2020-06-01", type: "battle", title: "Shown event" },
      { id: "hidden", time: "2020-06-01", type: "treaty", title: "Hidden event" },
    ];
    runtime = new TestRuntime(project);
    runtime.controller.setLayers(["points"]);
    runtime.controller.seekProject("2020-06-01");
    ui = createUI(
      container as unknown as HTMLElement,
      runtime as unknown as AtlasRuntime,
      project,
    );
    const list = container.querySelector('[data-role="events"]');

    expect(list?.textContent).toContain("Shown event");
    expect(list?.textContent).not.toContain("Hidden event");
    expect(list?.querySelectorAll("button")).toHaveLength(1);
  });

  test("reveals the fallback card and focuses its heading when media rejects", async () => {
    project.sources.push({ id: "source", title: "Source title", url: "/source" });
    vi.mocked(loadMedia).mockRejectedValue(new Error("media unavailable"));
    const card = container.querySelector("aside");
    if (!card) throw new Error("Expected media card");

    ui.showSelection(mediaEvent());

    await vi.waitFor(() => expect(card.hidden).toBe(false));
    expect(card.textContent).toContain("Event title");
    expect(card.textContent).toContain("Event summary");
    expect(card.textContent).toContain("Source title");
    expect(card.querySelector('[role="alert"]')?.textContent).toContain("媒体加载失败");
    expect(document.activeElement).toBe(card.querySelector("h3"));
  });

  test.each([
    "summary",
    "a",
    "button",
    "input",
    "select",
    "textarea",
    "contenteditable",
  ])("does not intercept Space on %s targets", (tag) => {
    const target = tag === "summary"
      ? container.querySelector("summary")
      : tag === "button"
        ? container.querySelector("button")
        : tag === "input"
          ? container.querySelector("input")
          : document.createElement(tag) as unknown as TestElement;
    if (!target) throw new Error(`Expected ${tag} target`);
    if (tag === "contenteditable") target.setAttribute("contenteditable", "true");
    if (tag === "a" || tag === "select" || tag === "textarea" || tag === "contenteditable") {
      container.append(target);
    }
    const event = keyEvent(target, " ", "Space");

    testWindow.dispatch("keydown", event);

    expect(runtime.playing).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  test("still handles Space when the canvas is the keyboard target", () => {
    const event = keyEvent(runtime.canvas, " ", "Space");

    testWindow.dispatch("keydown", event);

    expect(runtime.playing).toBe(true);
    expect(event.defaultPrevented).toBe(true);
  });
});

function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing CSS rule: ${selector}`);
  const bodyStart = start + selector.length + 2;
  return css.slice(bodyStart, css.indexOf("}", bodyStart));
}

describe("safe-area stylesheet", () => {
  test("keeps controls and panels inside safe areas on desktop and mobile", () => {
    const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
    const mobileStart = css.indexOf("@media (max-width: 680px)");
    const reducedMotionStart = css.indexOf("@media (prefers-reduced-motion: reduce)");
    const desktop = css.slice(0, mobileStart);
    const mobile = css.slice(mobileStart, reducedMotionStart);

    expect(ruleBody(desktop, ".event-atlas-controls")).toContain(
      "bottom: calc(18px + env(safe-area-inset-bottom));",
    );
    expect(ruleBody(desktop, ".event-atlas-controls")).toContain(
      "max-width: calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right) - 32px);",
    );
    expect(ruleBody(desktop, ".event-atlas-data")).toContain(
      "left: calc(16px + env(safe-area-inset-left));",
    );
    expect(ruleBody(desktop, ".event-atlas-data")).toContain(
      "bottom: calc(72px + env(safe-area-inset-bottom));",
    );
    expect(ruleBody(desktop, ".event-atlas-data")).toContain(
      "max-width: min(360px, calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right) - 32px));",
    );
    expect(ruleBody(desktop, ".event-atlas-data[open]")).toContain(
      "max-height: min(45vh, calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 72px));",
    );
    expect(ruleBody(desktop, ".event-atlas-media-card")).toContain(
      "top: calc(16px + env(safe-area-inset-top));",
    );
    expect(ruleBody(desktop, ".event-atlas-media-card")).toContain(
      "right: calc(16px + env(safe-area-inset-right));",
    );
    expect(ruleBody(desktop, ".event-atlas-media-card")).toContain(
      "width: min(360px, calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right) - 32px));",
    );
    expect(ruleBody(desktop, ".event-atlas-media-card")).toContain(
      "max-height: calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 100px);",
    );
    expect(ruleBody(mobile, ".event-atlas-controls")).toContain(
      "bottom: calc(10px + env(safe-area-inset-bottom));",
    );
    expect(ruleBody(mobile, ".event-atlas-data")).toContain(
      "left: calc(10px + env(safe-area-inset-left));",
    );
    expect(ruleBody(mobile, ".event-atlas-data")).toContain(
      "bottom: calc(62px + env(safe-area-inset-bottom));",
    );
    expect(ruleBody(mobile, ".event-atlas-media-card")).toContain(
      "top: calc(10px + env(safe-area-inset-top));",
    );
    expect(ruleBody(mobile, ".event-atlas-media-card")).toContain(
      "right: calc(10px + env(safe-area-inset-right));",
    );
  });
});
