import { afterEach, describe, expect, test, vi } from "vitest";

import { assertLocalAsset, loadBasemap, loadMedia } from "./assets.js";

class LoadedImage {
  alt = "";
  decoding = "";
  src = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { queueMicrotask(() => this.onload?.()); }
}

class LoadedVideo {
  preload = "";
  controls = false;
  src = "";
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { queueMicrotask(() => this.onloadedmetadata?.()); }
}

afterEach(() => vi.unstubAllGlobals());

describe("offline assets", () => {
  test("accepts relative and data URLs but rejects remote URLs", () => {
    expect(() => assertLocalAsset("data/basemap.geojson")).not.toThrow();
    expect(() => assertLocalAsset("../assets/map.geojson")).not.toThrow();
    expect(() => assertLocalAsset("data:image/png;base64,AA==")).not.toThrow();
    expect(() => assertLocalAsset("https://example.com/map.geojson")).toThrow(/local/);
    expect(() => assertLocalAsset("//example.com/map.geojson")).toThrow(/local/);
  });

  test.each([
    ["protocol-relative URL", "//example.com/map.geojson"],
    ["backslash protocol-relative URL", "\\\\example.com\\map.geojson"],
    ["backslash-normalized HTTPS URL", String.raw`https:\\example.com\\map.geojson`],
    ["FTP URL", "ftp://example.com/map.geojson"],
    ["JavaScript URL", "javascript:alert(1)"],
    ["leading-space HTTPS URL", " https://example.com/map.geojson"],
    ["leading-tab HTTPS URL", "\thttps://example.com/map.geojson"],
    ["embedded-newline JavaScript URL", "java\nscript:alert(1)"],
    ["sentinel-origin absolute HTTPS URL", "https://event-atlas.invalid/map.geojson"],
    ["whitespace-prefixed sentinel-origin URL", " \n\thttps://event-atlas.invalid/map.geojson"],
    ["backslash-prefixed sentinel-origin URL", String.raw`\https://event-atlas.invalid\map.geojson`],
    ["sentinel-origin protocol-relative URL", "//event-atlas.invalid/map.geojson"],
  ])("rejects a non-local %s", (_label, src) => {
    expect(() => assertLocalAsset(src)).toThrow(/local/);
  });

  test.each([
    "data/map.geojson",
    "../assets/map.geojson",
    "data:image/png;base64,AA==",
    "blob:https://example.com/id",
  ])("accepts local asset URL %s", (src) => {
    expect(() => assertLocalAsset(src)).not.toThrow();
  });

  test("accepts blob URLs and relative paths containing backslashes", () => {
    expect(() => assertLocalAsset("blob:https://example.com/asset-id")).not.toThrow();
    expect(() => assertLocalAsset("data\\basemap.geojson")).not.toThrow();
    expect(() => assertLocalAsset("..\\assets\\map.geojson")).not.toThrow();
  });

  test("loads a local GeoJSON basemap", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ type: "FeatureCollection", features: [] })));
    const result = await loadBasemap({ kind: "geojson", src: "data/map.geojson" }, fetchImpl);
    expect(result.kind).toBe("geojson");
    expect(fetchImpl).toHaveBeenCalledWith("data/map.geojson");
  });

  test("reports failed basemap responses", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }));
    await expect(loadBasemap({ kind: "geojson", src: "missing.geojson" }, fetchImpl)).rejects.toThrow(/404/);
  });

  test("loads a local raster basemap with its bbox", async () => {
    vi.stubGlobal("Image", LoadedImage);
    const bbox: [number, number, number, number] = [0, 0, 10, 20];
    const result = await loadBasemap({ kind: "raster", src: "map.png", bbox });
    expect(result.kind).toBe("raster");
    if (result.kind !== "raster") throw new Error("Expected a raster basemap");
    expect(result.image).toBeInstanceOf(LoadedImage);
    expect(result.image.decoding).toBe("async");
    expect(result.bbox).toBe(bbox);
  });

  test("requires a bbox for raster basemaps", async () => {
    await expect(loadBasemap({ kind: "raster", src: "map.png" })).rejects.toThrow(/bbox/);
  });

  test("loads local image and video media", async () => {
    vi.stubGlobal("Image", LoadedImage);
    vi.stubGlobal("document", { createElement: vi.fn(() => new LoadedVideo()) });
    const image = await loadMedia({ type: "image", src: "photo.png", alt: "Archive photo" });
    expect(image).toBeInstanceOf(LoadedImage);
    expect((image as unknown as LoadedImage).alt).toBe("Archive photo");
    const video = await loadMedia({ type: "video", src: "clip.mp4" });
    expect(video).toBeInstanceOf(LoadedVideo);
    expect((video as unknown as LoadedVideo).preload).toBe("metadata");
    expect((video as unknown as LoadedVideo).controls).toBe(true);
  });

  test("rejects remote media before loading it", async () => {
    await expect(loadMedia({ type: "image", src: "https://example.com/photo.png" })).rejects.toThrow(/local/);
  });
});
