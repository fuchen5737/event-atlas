import type { RegionSeries } from "@event-atlas/schema";

export interface AtlasTheme {
  background: string;
  sea: string;
  land: string;
  border: string;
  coast: string;
  text: string;
  muted: string;
  accent: string;
  panel: string;
  font: string;
  regionOpacity: number;
}

export const DEFAULT_THEME: AtlasTheme = {
  background: "#05090d",
  sea: "#071019",
  land: "#18232d",
  border: "rgba(170,190,205,0.28)",
  coast: "rgba(205,220,232,0.55)",
  text: "#eef3f6",
  muted: "rgba(205,220,232,0.62)",
  accent: "#e8b45c",
  panel: "rgba(4,9,14,0.82)",
  font: '"Songti SC","Source Han Serif SC",serif',
  regionOpacity: 0.82,
};

export function resolveTheme(partial: Partial<AtlasTheme> = {}): AtlasTheme {
  return { ...DEFAULT_THEME, ...partial };
}

type RGB = [number, number, number];
type ScaleStop = RegionSeries["scale"]["stops"][number];

const DEFAULT_COLOR = "#888888";
const RGB_CHANNEL = String.raw`([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)`;
const RGB_COLOR = new RegExp(
  String.raw`^rgba?\(\s*${RGB_CHANNEL}\s*,\s*${RGB_CHANNEL}\s*,\s*${RGB_CHANNEL}(?:\s*,\s*${RGB_CHANNEL})?\s*\)$`,
  "i",
);

function finiteNumber(value: string | number): number | null {
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseColor(value: string): RGB | null {
  const clean = value.trim();
  const hexMatch = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(clean);
  if (hexMatch) {
    const full = hexMatch[1]!.length === 3
      ? hexMatch[1]!.split("").map((channel) => channel + channel).join("")
      : hexMatch[1]!;
    return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16)) as RGB;
  }
  const rgbMatch = RGB_COLOR.exec(clean);
  if (!rgbMatch) return null;
  const channels = rgbMatch.slice(1, 4).map(Number);
  if (!channels.every(Number.isFinite)) return null;
  return channels.map((channel) => Math.min(255, Math.max(0, channel))) as RGB;
}

function toHex(rgb: RGB): string {
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

export function colorForValue(series: Pick<RegionSeries, "scale">, value: string | number): string {
  if (series.scale.type === "categorical") {
    return series.scale.stops.find((stop) => String(stop.value) === String(value))?.color ?? series.scale.stops[0]?.color ?? DEFAULT_COLOR;
  }

  const first = series.scale.stops[0];
  if (!first) return DEFAULT_COLOR;
  const n = finiteNumber(value);
  if (n === null) return first.color;

  const numericStops: Array<{ stop: ScaleStop; value: number; index: number }> = [];
  series.scale.stops.forEach((stop, index) => {
    const stopValue = finiteNumber(stop.value);
    if (stopValue !== null) numericStops.push({ stop, value: stopValue, index });
  });
  numericStops.sort((a, b) => a.value - b.value || a.index - b.index);

  if (numericStops.length < 2 || numericStops.length !== series.scale.stops.length) {
    let left: typeof numericStops[number] | undefined;
    for (const stop of numericStops) {
      if (stop.value > n) break;
      left = stop;
    }
    return left?.stop.color ?? first.color;
  }

  if (n <= numericStops[0]!.value) return numericStops[0]!.stop.color;
  const last = numericStops[numericStops.length - 1]!;
  if (n >= last.value) return last.stop.color;
  const index = numericStops.findIndex((stop) => stop.value >= n);
  const left = numericStops[index - 1]!;
  const right = numericStops[index]!;
  const span = right.value - left.value;
  if (span === 0) return left.stop.color;
  const a = parseColor(left.stop.color);
  const b = parseColor(right.stop.color);
  if (!a || !b) return left.stop.color;
  const t = (n - left.value) / span;
  return toHex(a.map((channel, channelIndex) => channel + (b[channelIndex]! - channel) * t) as RGB);
}
