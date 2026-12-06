import type { BoardSize, StoneColor } from "../contracts/protocol";
import { gtpToCoord } from "../board/coordinates";

function getHandicapCoords(size: BoardSize, handicap: number): [number, number][] {
  if (handicap < 2) return [];
  const edge = size === 9 ? 2 : 3;
  const far = size - 1 - edge;
  const mid = Math.floor(size / 2);
  const tr: [number, number] = [far, edge];
  const bl: [number, number] = [edge, far];
  const br: [number, number] = [far, far];
  const tl: [number, number] = [edge, edge];
  const lm: [number, number] = [edge, mid];
  const rm: [number, number] = [far, mid];
  const tm: [number, number] = [mid, edge];
  const bm: [number, number] = [mid, far];
  const center: [number, number] = [mid, mid];
  const map: Record<number, [number, number][]> = {
    2: [tr, bl],
    3: [tr, bl, tl],
    4: [tr, bl, tl, br],
    5: [tr, bl, tl, br, center],
    6: [tr, bl, tl, br, lm, rm],
    7: [tr, bl, tl, br, lm, rm, center],
    8: [tr, bl, tl, br, lm, rm, tm, bm],
    9: [tr, bl, tl, br, lm, rm, tm, bm, center]
  };
  return map[handicap] ?? [];
}

function getGroup(board: number[][], sx: number, sy: number): [number, number][] {
  const size = board.length;
  const color = board[sy][sx];
  const visited = new Set<string>();
  const group: [number, number][] = [];
  const stack: [number, number][] = [[sx, sy]];
  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    const key = `${x},${y}`;
    if (visited.has(key)) continue;
    visited.add(key);
    group.push([x, y]);
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1]
    ]) {
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && board[ny][nx] === color && !visited.has(`${nx},${ny}`)) {
        stack.push([nx, ny]);
      }
    }
  }
  return group;
}

function hasLiberty(board: number[][], group: [number, number][]): boolean {
  const size = board.length;
  for (const [x, y] of group) {
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1]
    ]) {
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && board[ny][nx] === 0) return true;
    }
  }
  return false;
}

export function replayGoHistory(
  size: BoardSize,
  handicap: number,
  moves: [StoneColor, string][],
  upTo: number
): { board: number[][]; captures: { B: number; W: number }; lastMove: [StoneColor, string] | null } {
  const board = Array.from({ length: size }, () => Array.from({ length: size }, () => 0));
  const captures = { B: 0, W: 0 };
  if (handicap > 0 && moves.length >= handicap) {
    // Handicap stones are included at start of moves_list; fallback only if moves are empty
  } else {
    for (const [hx, hy] of getHandicapCoords(size, handicap)) {
      board[hy][hx] = 1;
    }
  }

  const limit = Math.max(0, Math.min(upTo, moves.length));
  let lastMove: [StoneColor, string] | null = null;
  for (let i = 0; i < limit; i += 1) {
    const [color, gtp] = moves[i];
    lastMove = [color, gtp];
    const coord = gtpToCoord(gtp, size);
    if (!coord) continue;
    const { x, y } = coord;
    const cv = color === "B" ? 1 : 2;
    const ov = 3 - cv;
    board[y][x] = cv;
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1]
    ]) {
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && board[ny][nx] === ov) {
        const grp = getGroup(board, nx, ny);
        if (!hasLiberty(board, grp)) {
          captures[color] += grp.length;
          for (const [gx, gy] of grp) board[gy][gx] = 0;
        }
      }
    }
  }
  return { board, captures, lastMove };
}
