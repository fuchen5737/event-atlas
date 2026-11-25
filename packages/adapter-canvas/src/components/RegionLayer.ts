import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { colorForValue, type AtlasTheme } from "../theme.js";

const hatchPatterns = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

function regionHatch(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  if (typeof ctx.createPattern !== "function" || typeof document === "undefined") return null;
  let patterns = hatchPatterns.get(ctx);
  if (!patterns) {
    patterns = new Map();
    hatchPatterns.set(ctx, patterns);
  }
  const cached = patterns.get(color);
  if (cached) return cached;
  const tile = document.createElement("canvas");
  tile.width = 8;
  tile.height = 8;
  const tileContext = tile.getContext("2d");
  if (!tileContext) return null;
  tileContext.strokeStyle = color;
  tileContext.lineWidth = 1;
  tileContext.beginPath();
  tileContext.moveTo(-2, 8);
  tileContext.lineTo(8, -2);
  tileContext.moveTo(2, 10);
  tileContext.lineTo(10, 2);
  tileContext.stroke();
  const pattern = ctx.createPattern(tile, "repeat");
  if (pattern) patterns.set(color, pattern);
  return pattern;
}

export function drawRegions(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  ctx.save();
  const opacity = style?.opacity ?? theme.regionOpacity;
  ctx.globalAlpha = opacity;
  for (const state of frame.map.regions) {
    const region = model.regions.get(state.series.id);
    if (!region?.path) continue;
    const color = colorForValue(state.series, state.value);
    ctx.fillStyle = color;
    ctx.fill(region.path, "evenodd");
    const hatch = regionHatch(ctx, theme.text);
    if (hatch) {
      ctx.globalAlpha = Math.min(0.32, opacity);
      ctx.fillStyle = hatch;
      ctx.fill(region.path, "evenodd");
      ctx.globalAlpha = opacity;
    }
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 0.8 / view.s;
    ctx.stroke(region.path);
  }
  ctx.restore();
}

export function drawRegionLegend(ctx: CanvasRenderingContext2D, frame: ControllerFrame, view: ViewTransform, theme: AtlasTheme): void {
  const states = frame.map.regions.slice(0, 6);
  if (!states.length) return;
  const labels = states.map((state) => `${state.label ?? state.series.id}: ${String(state.value)}`);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.font = `400 11px ${theme.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const width = Math.min(view.width - 16, Math.max(120, ...labels.map((label) => ctx.measureText(label).width + 40)));
  const height = 12 + labels.length * 17 + (frame.map.regions.length > states.length ? 15 : 0);
  ctx.fillStyle = theme.panel;
  ctx.fillRect(8, 8, width, height);
  labels.forEach((label, index) => {
    const state = states[index]!;
    const y = 20 + index * 17;
    ctx.fillStyle = colorForValue(state.series, state.value);
    ctx.fillRect(14, y - 5, 8, 8);
    ctx.fillStyle = theme.text;
    ctx.fillText(label, 28, y);
  });
  if (frame.map.regions.length > states.length) {
    ctx.fillStyle = theme.muted;
    ctx.fillText(`+${frame.map.regions.length - states.length} more`, 14, 20 + labels.length * 17);
  }
  ctx.restore();
}
