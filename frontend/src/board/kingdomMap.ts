import type { BoardMetrics } from "./metrics";

interface Point {
  x: number;
  y: number;
}

interface KingdomRegion {
  side: 1 | -1; // 1 = Black, -1 = White
  cells: Point[];
  cellSet: Set<string>;
  seed: number;
}

interface Landmark {
  x: number;
  y: number;
  kind: "capital" | "town" | "port";
  side: 1 | -1;
}

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

function hash2d(x: number, y: number, salt = 0): number {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(salt + 1, 3266489917);
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Use KataGo's ownership map when available & non-trivial; otherwise derive a smooth
 * tactical influence + enclosed-eye field directly from the board state.
 */
export function resolveTerritoryField(
  board: number[][],
  boardSize: number,
  ownership: number[][]
): number[][] {
  if (ownership.length === boardSize) {
    let hasSignal = false;
    for (let y = 0; y < boardSize && !hasSignal; y += 1) {
      const row = ownership[y];
      if (!row || row.length !== boardSize) break;
      for (let x = 0; x < boardSize; x += 1) {
        if (Math.abs(row[x] ?? 0) > 0.08) {
          hasSignal = true;
          break;
        }
      }
    }
    if (hasSignal) {
      return ownership.map((row) => row.slice());
    }
  }

  const field = Array.from({ length: boardSize }, () => Array<number>(boardSize).fill(0));
  const radius = boardSize <= 9 ? 3 : 4;
  const stones: { x: number; y: number; side: number }[] = [];

  for (let y = 0; y < boardSize; y += 1) {
    for (let x = 0; x < boardSize; x += 1) {
      const v = board[y]?.[x] ?? 0;
      if (v === 1 || v === 2) {
        stones.push({ x, y, side: v === 1 ? 1 : -1 });
      }
    }
  }

  if (stones.length === 0) return field;

  for (let y = 0; y < boardSize; y += 1) {
    for (let x = 0; x < boardSize; x += 1) {
      const cell = board[y]?.[x] ?? 0;
      if (cell === 1) {
        field[y][x] = 0.92;
        continue;
      }
      if (cell === 2) {
        field[y][x] = -0.92;
        continue;
      }
      let pos = 0;
      let neg = 0;
      for (const s of stones) {
        const dx = Math.abs(s.x - x);
        const dy = Math.abs(s.y - y);
        if (dx > radius || dy > radius) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > radius * radius + 1) continue;
        const weight = 1 / (1 + d2 * 0.48);
        if (s.side > 0) pos += weight;
        else neg += weight;
      }
      const total = pos + neg;
      if (total > 0.14) {
        const diff = pos - neg;
        const dominance = Math.abs(diff) / (total + 0.35);
        const raw = Math.sign(diff) * Math.min(0.86, dominance * Math.min(1, total * 0.62));
        field[y][x] = raw;
      }
    }
  }

  // Flood-fill enclosed empty pockets so surrounded territory clearly turns into a kingdom
  const visited = Array.from({ length: boardSize }, () => Array<boolean>(boardSize).fill(false));
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  for (let sy = 0; sy < boardSize; sy += 1) {
    for (let sx = 0; sx < boardSize; sx += 1) {
      if ((board[sy]?.[sx] ?? 0) !== 0 || visited[sy][sx]) continue;
      const queue: Point[] = [{ x: sx, y: sy }];
      const pocket: Point[] = [];
      let touchesBlack = false;
      let touchesWhite = false;
      visited[sy][sx] = true;

      for (let i = 0; i < queue.length; i += 1) {
        const cur = queue[i];
        pocket.push(cur);
        for (const [dx, dy] of dirs) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= boardSize || ny >= boardSize) continue;
          const nv = board[ny]?.[nx] ?? 0;
          if (nv === 1) {
            touchesBlack = true;
          } else if (nv === 2) {
            touchesWhite = true;
          } else if (!visited[ny][nx]) {
            visited[ny][nx] = true;
            queue.push({ x: nx, y: ny });
          }
        }
      }

      if (touchesBlack !== touchesWhite && pocket.length <= boardSize * boardSize * 0.45) {
        const enclosedVal = touchesBlack ? 0.88 : -0.88;
        for (const pt of pocket) {
          field[pt.y][pt.x] = enclosedVal;
        }
      }
    }
  }

  return field;
}

