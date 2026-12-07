import { describe, expect, it } from "vitest";
import { DRAG_THRESHOLD, clampPoint, isDrag, withOverride } from "../src/lib/graphDrag";

describe("graph node dragging", () => {
  it("treats movement within the threshold as a click and beyond it as a drag", () => {
    const start = { x: 100, y: 100 };

    expect(isDrag(start, { x: 100 + DRAG_THRESHOLD - 1, y: 100 })).toBe(false);
    expect(isDrag(start, { x: 100, y: 100 })).toBe(false);
    expect(isDrag(start, { x: 100 + DRAG_THRESHOLD, y: 100 + DRAG_THRESHOLD })).toBe(true);
    expect(isDrag(start, { x: 103, y: 100 }, 2)).toBe(true);
  });

  it("keeps a dragged point inside the canvas with a margin", () => {
    const bounds = { width: 860, height: 600 };

    expect(clampPoint({ x: -50, y: 700 }, bounds, 20)).toEqual({ x: 20, y: 580 });
    expect(clampPoint({ x: 900, y: -1 }, bounds, 20)).toEqual({ x: 840, y: 20 });
    expect(clampPoint({ x: 300, y: 200 }, bounds, 20)).toEqual({ x: 300, y: 200 });
  });

  it("returns a new map with the override and leaves the original untouched", () => {
    const original: ReadonlyMap<string, { x: number; y: number }> = new Map([["a", { x: 1, y: 1 }]]);

    const next = withOverride(original, "b", { x: 5, y: 6 });
    const replaced = withOverride(next, "a", { x: 9, y: 9 });

    expect(original).toEqual(new Map([["a", { x: 1, y: 1 }]]));
    expect(next).not.toBe(original);
    expect(next.get("b")).toEqual({ x: 5, y: 6 });
    expect(replaced.get("a")).toEqual({ x: 9, y: 9 });
    expect(next.get("a")).toEqual({ x: 1, y: 1 });
  });
});
