import type { BBox } from "@event-atlas/core";
import type { BasemapRef, MediaRef } from "@event-atlas/schema";

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; properties?: Record<string, unknown> | null; geometry: unknown }>;
}

export type BasemapAsset =
  | { kind: "geojson"; data: GeoJsonFeatureCollection }
  | { kind: "raster"; image: HTMLImageElement; bbox: BBox };

export function assertLocalAsset(src: string): void {
  const normalized = src.replace(/\\/g, "/");
  const scheme = normalized.match(/^([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();
  if (normalized.startsWith("//") || (scheme && scheme !== "data" && scheme !== "blob")) {
    throw new Error(`Asset must be local: ${src}`);
  }
}

export async function loadBasemap(ref: BasemapRef, fetchImpl: typeof fetch = fetch): Promise<BasemapAsset> {
  assertLocalAsset(ref.src);
  if (ref.kind === "geojson") {
    const response = await fetchImpl(ref.src);
    if (!response.ok) throw new Error(`Failed to load basemap ${ref.src}: ${response.status}`);
    return { kind: "geojson", data: await response.json() as GeoJsonFeatureCollection };
  }
  if (!ref.bbox) throw new Error("Raster basemap requires map.basemap.bbox");
  const image = new Image();
  image.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`Failed to load raster basemap ${ref.src}`));
    image.src = ref.src;
  });
  return { kind: "raster", image, bbox: ref.bbox };
}

export async function loadMedia(ref: MediaRef): Promise<HTMLImageElement | HTMLVideoElement> {
  assertLocalAsset(ref.src);
  if (ref.type === "image") {
    const image = new Image();
    image.alt = ref.alt ?? "";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`Failed to load image ${ref.src}`));
      image.src = ref.src;
    });
    return image;
  }
  const video = document.createElement("video");
  video.preload = "metadata";
  video.controls = true;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`Failed to load video ${ref.src}`));
    video.src = ref.src;
  });
  return video;
}
