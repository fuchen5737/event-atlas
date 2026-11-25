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

function hex(value: string): [number, number, number] {
  const clean = value.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

export function colorForValue(series: Pick<RegionSeries, "scale">, value: string | number): string {
  if (series.scale.type === "categorical") {
    return series.scale.stops.find((stop) => String(stop.value) === String(value))?.color ?? series.scale.stops[0]?.color ?? "#888888";
  }
  const stops = [...series.scale.stops].sort((a, b) => Number(a.value) - Number(b.value));
  if (stops.length < 2) return stops[0]?.color ?? "#888888";
  const n = Number(value);
  if (n <= Number(stops[0]!.value)) return stops[0]!.color;
  if (n >= Number(stops.at(-1)!.value)) return stops.at(-1)!.color;
  const index = stops.findIndex((stop) => Number(stop.value) >= n);
  const left = stops[index - 1]!;
  const right = stops[index]!;
  const t = (n - Number(left.value)) / (Number(right.value) - Number(left.value));
  const a = hex(left.color);
  const b = hex(right.color);
  return toHex(a.map((channel, i) => channel + (b[i]! - channel) * t) as [number, number, number]);
}
