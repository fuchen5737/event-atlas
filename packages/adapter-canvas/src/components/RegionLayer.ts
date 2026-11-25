import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { colorForValue, type AtlasTheme } from "../theme.js";

export function drawRegions(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  ctx.save();
  ctx.globalAlpha = style?.opacity ?? theme.regionOpacity;
  for (const state of frame.map.regions) {
    const region = model.regions.get(state.series.id);
    if (!region?.path) continue;
    ctx.fillStyle = colorForValue(state.series, state.value);
    ctx.fill(region.path, "evenodd");
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 0.8 / view.s;
    ctx.stroke(region.path);
  }
  ctx.restore();
}
