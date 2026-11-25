import type { ControllerFrame } from "@event-atlas/core";
import type { ViewTransform } from "./view.js";
import type { AtlasTheme } from "./theme.js";

export function layerCacheKey(view: ViewTransform, frame: ControllerFrame, theme: AtlasTheme, layerIds: string[]): string {
  return JSON.stringify([
    view.width,
    view.height,
    view.s,
    view.tx,
    view.ty,
    layerIds,
    theme,
    frame.map.regions.map((region) => [region.series.id, region.value, region.entityId, region.label]),
  ]);
}

export class LayerCache {
  private canvas: HTMLCanvasElement | null = null;
  private key = "";
  private width = 0;
  private height = 0;
  private dpr = 0;

  get(key: string, width: number, height: number, dpr: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    if (this.canvas && this.key === key && this.width === width && this.height === height && this.dpr === dpr) return this.canvas;
    const canvas = this.canvas ?? document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx);
    this.canvas = canvas;
    this.key = key;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    return canvas;
  }

  clear(): void {
    this.key = "";
  }
}