export function isFrontierStone(
  board: number[][],
  field: number[][],
  x: number,
  y: number,
  boardSize: number
): boolean {
  const self = board[y]?.[x] ?? 0;
  if (self !== 1 && self !== 2) return false;
  const selfSign = self === 1 ? 1 : -1;
  const opp = self === 1 ? 2 : 1;

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= boardSize || ny >= boardSize) continue;
      if ((board[ny]?.[nx] ?? 0) === opp) return true;
      const nf = field[ny]?.[nx] ?? 0;
      if (nf * selfSign < 0.48) return true;
    }
  }
  return false;
}

function buildIslandPolygon(metrics: BoardMetrics): Point[] {
  const { size, pad, cell } = metrics;
  const left = Math.max(pad * 0.52, pad - cell * 0.4);
  const top = left;
  const right = size - left;
  const bottom = size - top;
  const amp = Math.min(cell * 0.14, Math.max(2.0, (pad - left) * 0.34));
  const corners = Math.max(7, Math.round(cell * 0.45));
  const perSide = 14;
  const pts: Point[] = [];

  const jitter = (t: number, phase: number) =>
    (Math.sin(t * Math.PI * 5 + phase) * 0.6 + Math.cos(t * Math.PI * 9 + phase * 1.7) * 0.4) * amp;

  // Top edge (left -> right)
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    const x = left + corners + (right - left - corners * 2) * t;
    const y = top + jitter(t, 0.8) * Math.sin(t * Math.PI);
    pts.push({ x, y });
  }
  // Right edge (top -> bottom)
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    const x = right + jitter(t, 2.3) * Math.sin(t * Math.PI);
    const y = top + corners + (bottom - top - corners * 2) * t;
    pts.push({ x, y });
  }
  // Bottom edge (right -> left)
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    const x = right - corners - (right - left - corners * 2) * t;
    const y = bottom + jitter(t, 4.1) * Math.sin(t * Math.PI);
    pts.push({ x, y });
  }
  // Left edge (bottom -> top)
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    const x = left + jitter(t, 5.7) * Math.sin(t * Math.PI);
    const y = bottom - corners - (bottom - top - corners * 2) * t;
    pts.push({ x, y });
  }

  return pts;
}

function traceClosedSmoothPath(ctx: CanvasRenderingContext2D, pts: Point[]): void {
  if (pts.length < 3) return;
  const last = pts[pts.length - 1];
  const first = pts[0];
  ctx.beginPath();
  ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i];
    const nxt = pts[(i + 1) % pts.length];
    const midX = (cur.x + nxt.x) * 0.5;
    const midY = (cur.y + nxt.y) * 0.5;
    ctx.quadraticCurveTo(cur.x, cur.y, midX, midY);
  }
  ctx.closePath();
}

export function drawKingdomOceanAndIsland(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics
): Point[] {
  const { size, pad } = metrics;
  const half = size * 0.5;

  // Deep-to-shallow nautical ocean fill
  const seaGrad = ctx.createRadialGradient(half, half, size * 0.24, half, half, size * 0.76);
  seaGrad.addColorStop(0, "#1f5a75");
  seaGrad.addColorStop(0.62, "#133a54");
  seaGrad.addColorStop(1, "#091d30");
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, size, size);

  // Faint compass rhumb lines in deep corners
  ctx.save();
  ctx.strokeStyle = "rgba(222, 188, 112, 0.11)";
  ctx.lineWidth = 0.8;
  const step = Math.max(24, size * 0.18);
  for (const [cx, cy] of [
    [pad * 0.4, pad * 0.4],
    [size - pad * 0.4, pad * 0.4],
    [pad * 0.4, size - pad * 0.4],
    [size - pad * 0.4, size - pad * 0.4]
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx - step, cy);
    ctx.lineTo(cx + step, cy);
    ctx.moveTo(cx, cy - step);
    ctx.lineTo(cx, cy + step);
    ctx.stroke();
  }
  ctx.restore();

  const islandPts = buildIslandPolygon(metrics);

  // Turquoise shallow reef & coastal surf contours around island
  ctx.save();
  traceClosedSmoothPath(ctx, islandPts);
  ctx.strokeStyle = "rgba(92, 198, 214, 0.18)";
  ctx.lineWidth = Math.max(8, pad * 0.44);
  ctx.stroke();

  ctx.strokeStyle = "rgba(130, 216, 224, 0.26)";
  ctx.lineWidth = Math.max(4, pad * 0.2);
  ctx.stroke();

  // Island drop shadow into sea
  ctx.shadowColor = "rgba(4, 14, 24, 0.55)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;

  // Warm parchment-highland landmass
  const landGrad = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
  landGrad.addColorStop(0, "#dacaa0");
  landGrad.addColorStop(0.5, "#cdb889");
  landGrad.addColorStop(1, "#bda572");
  ctx.fillStyle = landGrad;
  traceClosedSmoothPath(ctx, islandPts);
  ctx.fill();
  ctx.restore();

  // Crisp sandy shoreline rim
  ctx.save();
  traceClosedSmoothPath(ctx, islandPts);
  ctx.strokeStyle = "rgba(248, 232, 184, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  return islandPts;
}

