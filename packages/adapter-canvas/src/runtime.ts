import {
  advanceCameraMove,
  createCameraMove,
  type AtlasController,
  type CameraMove,
  type CameraState,
  type ControllerFrame,
  type NarrativeScene,
} from "@event-atlas/core";
import type { AtlasEvent, AtlasProject } from "@event-atlas/schema";

import { loadBasemap } from "./assets.js";
import { cameraForProject, cameraForScene, panCamera, zoomCamera } from "./camera.js";
import { LayerCache, layerCacheKey } from "./layer-cache.js";
import { buildRenderModel, type RenderModel } from "./model.js";
import { PointerTracker, POINTER_CLICK_THRESHOLD } from "./pointer.js";
import { drawDynamic, drawStatic, filterFrame } from "./renderer.js";
import { DEFAULT_THEME, type AtlasTheme } from "./theme.js";
import { toScreen, viewFromCamera } from "./view.js";

export interface RuntimeOptions {
  project: AtlasProject;
  controller: AtlasController;
  reduceMotion?: boolean;
  theme?: AtlasTheme;
  mode?: "story" | "explore";
  onSelect?: (event: AtlasEvent) => void;
}

export function shouldScheduleFrame(playing: boolean, cameraMoving: boolean, needsRender: boolean): boolean {
  return playing || cameraMoving || needsRender;
}

export class AtlasRuntime {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly controller: AtlasController;
  private readonly project: AtlasProject;
  private readonly theme: AtlasTheme;
  private readonly container: HTMLElement;
  private readonly reduceMotion: boolean;
  private readonly motionQuery: MediaQueryList | null;
  private frameHandler?: (frame: ControllerFrame) => void;
  private readonly onSelect?: (event: AtlasEvent) => void;
  private model: RenderModel | null = null;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private camera: CameraState = { centerX: 0, centerY: 0, zoom: 1 };
  private cameraMove: CameraMove | null = null;
  private fitZoom = 1;
  private currentMode: "story" | "explore";
  private currentSceneId = "";
  private needsRender = true;
  private running = false;
  private destroyed = false;
  private raf = 0;
  private last = 0;
  private pointer: PointerTracker | null = null;
  private readonly cache = new LayerCache();
  readonly ready: Promise<void>;

  constructor(container: HTMLElement, options: RuntimeOptions) {
    this.container = container;
    this.project = options.project;
    this.controller = options.controller;
    this.theme = options.theme ?? DEFAULT_THEME;
    this.reduceMotion = options.reduceMotion ?? false;
    this.motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
    this.motionQuery?.addEventListener("change", this.onMotionChange);
    this.currentMode = options.mode ?? "story";
    this.onSelect = options.onSelect;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "event-atlas-canvas";
    this.ctx = this.canvas.getContext("2d")!;
    container.append(this.canvas);
    this.ready = this.boot();
  }

  private async boot(): Promise<void> {
    const basemap = await loadBasemap(this.project.map.basemap);
    if (this.destroyed) return;
    this.model = buildRenderModel(this.project, basemap);
    this.resize();
    this.controller.on("timechange", () => { this.requestRender(); });
    this.controller.on("scenechange", (payload) => {
      const frame = payload as ControllerFrame;
      if (frame.scene.id === this.currentSceneId) return;
      this.currentSceneId = frame.scene.id;
      if (this.currentMode === "story") this.controller.setLayers(frame.scene.layerIds);
      this.requestRender();
      if (this.currentMode === "story") this.moveToScene(frame.scene);
    });
    this.snapToCurrentScene();
  }

  resize(): void {
    if (this.destroyed) return;
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.fitZoom = cameraForProject(this.project, this.width, this.height).zoom;
    if (!this.model) this.camera = cameraForProject(this.project, this.width, this.height);
    // Preserve an established camera across resizes. Story reframing on an
    // aspect-ratio change is deferred to an explicit setMode() or seek.
    this.cache.clear();
    this.requestRender();
  }

  private get reducedMotion(): boolean {
    return this.reduceMotion || (this.motionQuery?.matches ?? false);
  }

  private onMotionChange = (event: MediaQueryListEvent): void => {
    if (!event.matches || !this.cameraMove) return;
    this.camera = this.cameraMove.to;
    this.cameraMove = null;
    this.requestRender();
  };

  private moveToScene(scene: NarrativeScene, snap = false): void {
    const target = cameraForScene(this.project, scene, this.width, this.height);
    if (snap || this.reducedMotion) {
      this.camera = target;
      this.cameraMove = null;
    } else {
      this.cameraMove = createCameraMove(this.camera, target, 1.15);
    }
    this.requestRender();
  }

  private snapToCurrentScene(): void {
    this.currentSceneId = this.controller.frame.scene.id;
    if (this.currentMode === "story") this.controller.setLayers(this.controller.frame.scene.layerIds);
    this.camera = this.currentMode === "story"
      ? cameraForScene(this.project, this.controller.frame.scene, this.width, this.height)
      : cameraForProject(this.project, this.width, this.height);
    this.cameraMove = null;
    this.requestRender();
  }

