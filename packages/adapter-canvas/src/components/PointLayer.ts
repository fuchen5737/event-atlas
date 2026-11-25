import type { ControllerFrame } from "@event-atlas/core";
import type { LayerStyle } from "@event-atlas/schema";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export type EventShape = "circle" | "square" | "diamond" | "triangle";

const EVENT_SHAPES: readonly EventShape[] = ["circle", "square", "diamond", "triangle"];

export function shapeForCategory(category: string): EventShape {
  let hash = 2_166_136_261;
  for (let index = 0; index < category.length; index += 1) {
    hash ^= category.charCodeAt(index);
    hash = Math.imul(hash, 16_777_219);
  }
  return EVENT_SHAPES[(hash >>> 0) % EVENT_SHAPES.length]!;
}

function addShape(ctx: CanvasRenderingContext2D, shape: EventShape, x: number, y: number, radius: number): void {
  if (shape === "circle") {
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    return;
  }
  // Explicitly return to the start instead of closePath(). Chromium handles
  // large batches of closed polygon subpaths dramatically slower this way even
  // though the resulting filled geometry is identical.
  if (shape === "square") {
    ctx.moveTo(x - radius, y - radius);
    ctx.lineTo(x + radius, y - radius);
    ctx.lineTo(x + radius, y + radius);
    ctx.lineTo(x - radius, y + radius);
    ctx.lineTo(x - radius, y - radius);
  } else if (shape === "diamond") {
    ctx.moveTo(x, y + radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y - radius);
    ctx.lineTo(x - radius, y);
    ctx.lineTo(x, y + radius);
  } else {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y + radius);
    ctx.lineTo(x - radius, y + radius);
    ctx.lineTo(x, y - radius);
  }
}

export function drawPoints(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme, style?: LayerStyle): void {
  const groups = new Map<string, { color: string; shape: EventShape; points: Array<[number, number, number]> }>();
  for (const event of frame.map.events) {
    const projected = model.events.get(event.id);
    if (!projected?.point) continue;
    const [x, y] = projected.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < -20 || sy < -20 || sx > view.width + 20 || sy > view.height + 20) continue;
    const radius = Math.max(2.2, Math.min(7, (style?.size ?? 2.2) + (event.magnitude ?? 0) * 0.35)) / view.s;
    const color = style?.color ?? theme.accent;
    const shape = shapeForCategory(event.type);
    const key = `${shape}|${color}`;
    const group = groups.get(key) ?? { color, shape, points: [] };
    group.points.push([x, y, radius]);
    groups.set(key, group);
  }
  ctx.strokeStyle = theme.background;
  ctx.lineWidth = 1 / view.s;
  for (const { color, shape, points } of groups.values()) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, y, radius] of points) addShape(ctx, shape, x, y, radius);
    ctx.fill();
    ctx.stroke();
  }
}