function extractRegions(field: number[][], boardSize: number): KingdomRegion[] {
  const visited = Array.from({ length: boardSize }, () => Array<boolean>(boardSize).fill(false));
  const regions: KingdomRegion[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let sy = 0; sy < boardSize; sy += 1) {
    for (let sx = 0; sx < boardSize; sx += 1) {
      if (visited[sy][sx]) continue;
      const val = field[sy]?.[sx] ?? 0;
      if (Math.abs(val) < 0.34) continue;
      const side: 1 | -1 = val > 0 ? 1 : -1;
      const queue: Point[] = [{ x: sx, y: sy }];
      const cells: Point[] = [];
      const cellSet = new Set<string>();
      visited[sy][sx] = true;
      let seed = 0;

      for (let i = 0; i < queue.length; i += 1) {
        const cur = queue[i];
        cells.push(cur);
        cellSet.add(keyOf(cur.x, cur.y));
        seed = (seed * 31 + cur.x * 7 + cur.y * 13) | 0;
        for (const [dx, dy] of dirs) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= boardSize || ny >= boardSize) continue;
          if (visited[ny][nx]) continue;
          const nv = field[ny]?.[nx] ?? 0;
          if ((side === 1 && nv >= 0.34) || (side === -1 && nv <= -0.34)) {
            visited[ny][nx] = true;
            queue.push({ x: nx, y: ny });
          }
        }
      }

      regions.push({ side, cells, cellSet, seed });
    }
  }
  return regions;
}

function drawMicroTerrain(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cell: number,
  side: 1 | -1
): void {
  ctx.save();
  if (side === 1) {
    // Tiny cartographic pine cluster
    const h = cell * 0.24;
    const w = cell * 0.14;
    ctx.fillStyle = "rgba(22, 48, 40, 0.36)";
    for (const ox of [-w * 0.7, w * 0.7]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy - h * 0.55);
      ctx.lineTo(cx + ox - w * 0.75, cy + h * 0.45);
      ctx.lineTo(cx + ox + w * 0.75, cy + h * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Gentle sunlit hill contour arc
    ctx.strokeStyle = "rgba(138, 114, 72, 0.32)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy + cell * 0.14, cell * 0.22, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();
}

function pickLandmarksForRegion(
  region: KingdomRegion,
  board: number[][],
  boardSize: number
): Landmark[] {
  const area = region.cells.length;
  const landmarks: Landmark[] = [];
  const usedKeys = new Set<string>();
  const farFromLandmarks = (x: number, y: number, minDist: number) =>
    landmarks.every((lm) => Math.hypot(lm.x - x, lm.y - y) >= minDist);

  // 1. Coastal Ports (near board perimeter)
  if (area >= 4) {
    const coastal = region.cells
      .filter((pt) => pt.x === 0 || pt.y === 0 || pt.x === boardSize - 1 || pt.y === boardSize - 1)
      .sort((a, b) => {
        const ae = (board[a.y]?.[a.x] ?? 0) === 0 ? 0 : 1;
        const be = (board[b.y]?.[b.x] ?? 0) === 0 ? 0 : 1;
        if (ae !== be) return ae - be;
        return hash2d(b.x, b.y, region.seed + 19) - hash2d(a.x, a.y, region.seed + 19);
      });

    const maxPorts = area >= 18 ? 2 : 1;
    for (const pt of coastal) {
      if (landmarks.length >= maxPorts) break;
      if (!farFromLandmarks(pt.x, pt.y, 4)) continue;
      landmarks.push({ x: pt.x, y: pt.y, kind: "port", side: region.side });
      usedKeys.add(keyOf(pt.x, pt.y));
    }
  }

  // 2. Capital & Towns in interior empty cells
  const minCityArea = boardSize <= 9 ? 5 : 6;
  if (area >= minCityArea) {
    const emptyCells = region.cells.filter((pt) => (board[pt.y]?.[pt.x] ?? 0) === 0);
    const interiorFirst = emptyCells.slice().sort((a, b) => {
      const scoreCell = (p: Point) => {
        let sameCount = 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]) {
          if (region.cellSet.has(keyOf(p.x + dx, p.y + dy))) sameCount += 1;
        }
        return sameCount + hash2d(p.x, p.y, region.seed + 71) * 0.85;
      };
      return scoreCell(b) - scoreCell(a);
    });

    const desiredCities = Math.min(4, 1 + Math.floor((area - minCityArea) / (boardSize <= 9 ? 7 : 10)));
    let citiesAdded = 0;
    for (const pt of interiorFirst) {
      if (citiesAdded >= desiredCities) break;
      if (usedKeys.has(keyOf(pt.x, pt.y))) continue;
      if (!farFromLandmarks(pt.x, pt.y, boardSize <= 9 ? 2.4 : 3.2)) continue;
      landmarks.push({
        x: pt.x,
        y: pt.y,
        kind: citiesAdded === 0 ? "capital" : "town",
        side: region.side
      });
      usedKeys.add(keyOf(pt.x, pt.y));
      citiesAdded += 1;
    }
  }

  return landmarks;
}

