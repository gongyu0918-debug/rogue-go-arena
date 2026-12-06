export interface BoardMetrics {
  size: number;
  pad: number;
  cell: number;
}

export const MAX_CANVAS_CSS_SIZE = 780;
export const MIN_CANVAS_CSS_SIZE = 250;

export function getBoardCssSize(availWidth: number, availHeight?: number): number {
  const bound =
    typeof availHeight === "number" && availHeight > 0
      ? Math.min(availWidth, availHeight)
      : availWidth;
  return Math.floor(Math.min(MAX_CANVAS_CSS_SIZE, Math.max(MIN_CANVAS_CSS_SIZE, bound)));
}

export function getMetrics(cssSize: number, boardSize: number, showCoords = true): BoardMetrics {
  const ratio = showCoords ? 0.068 : 0.048;
  const pad = Math.max(showCoords ? 20 : 14, Math.round(cssSize * ratio));
  return {
    size: cssSize,
    pad,
    cell: (cssSize - pad * 2) / Math.max(1, boardSize - 1)
  };
}
