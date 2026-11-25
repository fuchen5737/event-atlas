import { createController, type ControllerEvent } from "@event-atlas/core";
import { validateProject, type AtlasProject } from "@event-atlas/schema";
import { AtlasRuntime } from "./runtime.js";
import { createUI } from "./ui.js";
import { resolveTheme } from "./theme.js";
import type { AtlasEventName, AtlasInstance, CreateAtlasOptions } from "./types.js";

export function assertValidProject(project: AtlasProject): AtlasProject {
  const result = validateProject(project);
  if (!result.ok) throw new Error(`Invalid Event Atlas project: ${result.errors.join("; ")}`);
  return result.project;
}

export function createAtlas(container: HTMLElement, options: CreateAtlasOptions): AtlasInstance {
  const project = assertValidProject(options.project);
  // createController indexes and builds the narrative synchronously. Complete
  // those structural checks before allocating or attaching any adapter DOM.
  const controller = createController(project, { reduceMotion: options.reduceMotion });
  const root = document.createElement("div");
  root.className = "event-atlas-root";
  root.tabIndex = 0;
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", project.title);
  container.append(root);

  let ui: ReturnType<typeof createUI>;
  const selectHandlers = new Set<(payload: unknown) => void>();
  let destroyed = false;
  let debugHook: unknown;

  function dispatch(handlers: Set<(payload: unknown) => void>, payload: unknown): void {
    for (const handler of [...handlers]) {
      if (destroyed) return;
      if (handlers.has(handler)) handler(payload);
    }
  }

  const runtime = new AtlasRuntime(root, {
    project,
    controller,
    reduceMotion: options.reduceMotion,
    mode: options.mode,
    theme: resolveTheme(options.theme),
    onSelect: (event) => {
      ui.showSelection(event);
      dispatch(selectHandlers, event);
    },
  });
  ui = createUI(root, runtime, project, { controls: options.controls });
  runtime.setFrameHandler((frame) => ui.sync(frame));

  const observer = new ResizeObserver(() => runtime.resize());
  observer.observe(root);
  const ready = runtime.ready.then(() => {
    ui.sync(runtime.frame);
    runtime.start();
  }).catch((error: unknown) => {
    destroy();
    throw error;
  });

  const listeners = new Map<ControllerEvent, Set<(payload: unknown) => void>>();
  const on = (event: AtlasEventName, handler: (payload: unknown) => void) => {
    if (event === "select") {
      selectHandlers.add(handler);
      return () => selectHandlers.delete(handler);
    }
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
      controller.on(event, (payload) => {
        dispatch(set!, payload);
      });
    }
    set.add(handler);
    return () => set!.delete(handler);
  };

  if (new URLSearchParams(location.search).has("debug")) {
    const debugWindow = window as unknown as { __atlasDebug?: unknown };
    debugHook = { runtime, controller, project, renderOnce: () => runtime.renderOnce() };
    debugWindow.__atlasDebug = debugHook;
  }

  return {
    ready,
    get duration() { return runtime.duration; },
    get playing() { return runtime.playing; },
    get frame() { return runtime.frame; },
    get visibleFrame() { return runtime.visibleFrame; },
    get mode() { return runtime.mode; },
    play: () => runtime.play(),
    pause: () => runtime.pause(),
    seek: (seconds) => runtime.seek(seconds),
    seekProject: (time) => runtime.seekProject(time),
    setLayers: (ids) => runtime.setLayers(ids),
    setMode: (mode) => { runtime.setMode(mode); ui.setMode(mode); },
    on,
    destroy,
  };

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    observer.disconnect();
    ui.destroy();
    runtime.destroy();
    root.remove();
    listeners.clear();
    selectHandlers.clear();
    const debugWindow = window as unknown as { __atlasDebug?: unknown };
    if (debugHook !== undefined && debugWindow.__atlasDebug === debugHook) {
      delete debugWindow.__atlasDebug;
    }
  }
}
