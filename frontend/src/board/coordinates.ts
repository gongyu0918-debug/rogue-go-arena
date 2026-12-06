import type { StoneColor } from "../contracts/protocol";

export const GTP_LETTERS = "ABCDEFGHJKLMNOPQRST";

export function toGoCoord(x: number, y: number, boardSize: number): string {
  const col = GTP_LETTERS[x] ?? "?";
  return `${col}${boardSize - y}`;
}

export function gtpToCoord(gtp: string, boardSize: number): { x: number; y: number } | null {
  const trimmed = gtp.trim().toUpperCase();
  if (!trimmed || trimmed === "PASS") return null;
  const x = GTP_LETTERS.indexOf(trimmed[0]);
  const rowNum = Number.parseInt(trimmed.slice(1), 10);
  if (x < 0 || Number.isNaN(rowNum)) return null;
  const y = boardSize - rowNum;
  if (x < 0 || y < 0 || x >= boardSize || y >= boardSize) return null;
  return { x, y };
}

export function stoneLabel(color: StoneColor): string {
  return color === "B" ? "●" : "○";
}
