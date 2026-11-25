import type { ControllerFrame } from "@event-atlas/core";
import type { Layer } from "@event-atlas/schema";
import type { RenderModel } from "./model.js";
import type { ViewTransform } from "./view.js";
import type { AtlasTheme } from "./theme.js";
import { drawBasemap, drawBasemapAttribution, drawRasterBasemap } from "./components/BasemapLayer.js";
import { drawRegionLegend, drawRegions } from "./components/RegionLayer.js";
import { drawRoutes } from "./components/RouteLayer.js";
import { drawPoints } from "./components/PointLayer.js";
import { drawLabels } from "./components/LabelLayer.js";
import { drawNarrativeOverlay } from "./components/NarrativeOverlay.js";

function allows(layer: Layer, item: { type?: string; entityIds?: string[]; tags?: string[]; entityId?: string }): boolean {
  const filter = layer.filter;
  if (!filter) return true;
  if (filter.types && (!item.type || !filter.types.includes(item.type))) return false;
  if (filter.entityIds) {
    const ids = item.entityIds ?? (item.entityId ? [item.entityId] : []);
    if (!ids.some((id) => filter.entityIds!.includes(id))) return false;
  }
  if (filter.tags && (!item.tags || !filter.tags.some((tag) => filter.tags!.includes(tag)))) return false;
  return true;
}

function layersFor(frame: ControllerFrame, model: Pick<RenderModel, "project">, kind: Layer["kind"]): Layer[] {
  return model.project.layers.filter((layer) => layer.kind === kind && frame.layerIds.includes(layer.id) && layer.visible !== false);
}

export function filterFrame(frame: ControllerFrame, model: Pick<RenderModel, "project">): ControllerFrame {
  const pointLayers = layersFor(frame, model, "points");
  const routeLayers = layersFor(frame, model, "routes");
  const regionLayers = layersFor(frame, model, "regions");
  return {
    ...frame,
    map: {
      ...frame.map,
      events: frame.map.events.filter((event) => pointLayers.some((layer) => allows(layer, event))),
      routes: frame.map.routes.filter((state) => routeLayers.some((layer) => allows(layer, state.route))),
      regions: frame.map.regions.filter((state) => regionLayers.some((layer) => allows(layer, { entityId: state.entityId }))),
    },
  };
}

export function drawStatic(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  const visible = filterFrame(frame, model);
  ctx.save();
  ctx.fillStyle = theme.sea;
  ctx.fillRect(0, 0, view.width, view.height);
  drawRasterBasemap(ctx, model, view);
  ctx.transform(view.s, 0, 0, -view.s, view.tx, view.ty);
  drawBasemap(ctx, model, view, theme);
  drawRegions(ctx, visible, model, view, theme, layersFor(frame, model, "regions")[0]?.style);
  ctx.restore();
  drawBasemapAttribution(ctx, model, view, theme);
}

export function drawDynamic(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  const visible = filterFrame(frame, model);
  ctx.save();
  ctx.transform(view.s, 0, 0, -view.s, view.tx, view.ty);
  if (layersFor(frame, model, "routes").length) drawRoutes(ctx, visible, model, view, theme, layersFor(frame, model, "routes")[0]?.style);
  if (layersFor(frame, model, "points").length) drawPoints(ctx, visible, model, view, theme, layersFor(frame, model, "points")[0]?.style);
  ctx.restore();
  drawRegionLegend(ctx, visible, view, theme);
  drawLabels(ctx, visible, model, view, theme);
  drawNarrativeOverlay(ctx, visible, view, theme);
}

export function drawFrame(ctx: CanvasRenderingContext2D, frame: ControllerFrame, model: RenderModel, view: ViewTransform, theme: AtlasTheme): void {
  ctx.clearRect(0, 0, view.width, view.height);
  drawStatic(ctx, frame, model, view, theme);
  drawDynamic(ctx, frame, model, view, theme);
}
