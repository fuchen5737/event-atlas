import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export function drawPoints(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  const groups = new Map<string, { color: string; points: Array<[number, number, number]> }>();
  for (const event of frame.map.events) {
    const projected = model.events.get(event.id);
    if (!projected?.point) continue;
    const [x, y] = projected.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < -20 || sy < -20 || sx > view.width + 20 || sy > view.height + 20) continue;
    const radius = Math.max(2.2, Math.min(7, (style?.size ?? 2.2) + (event.magnitude ?? 0) * 0.35)) / view.s;
    const color = style?.color ?? theme.accent;
    const key = `${color}|${radius}`;
    const group = groups.get(key) ?? { color, points: [] };
    group.points.push([x, y, radius]);
    groups.set(key, group);
  }
  ctx.strokeStyle = theme.background;
  ctx.lineWidth = 1 / view.s;
  for (const { color, points } of groups.values()) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, y, radius] of points) {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
  }
}