  private render(): void {
    if (this.destroyed || !this.model) return;
    const frame = this.visibleFrame;
    const view = viewFromCamera(this.camera, this.width, this.height);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (this.cameraMove) {
      drawStatic(this.ctx, frame, this.model, view, this.theme);
    } else {
      const key = layerCacheKey(view, frame, this.theme, frame.layerIds);
      const layer = this.cache.get(key, this.width, this.height, this.dpr, (ctx) => drawStatic(ctx, frame, this.model!, view, this.theme));
      this.ctx.drawImage(layer, 0, 0, this.width, this.height);
    }
    drawDynamic(this.ctx, frame, this.model, view, this.theme);
    this.frameHandler?.(this.visibleFrame);
    this.needsRender = false;
  }

  private requestRender(immediately = false): void {
    if (this.destroyed) return;
    this.needsRender = true;
    if (immediately) this.render();
    if (!this.running || !this.model || this.raf !== 0) return;
    if (!shouldScheduleFrame(this.controller.playing, !!this.cameraMove, this.needsRender)) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    if (this.destroyed || !this.model) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 0;
    this.last = now;
    const moving = this.controller.playing || !!this.cameraMove;
    if (this.controller.playing) this.controller.advance(dt);
    if (this.cameraMove) {
      const next = advanceCameraMove(this.cameraMove, dt, this.reducedMotion);
      this.cameraMove = next.done ? null : next.move;
      this.camera = next.camera;
      this.needsRender = true;
    }
    if (moving || this.needsRender) this.render();
    if (this.destroyed) return;
    this.raf = 0;
    if (shouldScheduleFrame(this.controller.playing, !!this.cameraMove, this.needsRender)) {
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  setFrameHandler(handler: (frame: ControllerFrame) => void): void {
    this.frameHandler = handler;
  }

  start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.requestRender();
  }

  play(): void { this.controller.play(); this.requestRender(); }
  pause(): void { this.controller.pause(); this.requestRender(); }
  seek(seconds: number): void {
    this.controller.seek(seconds);
    this.snapToCurrentScene();
  }
  seekProject(time: string | number): void {
    this.controller.seekProject(time);
    this.snapToCurrentScene();
  }
  setLayers(ids: string[]): void {
    this.controller.setLayers(ids);
    this.cache.clear();
    this.requestRender();
  }
  setMode(mode: "story" | "explore"): void {
    this.currentMode = mode;
    this.snapToCurrentScene();
  }
  renderOnce(): void { this.requestRender(true); }
  handleWheel(deltaY: number): void {
    if (this.destroyed || this.currentMode !== "explore") return;
    this.camera = zoomCamera(this.camera, deltaY, this.fitZoom);
    this.cache.clear();
    this.requestRender();
  }
  handlePointerDown(id: number, x: number, y: number): void {
    if (this.destroyed) return;
    this.pointer = new PointerTracker();
    this.pointer.start(id, x, y);
  }
  handlePointerMove(id: number, x: number, y: number): void {
    if (this.destroyed) return;
    const movement = this.pointer?.move(id, x, y);
    if (!movement || this.currentMode !== "explore") return;
    this.camera = panCamera(this.camera, movement.dx, movement.dy);
    this.cache.clear();
    this.requestRender();
  }
  handlePointerUp(id: number, x: number, y: number): void {
    if (this.destroyed || !this.pointer) return;
    const pointer = this.pointer.end(id, x, y);
    if (!pointer) return;
    this.pointer = null;
    if (pointer.distance > POINTER_CLICK_THRESHOLD || !this.model) return;
    const view = viewFromCamera(this.camera, this.width, this.height);
    let nearest: { event: AtlasEvent; distance: number } | null = null;
    for (const event of this.visibleFrame.map.events) {
      const point = this.model.events.get(event.id)?.point;
      if (!point) continue;
      const [sx, sy] = toScreen(view, point[0], point[1]);
      const distance = Math.hypot(sx - x, sy - y);
      if (distance <= 14 && (!nearest || distance < nearest.distance)) nearest = { event, distance };
    }
    if (nearest) this.onSelect?.(nearest.event);
  }
  get frame(): ControllerFrame { return this.controller.frame; }
  get visibleFrame(): ControllerFrame { return filterFrame(this.controller.frame, { project: this.project }); }
  get duration(): number { return this.controller.duration; }
  get playing(): boolean { return this.controller.playing; }
  get mode(): "story" | "explore" { return this.currentMode; }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    this.needsRender = false;
    this.model = null;
    this.pointer = null;
    cancelAnimationFrame(this.raf);
    this.motionQuery?.removeEventListener("change", this.onMotionChange);
    this.raf = 0;
    this.controller.destroy();
    this.canvas.remove();
  }
}
