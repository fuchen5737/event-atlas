import type { ControllerFrame } from "@event-atlas/core";
import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";

import { showMediaCard } from "./media.js";
import { filterFrame } from "./renderer.js";
import type { AtlasRuntime } from "./runtime.js";

export interface UIHandle {
  sync(frame: ControllerFrame): void;
  showSelection(event: AtlasEvent): void;
  setMode(mode: "story" | "explore"): void;
  destroy(): void;
}

export function sameEventIds(previous: readonly string[], next: readonly string[]): boolean {
  return previous.length === next.length && previous.every((id, index) => id === next[index]);
}

export function formatTime(seconds: number): string {
  return String(Math.floor(seconds));
}

export function createUI(
  container: HTMLElement,
  runtime: AtlasRuntime,
  project: AtlasProject,
  options: { controls?: boolean } = {},
): UIHandle {
  const canvas = runtime.canvas;
  const cleanups: Array<() => void> = [];
  let destroyed = false;
  let ownsFrameHandler = false;

  function listen<T extends Event>(
    target: Window | HTMLElement,
    type: string,
    listener: (event: T) => void,
    listenOptions?: AddEventListenerOptions,
  ): void {
    const handler = listener as EventListener;
    target.addEventListener(type, handler, listenOptions);
    cleanups.push(() => target.removeEventListener(type, handler, listenOptions));
  }

  function pointerPosition(event: PointerEvent): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  listen<PointerEvent>(canvas, "pointerdown", (event) => {
    runtime.handlePointerDown(event.pointerId, ...pointerPosition(event));
    canvas.setPointerCapture(event.pointerId);
  });
  listen<PointerEvent>(canvas, "pointermove", (event) => {
    runtime.handlePointerMove(event.pointerId, ...pointerPosition(event));
  });
  listen<PointerEvent>(canvas, "pointerup", (event) => {
    runtime.handlePointerUp(event.pointerId, ...pointerPosition(event));
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  listen<WheelEvent>(canvas, "wheel", (event) => {
    if (runtime.mode !== "explore") return;
    event.preventDefault();
    runtime.handleWheel(event.deltaY);
  }, { passive: false });

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    if (ownsFrameHandler) runtime.setFrameHandler(() => {});
  }

  if (options.controls === false) {
    return {
      sync() {},
      showSelection() {},
      setMode() {},
      destroy,
    };
  }

  const controls = document.createElement("div");
  controls.className = "event-atlas-controls";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "地图播放控制");

  const playControl = document.createElement("button");
  playControl.type = "button";
  playControl.dataset.action = "play";
  playControl.textContent = "播放";
  controls.append(playControl);

  const restartControl = document.createElement("button");
  restartControl.type = "button";
  restartControl.dataset.action = "restart";
  restartControl.textContent = "重播";
  controls.append(restartControl);

  const modeControl = document.createElement("button");
  modeControl.type = "button";
  modeControl.dataset.action = "mode";
  modeControl.textContent = "探索";
  controls.append(modeControl);

  const rangeControl = document.createElement("input");
  rangeControl.type = "range";
  rangeControl.min = "0";
  rangeControl.max = "1";
  rangeControl.step = "0.01";
  rangeControl.value = "0";
  rangeControl.setAttribute("aria-label", "播放进度");
  controls.append(rangeControl);

  const time = document.createElement("output");
  time.dataset.role = "time";
  time.textContent = "0 / 0 秒";
  controls.append(time);

  const live = document.createElement("div");
  live.className = "event-atlas-live";
  live.setAttribute("aria-live", "polite");

  const data = document.createElement("details");
  data.className = "event-atlas-data";
  const summary = document.createElement("summary");
  summary.textContent = "事件列表";
  const events = document.createElement("ol");
  events.dataset.role = "events";
  data.append(summary, events);

  const card = document.createElement("aside");
  card.className = "event-atlas-media-card";
  card.hidden = true;
  card.setAttribute("aria-label", "事件详情");

  container.append(controls, live, data, card);

  const root = controls;
  const play = root.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const onPlay = (): void => runtime.playing ? runtime.pause() : runtime.play();
  play.addEventListener("click", onPlay);
  const restart = root.querySelector<HTMLButtonElement>('[data-action="restart"]')!;
  const onRestart = (): void => { runtime.seek(0); runtime.play(); };
  restart.addEventListener("click", onRestart);
  const mode = root.querySelector<HTMLButtonElement>('[data-action="mode"]')!;
  const onMode = (): void => { runtime.setMode(runtime.mode === "story" ? "explore" : "story"); };
  mode.addEventListener("click", onMode);
  const range = root.querySelector<HTMLInputElement>('input[type="range"]')!;
  const onRangeInput = (): void => { runtime.pause(); runtime.seek(Number(range.value)); };
  range.addEventListener("input", onRangeInput);
  cleanups.push(
    () => play.removeEventListener("click", onPlay),
    () => restart.removeEventListener("click", onRestart),
    () => mode.removeEventListener("click", onMode),
    () => range.removeEventListener("input", onRangeInput),
  );

  let previousEventIds: string[] | null = null;
  let previousSceneId: string | null = null;
  const selection = { current: 0 };
  const eventCleanups: Array<() => void> = [];

  function rebuildEvents(visible: AtlasEvent[]): void {
    for (const cleanup of eventCleanups.splice(0)) cleanup();
    events.replaceChildren();
    for (const event of visible) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = event.title;
      const select = (): void => {
        runtime.seekProject(event.time);
        showSelection(event);
      };
      button.addEventListener("click", select);
      eventCleanups.push(() => button.removeEventListener("click", select));
      item.append(button);
      events.append(item);
    }
  }

  function sync(frame: ControllerFrame): void {
    if (destroyed) return;
    play.textContent = runtime.playing ? "暂停" : "播放";
    range.max = String(runtime.duration);
    range.value = String(frame.presentationTime);
    time.textContent = `${formatTime(frame.presentationTime)} / ${formatTime(runtime.duration)} 秒`;
    mode.textContent = runtime.mode === "story" ? "探索" : "故事";

    const visible = filterFrame(frame, { project });
    const ids = visible.map.events.map((event) => event.id);
    if (previousEventIds === null || !sameEventIds(previousEventIds, ids)) {
      previousEventIds = ids;
      rebuildEvents(visible.map.events);
    }
    if (frame.scene.id !== previousSceneId) {
      previousSceneId = frame.scene.id;
      live.textContent = frame.scene.title ?? "";
    }
  }

  function showSelection(event: AtlasEvent): void {
    if (destroyed) return;
    const version = ++selection.current;
    void showMediaCard(card, event, project, selection).then(() => {
      if (!destroyed && version === selection.current) {
        card.querySelector<HTMLHeadingElement>("h3")?.focus();
      }
    });
  }

  function setMode(nextMode: "story" | "explore"): void {
    if (destroyed) return;
    runtime.setMode(nextMode);
    mode.textContent = nextMode === "story" ? "探索" : "故事";
  }

  listen<KeyboardEvent>(window, "keydown", (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('summary, a, button, input, select, textarea, [contenteditable]:not([contenteditable="false"])')) return;

    let handled = true;
    if (event.code === "Space" || event.key === " ") {
      if (runtime.playing) runtime.pause();
      else runtime.play();
    } else if (event.key === "ArrowLeft") {
      runtime.seek(runtime.frame.presentationTime - 5);
    } else if (event.key === "ArrowRight") {
      runtime.seek(runtime.frame.presentationTime + 5);
    } else if (event.key === "Home") {
      runtime.seek(0);
    } else if (event.key === "End") {
      runtime.seek(runtime.duration);
    } else if (event.key === "Escape") {
      selection.current += 1;
      card.hidden = true;
    } else {
      handled = false;
    }
    if (handled) event.preventDefault();
  });

  runtime.setFrameHandler(sync);
  ownsFrameHandler = true;
  sync(runtime.frame);

  return {
    sync,
    showSelection,
    setMode,
    destroy() {
      if (destroyed) return;
      selection.current += 1;
      for (const cleanup of eventCleanups.splice(0).reverse()) cleanup();
      controls.remove();
      live.remove();
      data.remove();
      card.remove();
      destroy();
    },
  };
}
