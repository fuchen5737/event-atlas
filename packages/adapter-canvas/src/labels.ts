export interface LabelCandidate {
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
}

export interface PlacedLabel extends LabelCandidate {
  drawX: number;
  drawY: number;
  align: CanvasTextAlign;
}

function hits(x: number, y: number, width: number, height: number, used: number[][]): boolean {
  return used.some(([rx, ry, rw, rh]) => x < rx + rw && x + width > rx && y < ry + rh && y + height > ry);
}

export function layoutLabels(candidates: LabelCandidate[], reserved: number[][], maxLabels: number): PlacedLabel[] {
  const used = reserved.map((rect) => [...rect]);
  const placed: PlacedLabel[] = [];
  for (const label of candidates) {
    if (placed.length >= maxLabels) break;
    const right = { x: label.x + 7, y: label.y - label.height / 2, width: label.width, height: label.height };
    const left = { x: label.x - 7 - label.width, y: right.y, width: label.width, height: label.height };
    if (!hits(right.x, right.y, right.width, right.height, used)) {
      placed.push({ ...label, drawX: right.x, drawY: label.y, align: "left" });
      used.push([right.x, right.y, right.width, right.height]);
    } else if (!hits(left.x, left.y, left.width, left.height, used)) {
      placed.push({ ...label, drawX: left.x, drawY: label.y, align: "right" });
      used.push([left.x, left.y, left.width, left.height]);
    }
  }
  return placed;
}
