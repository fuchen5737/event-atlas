export const POINTER_CLICK_THRESHOLD = 5;

export interface PointerMove {
  x: number;
  y: number;
  dx: number;
  dy: number;
  distance: number;
}

export interface PointerEnd {
  id: number;
  x: number;
  y: number;
  distance: number;
}

export class PointerTracker {
  private pointer: { id: number; x: number; y: number } | null = null;
  private distance = 0;

  start(id: number, x: number, y: number): void {
    this.pointer = { id, x, y };
    this.distance = 0;
  }

  move(id: number, x: number, y: number): PointerMove | null {
    if (!this.pointer || this.pointer.id !== id) return null;
    const dx = x - this.pointer.x;
    const dy = y - this.pointer.y;
    this.distance += Math.hypot(dx, dy);
    this.pointer = { id, x, y };
    return { x, y, dx, dy, distance: this.distance };
  }

  end(id: number, x: number, y: number): PointerEnd | null {
    if (!this.pointer || this.pointer.id !== id) return null;
    this.distance += Math.hypot(x - this.pointer.x, y - this.pointer.y);
    const result = { id, x, y, distance: this.distance };
    this.pointer = null;
    this.distance = 0;
    return result;
  }
}