function findRegionPath(region: KingdomRegion, start: Point, goal: Point): Point[] {
  if (start.x === goal.x && start.y === goal.y) return [start];
  const prev = new Map<string, Point | null>();
  const queue: Point[] = [start];
  const startKey = keyOf(start.x, start.y);
  const goalKey = keyOf(goal.x, goal.y);
  prev.set(startKey, null);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (let i = 0; i < queue.length; i += 1) {
    const cur = queue[i];
    if (cur.x === goal.x && cur.y === goal.y) break;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = keyOf(nx, ny);
      if (!region.cellSet.has(nk) || prev.has(nk)) continue;
      prev.set(nk, cur);
      queue.push({ x: nx, y: ny });
    }
  }

  if (!prev.has(goalKey)) return [start, goal];
  const path: Point[] = [];
  let cur: Point | null = goal;
  while (cur) {
    path.push(cur);
    cur = prev.get(keyOf(cur.x, cur.y)) ?? null;
  }
  path.reverse();
  return path;
}

function drawRoadPath(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  metrics: BoardMetrics
): void {
  if (pts.length < 2) return;
  const { pad, cell } = metrics;
  const screenPts = pts.map((p) => ({ x: pad + p.x * cell, y: pad + p.y * cell }));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 1; i < screenPts.length - 1; i += 1) {
    const mx = (screenPts[i].x + screenPts[i + 1].x) * 0.5;
    const my = (screenPts[i].y + screenPts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(screenPts[i].x, screenPts[i].y, mx, my);
  }
  const last = screenPts[screenPts.length - 1];
  ctx.lineTo(last.x, last.y);

  // Warm stone-cobble road outer shoulder
  ctx.strokeStyle = "rgba(232, 206, 152, 0.72)";
  ctx.lineWidth = Math.max(3, cell * 0.14);
  ctx.stroke();

  // Inner cartographic trail dash
  ctx.setLineDash([Math.max(2, cell * 0.14), Math.max(2, cell * 0.12)]);
  ctx.strokeStyle = "rgba(104, 72, 36, 0.68)";
  ctx.lineWidth = Math.max(1.2, cell * 0.055);
  ctx.stroke();
  ctx.restore();
}

