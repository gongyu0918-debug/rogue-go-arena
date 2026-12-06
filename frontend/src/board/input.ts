import { toGoCoord } from "./coordinates";
import { getMetrics } from "./metrics";

export interface BoardHit {
  x: number;
  y: number;
  coord: string;
}

export function nearestPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  boardSize: number,
  showCoords = true
): BoardHit | null {
  if (rect.width <= 0) return null;
  const metrics = getMetrics(rect.width, boardSize, showCoords);
  const relX = clientX - rect.left - metrics.pad;
  const relY = clientY - rect.top - metrics.pad;
  const x = Math.round(relX / metrics.cell);
  const y = Math.round(relY / metrics.cell);
  if (x < 0 || y < 0 || x >= boardSize || y >= boardSize) {
    return null;
  }
  const dist = Math.hypot(relX - x * metrics.cell, relY - y * metrics.cell);
  if (dist > metrics.cell * 0.65) {
    return null;
  }
  return { x, y, coord: toGoCoord(x, y, boardSize) };
}
