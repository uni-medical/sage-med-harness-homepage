import type { RadarPoint } from "./radar";

/** Pointer movement (screen pixels) below which a press counts as a click, not a drag. */
export const DRAG_THRESHOLD = 4;

export function isDrag(start: RadarPoint, end: RadarPoint, threshold = DRAG_THRESHOLD): boolean {
  return Math.hypot(end.x - start.x, end.y - start.y) >= threshold;
}

/** Keep a dragged node inside the canvas, `margin` away from every edge. */
export function clampPoint(point: RadarPoint, bounds: { width: number; height: number }, margin: number): RadarPoint {
  const clamp = (value: number, max: number) => Math.min(max - margin, Math.max(margin, value));
  return { x: clamp(point.x, bounds.width), y: clamp(point.y, bounds.height) };
}

/** A copy of `positions` with `key` moved to `point`. */
export function withOverride(positions: ReadonlyMap<string, RadarPoint>, key: string, point: RadarPoint): ReadonlyMap<string, RadarPoint> {
  return new Map([...positions, [key, point]]);
}
