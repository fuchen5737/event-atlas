import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { partialRoute } from "../route.js";
import type { AtlasTheme } from "../theme.js";

export function drawRoutes(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, layerStyle?: LayerStyle): void {
  for (const state of frame.map.routes) {
    const route = model.routes.get(state.route.id);
    if (!route) continue;
    const clipped = partialRoute(route.points, state.progress);
    if (clipped.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = state.route.style?.color ?? layerStyle?.color ?? theme.accent;
    ctx.globalAlpha = state.route.style?.opacity ?? layerStyle?.opacity ?? 0.9;
    ctx.lineWidth = (state.route.style?.width ?? layerStyle?.width ?? 2) / view.s;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash((state.route.style?.dash ?? layerStyle?.dash ?? (state.route.mode === "flow" ? [5, 4] : [])).map((v) => v / view.s));
    ctx.beginPath();
    clipped.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);
    if (state.route.mode === "arrow") {
      const len = Math.hypot(...clipped.direction) || 1;
      const ux = clipped.direction[0] / len;
      const uy = clipped.direction[1] / len;
      const head = 9 / view.s;
      ctx.fillStyle = state.route.style?.color ?? layerStyle?.color ?? theme.accent;
      ctx.beginPath();
      ctx.moveTo(...clipped.tip);
      ctx.lineTo(clipped.tip[0] - ux * head - uy * head * 0.45, clipped.tip[1] - uy * head + ux * head * 0.45);
      ctx.lineTo(clipped.tip[0] - ux * head + uy * head * 0.45, clipped.tip[1] - uy * head - ux * head * 0.45);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