function drawPortIcon(
  ctx: CanvasRenderingContext2D,
  lm: Landmark,
  metrics: BoardMetrics,
  boardSize: number
): void {
  const { pad, cell } = metrics;
  const cx = pad + lm.x * cell;
  const cy = pad + lm.y * cell;

  // Outward vector toward the surrounding ocean border
  let dx = 0;
  let dy = 0;
  if (lm.x === 0) dx = -1;
  else if (lm.x === boardSize - 1) dx = 1;
  if (lm.y === 0) dy = -1;
  else if (lm.y === boardSize - 1) dy = 1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const pierLen = Math.min(pad * 0.52, cell * 0.85);
  const tipX = cx + ux * pierLen;
  const tipY = cy + uy * pierLen;

  ctx.save();
  // Wooden pier extending into sea
  ctx.strokeStyle = "#6e4724";
  ctx.lineWidth = Math.max(3, cell * 0.15);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx + ux * cell * 0.12, cy + uy * cell * 0.12);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Pier cross planks
  ctx.strokeStyle = "#d9b478";
  ctx.lineWidth = 1.1;
  for (const t of [0.4, 0.7, 0.95]) {
    const bx = cx + ux * pierLen * t;
    const by = cy + uy * pierLen * t;
    const hw = Math.max(2.2, cell * 0.11);
    ctx.beginPath();
    ctx.moveTo(bx - px * hw, by - py * hw);
    ctx.lineTo(bx + px * hw, by + py * hw);
    ctx.stroke();
  }

  // Tiny moored sailboat off the pier
  const boatX = tipX + px * cell * 0.24 + ux * cell * 0.14;
  const boatY = tipY + py * cell * 0.24 + uy * cell * 0.14;
  const s = Math.max(3.2, cell * 0.18);
  ctx.fillStyle = "#5c3b1e";
  ctx.beginPath();
  ctx.moveTo(boatX - s * 0.8, boatY);
  ctx.lineTo(boatX + s * 0.8, boatY);
  ctx.lineTo(boatX + s * 0.45, boatY + s * 0.42);
  ctx.lineTo(boatX - s * 0.45, boatY + s * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lm.side === 1 ? "#f3d488" : "#f8fafc";
  ctx.beginPath();
  ctx.moveTo(boatX, boatY - s * 1.15);
  ctx.lineTo(boatX + s * 0.72, boatY - s * 0.08);
  ctx.lineTo(boatX, boatY - s * 0.08);
  ctx.closePath();
  ctx.fill();

  // Harbor beacon house on shore
  const houseR = Math.max(2.6, cell * 0.14);
  ctx.fillStyle = lm.side === 1 ? "#2b323d" : "#ede6d6";
  ctx.strokeStyle = lm.side === 1 ? "#d4af37" : "#4a77b5";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.rect(cx - houseR, cy - houseR * 0.7, houseR * 2, houseR * 1.4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCityIcon(
  ctx: CanvasRenderingContext2D,
  lm: Landmark,
  metrics: BoardMetrics
): void {
  const { pad, cell } = metrics;
  const cx = pad + lm.x * cell;
  const cy = pad + lm.y * cell;
  const r = lm.kind === "capital" ? Math.max(5.5, cell * 0.34) : Math.max(4, cell * 0.24);
  const isBlack = lm.side === 1;

  ctx.save();
  // Soft base shadow
  ctx.fillStyle = "rgba(10, 14, 18, 0.28)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.56, r * 0.95, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  if (lm.kind === "capital") {
    // Base castle keep
    ctx.fillStyle = isBlack ? "#27313d" : "#f5efe0";
    ctx.strokeStyle = isBlack ? "#e4be62" : "#3f6ca8";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.rect(cx - r * 0.68, cy - r * 0.22, r * 1.36, r * 0.78);
    ctx.fill();
    ctx.stroke();

    // Central citadel spire
    ctx.fillStyle = isBlack ? "#1e2631" : "#fffcf2";
    ctx.beginPath();
    ctx.rect(cx - r * 0.34, cy - r * 0.76, r * 0.68, r * 0.76);
    ctx.fill();
    ctx.stroke();

    // Spire roof & pennant
    ctx.fillStyle = isBlack ? "#b9382c" : "#3b6eb5";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.16);
    ctx.lineTo(cx - r * 0.44, cy - r * 0.72);
    ctx.lineTo(cx + r * 0.44, cy - r * 0.72);
    ctx.closePath();
    ctx.fill();

    // Glowing lantern windows
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(cx - r * 0.14, cy - r * 0.46, r * 0.28, r * 0.22);
    ctx.fillRect(cx - r * 0.48, cy + r * 0.08, r * 0.2, r * 0.2);
    ctx.fillRect(cx + r * 0.28, cy + r * 0.08, r * 0.2, r * 0.2);
  } else {
    // Town gable houses
    ctx.fillStyle = isBlack ? "#323c48" : "#f5efe2";
    ctx.strokeStyle = isBlack ? "#d4af37" : "#4b74aa";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(cx - r * 0.56, cy - r * 0.12, r * 1.12, r * 0.64);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isBlack ? "#8d3428" : "#5682ba";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.65);
    ctx.lineTo(cx - r * 0.7, cy - r * 0.1);
    ctx.lineTo(cx + r * 0.7, cy - r * 0.1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function traceRegionBoundaryLoops(
  cellSet: Set<string>,
  cells: Point[],
  metrics: BoardMetrics
): Point[][] {
  interface HalfEdge {
    sx: number;
    sy: number;
    ex: number;
    ey: number;
    dx: number;
    dy: number;
    used: boolean;
  }

  const edges: HalfEdge[] = [];
  const byStart = new Map<string, HalfEdge[]>();
  const addEdge = (sx: number, sy: number, ex: number, ey: number) => {
    const edge: HalfEdge = { sx, sy, ex, ey, dx: ex - sx, dy: ey - sy, used: false };
    edges.push(edge);
    const k = keyOf(sx, sy);
    const bucket = byStart.get(k);
    if (bucket) bucket.push(edge);
    else byStart.set(k, [edge]);
  };

  for (const pt of cells) {
    if (!cellSet.has(keyOf(pt.x, pt.y - 1))) addEdge(pt.x, pt.y, pt.x + 1, pt.y);
    if (!cellSet.has(keyOf(pt.x + 1, pt.y))) addEdge(pt.x + 1, pt.y, pt.x + 1, pt.y + 1);
    if (!cellSet.has(keyOf(pt.x, pt.y + 1))) addEdge(pt.x + 1, pt.y + 1, pt.x, pt.y + 1);
    if (!cellSet.has(keyOf(pt.x - 1, pt.y))) addEdge(pt.x, pt.y + 1, pt.x, pt.y);
  }

  const { pad, cell } = metrics;
  const loops: Point[][] = [];

  for (const startEdge of edges) {
    if (startEdge.used) continue;
    const gridLoop: Point[] = [];
    let cur: HalfEdge | undefined = startEdge;
    let safety = 0;

    while (cur && !cur.used && safety <= edges.length + 2) {
      cur.used = true;
      gridLoop.push({ x: cur.sx, y: cur.sy });
      const candidates: HalfEdge[] = (byStart.get(keyOf(cur.ex, cur.ey)) ?? []).filter(
        (e: HalfEdge) => !e.used
      );
      if (candidates.length === 0) break;
      const curDx: number = cur.dx;
      const curDy: number = cur.dy;
      let nextEdge: HalfEdge | undefined;
      if (candidates.length === 1) {
        nextEdge = candidates[0];
      } else {
        // Turn tightly clockwise (right-most) so X-touching corners never cross
        const rightDx = -curDy;
        const rightDy = curDx;
        nextEdge =
          candidates.find((e) => e.dx === rightDx && e.dy === rightDy) ??
          candidates.find((e) => e.dx === curDx && e.dy === curDy) ??
          candidates[0];
      }
      cur = nextEdge;
      safety += 1;
    }

    if (gridLoop.length >= 4) {
      const screenLoop = gridLoop.map((v) => ({
        x: pad + (v.x - 0.5) * cell,
        y: pad + (v.y - 0.5) * cell
      }));
      loops.push(screenLoop);
    }
  }

  return loops;
}

export function drawKingdomTerritoriesAndLandmarks(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  board: number[][],
  field: number[][],
  boardSize: number,
  islandPts: Point[]
): KingdomRegion[] {
  const { pad, cell } = metrics;
  const regions = extractRegions(field, boardSize);

  ctx.save();
  traceClosedSmoothPath(ctx, islandPts);
  ctx.clip();

  // 1. Kingdom biome fills & smooth organic frontier outlines
  for (const reg of regions) {
    const isBlack = reg.side === 1;
    if (reg.cells.length === 1) {
      // Single isolated influence dot: subtle circular ground aura (no grid box)
      const pt = reg.cells[0];
      const cx = pad + pt.x * cell;
      const cy = pad + pt.y * cell;
      const auraR = cell * 0.54;
      const g = ctx.createRadialGradient(cx, cy, auraR * 0.15, cx, cy, auraR);
      g.addColorStop(0, isBlack ? "rgba(32, 62, 54, 0.3)" : "rgba(248, 243, 224, 0.38)");
      g.addColorStop(1, isBlack ? "rgba(32, 62, 54, 0)" : "rgba(248, 243, 224, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const loops = traceRegionBoundaryLoops(reg.cellSet, reg.cells, metrics);
    for (const loop of loops) {
      traceClosedSmoothPath(ctx, loop);
      ctx.fillStyle = isBlack ? "rgba(32, 62, 54, 0.45)" : "rgba(248, 243, 224, 0.54)";
      ctx.fill();

      ctx.strokeStyle = isBlack ? "rgba(222, 180, 82, 0.85)" : "rgba(74, 122, 192, 0.78)";
      ctx.lineWidth = Math.max(1.5, cell * 0.08);
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }
  ctx.restore();

  return regions;
}

export function drawKingdomFeaturesOverGrid(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  board: number[][],
  boardSize: number,
  regions: KingdomRegion[]
): void {
  const { pad, cell } = metrics;
  const allLandmarks: { region: KingdomRegion; list: Landmark[] }[] = [];
  const landmarkKeys = new Set<string>();

  for (const region of regions) {
    const list = pickLandmarksForRegion(region, board, boardSize);
    for (const lm of list) {
      landmarkKeys.add(keyOf(lm.x, lm.y));
    }
    allLandmarks.push({ region, list });
  }

  // Subtle scattered pines / hill contour accents in larger clearings
  for (const region of regions) {
    if (region.cells.length < 7) continue;
    for (const pt of region.cells) {
      if ((board[pt.y]?.[pt.x] ?? 0) !== 0) continue;
      if (landmarkKeys.has(keyOf(pt.x, pt.y))) continue;
      if (hash2d(pt.x, pt.y, region.seed + 311) < 0.16) {
        drawMicroTerrain(ctx, pad + pt.x * cell, pad + pt.y * cell, cell, region.side);
      }
    }
  }

  // Connecting Roads (Prim MST inside each region)
  for (const { region, list } of allLandmarks) {
    if (list.length < 2) continue;
    const connected = [0];
    const remaining = new Set(list.map((_, i) => i).filter((i) => i !== 0));
    while (remaining.size > 0) {
      let bestU = 0;
      let bestV = 0;
      let bestDist = Infinity;
      for (const u of connected) {
        for (const v of remaining) {
          const d = Math.hypot(list[u].x - list[v].x, list[u].y - list[v].y);
          if (d < bestDist) {
            bestDist = d;
            bestU = u;
            bestV = v;
          }
        }
      }
      remaining.delete(bestV);
      connected.push(bestV);
      const path = findRegionPath(region, list[bestU], list[bestV]);
      drawRoadPath(ctx, path, metrics);
    }
  }

  // Ports & Cities rendered above roads
  for (const { list } of allLandmarks) {
    for (const lm of list) {
      if (lm.kind === "port") {
        drawPortIcon(ctx, lm, metrics, boardSize);
      } else {
        drawCityIcon(ctx, lm, metrics);
      }
    }
  }
}

export function drawKingdomFrontierWalls(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  board: number[][],
  field: number[][],
  boardSize: number
): void {
  const { pad, cell } = metrics;
  const frontierFlag = Array.from({ length: boardSize }, (_, y) =>
    Array.from({ length: boardSize }, (__, x) => isFrontierStone(board, field, x, y, boardSize))
  );

  ctx.save();
  ctx.lineCap = "round";
  for (let y = 0; y < boardSize; y += 1) {
    for (let x = 0; x < boardSize; x += 1) {
      if (!frontierFlag[y][x]) continue;
      const v = board[y]?.[x] ?? 0;
      const cx = pad + x * cell;
      const cy = pad + y * cell;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1]
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= boardSize || ny >= boardSize) continue;
        if (!frontierFlag[ny][nx] || (board[ny]?.[nx] ?? 0) !== v) continue;
        ctx.strokeStyle = v === 1 ? "rgba(218, 178, 86, 0.7)" : "rgba(92, 146, 212, 0.72)";
        ctx.lineWidth = Math.max(2.6, cell * 0.14);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(pad + nx * cell, pad + ny * cell);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
