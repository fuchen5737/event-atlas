import type { ControllerFrame } from "@event-atlas/core";
import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import { layoutLabels } from "../labels.js";
import type { AtlasTheme } from "../theme.js";

export function drawLabels(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.save();
  ctx.font = `500 12px ${theme.font}`;
  ctx.textBaseline = "middle";
  const candidates = [...model.places.values()].flatMap((place) => {
    if (!place.point) return [];
    const [x, y] = place.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < 0 || sy < 0 || sx > view.width || sy > view.height) return [];
    return [{ x: sx, y: sy, text: place.name, width: ctx.measureText(place.name).width, height: 14 }];
  });
  candidates.push(...frame.map.events.slice(-200).flatMap((event) => {
    const projected = model.events.get(event.id);
    if (!projected?.point) return [];
    const [x, y] = projected.point;
    const sx = view.tx + x * view.s;
    const sy = view.ty - y * view.s;
    if (sx < 0 || sy < 0 || sx > view.width || sy > view.height) return [];
    return [{ x: sx, y: sy, text: event.title, width: ctx.measureText(event.title).width, height: 14 }];
  }));
  for (const label of layoutLabels(candidates, [[0, 0, view.width * 0.28, view.height * 0.25], [view.width * 0.72, 0, view.width * 0.28, view.height]], 80, [0, 0, view.width, view.height])) {
    ctx.textAlign = label.align;
    ctx.strokeStyle = theme.background;
    ctx.lineWidth = 3;
    ctx.strokeText(label.text, label.drawX, label.drawY);
    ctx.fillStyle = theme.text;
    ctx.fillText(label.text, label.drawX, label.drawY);
  }
  ctx.restore();
}
