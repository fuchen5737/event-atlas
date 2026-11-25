import type { RenderModel } from "../model.js";
import type { ViewTransform } from "../view.js";
import type { AtlasTheme } from "../theme.js";

export function drawBasemap(ctx: CanvasRenderingContext2D, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.fillStyle = theme.sea;
  ctx.fillRect(-view.tx / view.s, (view.ty - view.height) / view.s, view.width / view.s, view.height / view.s);
  if (model.raster && model.rasterBBox) {
    const [minX, minY, maxX, maxY] = model.rasterBBox;
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.drawImage(model.raster, minX, minY, maxX - minX, maxY - minY);
    ctx.restore();
  }
  ctx.fillStyle = theme.land;
  for (const path of model.basemapPaths) ctx.fill(path, "evenodd");
  ctx.strokeStyle = theme.coast;
  ctx.lineWidth = 1 / view.s;
  for (const path of model.basemapPaths) ctx.stroke(path);
}
