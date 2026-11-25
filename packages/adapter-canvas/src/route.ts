export interface RoutePoint {
  time: number;
  xy: [number, number];
}

type PartialRoutePoint = [number, number] | RoutePoint;

export interface PartialRoute {
  points: Array<[number, number]>;
  tip: [number, number];
  direction: [number, number];
}

function xy(point: PartialRoutePoint): [number, number] {
  return Array.isArray(point) ? point : point.xy;
}

export function partialRoute(points: PartialRoutePoint[], progress: number): PartialRoute {
  if (!points.length) return { points: [], tip: [0, 0], direction: [1, 0] };
  if (points.length === 1) return { points: [xy(points[0]!)], tip: xy(points[0]!), direction: [1, 0] };
  const p = Math.min(1, Math.max(0, progress));
  const scaled = p * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(scaled));
  const fraction = scaled - index;
  const start = xy(points[index]!);
  const end = xy(points[index + 1]!);
  const tip: [number, number] = [
    start[0] + (end[0] - start[0]) * fraction,
    start[1] + (end[1] - start[1]) * fraction,
  ];
  const direction: [number, number] = [end[0] - start[0], end[1] - start[1]];
  return { points: [...points.slice(0, index + 1).map(xy), tip], tip, direction };
}
