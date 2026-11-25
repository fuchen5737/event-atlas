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
import { drawDynamic, drawStatic } from "./renderer.js";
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

export class AtlasRuntime {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly controller: AtlasController;
  private readonly project: AtlasProject;
  private readonly theme: AtlasTheme;
  private readonly container: HTMLElement;
  private readonly reduceMotion: boolean;
  private frameHandler?: (frame: ControllerFrame) => void;
  private readonly onSelect?: (event: AtlasEvent) => void;
  private model: RenderModel | null = null;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private camera: CameraState = { centerX: 0, centerY: 0, zoom: 1 };
  private cameraMove: CameraMove | null = null;
  private fitZoom = 1;
  private currentSceneId = "";
  private currentMode: "story" | "explore";
  private needsRender = true;
  private running = false;
  private destroyed = false;
  private raf = 0;
  private last = 0;
  private pointer: { id: number; x: number; y: number } | null = null;
  private readonly cache = new LayerCache();
  readonly ready: Promise<void>;

  constructor(container: HTMLElement, options: RuntimeOptions) {
    this.container = container;
    this.project = options.project;
    this.controller = options.controller;
    this.theme = options.theme ?? DEFAULT_THEME;
    this.reduceMotion = options.reduceMotion ?? false;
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
    this.model = buildRenderModel(this.project, basemap);
    this.resize();
    this.controller.on("timechange", () => { this.needsRender = true; });
    this.controller.on("scenechange", (payload) => {
      this.needsRender = true;
      if (this.currentMode === "story") this.moveToScene((payload as ControllerFrame).scene);
    });
    this.snapToCurrentScene();
  }

  resize(): void {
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
    this.cache.clear();
    this.needsRender = true;
  }

  private moveToScene(scene: NarrativeScene, snap = false): void {
    const target = cameraForScene(this.project, scene, this.width, this.height);
    if (snap || this.reduceMotion) {
      this.camera = target;
      this.cameraMove = null;
    } else {
      this.cameraMove = createCameraMove(this.camera, target, 1.15);
    }
    this.needsRender = true;
  }

  private snapToCurrentScene(): void {
    this.currentSceneId = this.controller.frame.scene.id;
    this.camera = this.currentMode === "story"
      ? cameraForScene(this.project, this.controller.frame.scene, this.width, this.height)
      : cameraForProject(this.project, this.width, this.height);
    this.cameraMove = null;
    this.needsRender = true;
  }

  private render(): void {
    if (!this.model) return;
    const frame = this.controller.frame;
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
    this.frameHandler?.(frame);
    this.needsRender = false;
  }

  private tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 0;
    this.last = now;
    const moving = this.controller.playing || !!this.cameraMove;
    if (this.controller.playing) this.controller.advance(dt);
    if (this.cameraMove) {
      const next = advanceCameraMove(this.cameraMove, dt, this.reduceMotion);
      this.cameraMove = next.done ? null : next.move;
      this.camera = next.camera;
      this.needsRender = true;
    }
    if (moving || this.needsRender) this.render();
    this.raf = requestAnimationFrame(this.tick);
  };

  setFrameHandler(handler: (frame: ControllerFrame) => void): void {
    this.frameHandler = handler;
  }

  start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  play(): void { this.controller.play(); this.needsRender = true; }
  pause(): void { this.controller.pause(); this.needsRender = true; }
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
    this.needsRender = true;
  }
  setMode(mode: "story" | "explore"): void {
    this.currentMode = mode;
    this.snapToCurrentScene();
  }
  renderOnce(): void { this.needsRender = true; this.render(); }
  handleWheel(deltaY: number): void {
    if (this.currentMode !== "explore") return;
    this.camera = zoomCamera(this.camera, deltaY, this.fitZoom);
    this.cache.clear();
    this.needsRender = true;
  }
  handlePointerDown(id: number, x: number, y: number): void { this.pointer = { id, x, y }; }
  handlePointerMove(id: number, x: number, y: number): void {
    if (!this.pointer || this.pointer.id !== id || this.currentMode !== "explore") return;
    this.camera = panCamera(this.camera, x - this.pointer.x, y - this.pointer.y);
    this.pointer = { id, x, y };
    this.cache.clear();
    this.needsRender = true;
  }
  handlePointerUp(id: number, x: number, y: number): void {
    if (!this.pointer || this.pointer.id !== id) return;
    const moved = Math.hypot(x - this.pointer.x, y - this.pointer.y);
    this.pointer = null;
    if (moved > 5 || !this.model) return;
    const view = viewFromCamera(this.camera, this.width, this.height);
    let nearest: { event: AtlasEvent; distance: number } | null = null;
    for (const event of this.controller.frame.map.events) {
      const point = this.model.events.get(event.id)?.point;
      if (!point) continue;
      const [sx, sy] = toScreen(view, point[0], point[1]);
      const distance = Math.hypot(sx - x, sy - y);
      if (distance <= 14 && (!nearest || distance < nearest.distance)) nearest = { event, distance };
    }
    if (nearest) this.onSelect?.(nearest.event);
  }
  get frame(): ControllerFrame { return this.controller.frame; }
  get duration(): number { return this.controller.duration; }
  get playing(): boolean { return this.controller.playing; }
  get mode(): "story" | "explore" { return this.currentMode; }
  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.controller.destroy();
    this.canvas.remove();
  }
}
