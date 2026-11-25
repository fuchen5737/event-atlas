import type { RenderModel } from "../model.js";
import { toScreen, type ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export function drawRasterBasemap(ctx: CanvasRenderingContext2D, model: RenderModel, view: ViewTransform): void {
  if (!model.raster || !model.rasterBBox) return;
  const [minX, minY, maxX, maxY] = model.rasterBBox;
  const [x, y] = toScreen(view, minX, maxY);
  const [right, bottom] = toScreen(view, maxX, minY);
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.drawImage(model.raster, x, y, right - x, bottom - y);
  ctx.restore();
}

export function drawBasemapAttribution(ctx: CanvasRenderingContext2D, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  const attribution = model.project.map.basemap.attribution;
  if (!attribution) return;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.font = `400 10px ${theme.font}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.strokeStyle = theme.background;
  ctx.lineWidth = 3;
  ctx.strokeText(attribution, view.width - 10, view.height - 10);
  ctx.fillStyle = theme.muted;
  ctx.fillText(attribution, view.width - 10, view.height - 10);
  ctx.restore();
}

export function drawBasemap(ctx: CanvasRenderingContext2D, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.fillStyle = theme.land;
  for (const path of model.basemapPaths) ctx.fill(path, "evenodd");
  ctx.strokeStyle = theme.coast;
  ctx.lineWidth = 1 / view.s;
  for (const path of model.basemapPaths) ctx.stroke(path);
}
