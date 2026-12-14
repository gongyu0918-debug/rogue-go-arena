import type { BoardTheme, TargetingMode } from "../contracts/protocol";
import type { BoardMetrics } from "./metrics";

export type ZoneKind = "blackhole" | "golden_corner" | "fog" | "seal" | "generic";

export interface ZoneDrawOptions {
  board: number[][];
  boardSize: number;
  theme: BoardTheme;
  owner: "player" | "ai";
}

interface Pt2 {
  x: number;
  y: number;
}

export function resolveZoneKind(cards: readonly (string | null | undefined)[]): ZoneKind {
  const active = new Set(cards.filter((c): c is string => Boolean(c)));
  if (active.has("seal")) return "seal";
  if (active.has("fog")) return "fog";
  if (active.has("blackhole")) return "blackhole";
  if (active.has("golden_corner")) return "golden_corner";
  return "generic";
}

function dedupePoints(points: [number, number][], boardSize: number): [number, number][] {
  const seen = new Set<string>();
  const clean: [number, number][] = [];
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x >= boardSize || y >= boardSize) continue;
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push([x, y]);
  }
  return clean;
}

export function clusterPoints(points: [number, number][]): [number, number][][] {
  if (points.length === 0) return [];
  const remaining = new Map<string, [number, number]>();
  for (const [x, y] of points) {
    remaining.set(`${x},${y}`, [x, y]);
  }
  const clusters: [number, number][][] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  while (remaining.size > 0) {
    const firstEntry = remaining.entries().next().value as [string, [number, number]];
    remaining.delete(firstEntry[0]);
    const queue: [number, number][] = [firstEntry[1]];
    const cluster: [number, number][] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      cluster.push(cur);
      for (const [dx, dy] of dirs) {
        const key = `${cur[0] + dx},${cur[1] + dy}`;
        const neighbor = remaining.get(key);
        if (neighbor) {
          remaining.delete(key);
          queue.push(neighbor);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

interface DirectedEdge {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  used: boolean;
}

function simplifyCollinear(loop: [number, number][]): [number, number][] {
  if (loop.length < 3) return loop;
  let pts = loop.slice();
  let changed = true;
  while (changed && pts.length >= 3) {
    changed = false;
    const next: [number, number][] = [];
    const n = pts.length;
    for (let i = 0; i < n; i += 1) {
      const a = pts[(i - 1 + n) % n];
      const b = pts[i];
      const c = pts[(i + 1) % n];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cross === 0) {
        changed = true;
      } else {
        next.push(b);
      }
    }
    pts = next;
  }
  return pts;
}

/**
 * Build closed orthogonal outer/hole loops in integer half-grid coordinates
 * where grid cell (x, y) occupies [2x - 1, 2x + 1] x [2y - 1, 2y + 1].
 */
export function buildZoneLoops(points: [number, number][]): [number, number][][] {
  if (points.length === 0) return [];
  const occupied = new Set(points.map(([x, y]) => `${x},${y}`));
  const edges: DirectedEdge[] = [];

  for (const [px, py] of points) {
    const x0 = 2 * px - 1;
    const x1 = 2 * px + 1;
    const y0 = 2 * py - 1;
    const y1 = 2 * py + 1;

    if (!occupied.has(`${px},${py - 1}`)) {
      edges.push({ sx: x0, sy: y0, ex: x1, ey: y0, used: false });
    }
    if (!occupied.has(`${px + 1},${py}`)) {
      edges.push({ sx: x1, sy: y0, ex: x1, ey: y1, used: false });
    }
    if (!occupied.has(`${px},${py + 1}`)) {
      edges.push({ sx: x1, sy: y1, ex: x0, ey: y1, used: false });
    }
    if (!occupied.has(`${px - 1},${py}`)) {
      edges.push({ sx: x0, sy: y1, ex: x0, ey: y0, used: false });
    }
  }

  const byStart = new Map<string, DirectedEdge[]>();
  for (const e of edges) {
    const key = `${e.sx},${e.sy}`;
    const list = byStart.get(key) ?? [];
    list.push(e);
    byStart.set(key, list);
  }

  const loops: [number, number][][] = [];
  const maxSteps = edges.length + 8;

  for (const startEdge of edges) {
    if (startEdge.used) continue;
    startEdge.used = true;
    const loop: [number, number][] = [[startEdge.sx, startEdge.sy]];
    let cur = startEdge;
    let steps = 0;

    while (steps < maxSteps) {
      steps += 1;
      if (cur.ex === startEdge.sx && cur.ey === startEdge.sy) {
        break;
      }
      loop.push([cur.ex, cur.ey]);
      const candidates = (byStart.get(`${cur.ex},${cur.ey}`) ?? []).filter((c) => !c.used);
      if (candidates.length === 0) break;

      let chosen = candidates[0];
      if (candidates.length > 1) {
        const inDx = Math.sign(cur.ex - cur.sx);
        const inDy = Math.sign(cur.ey - cur.sy);
        chosen = candidates.slice().sort((a, b) => {
          const score = (e: DirectedEdge) => {
            const outDx = Math.sign(e.ex - e.sx);
            const outDy = Math.sign(e.ey - e.sy);
            const cross = inDx * outDy - inDy * outDx;
            const dot = inDx * outDx + inDy * outDy;
            if (cross > 0) return 0; // Right turn keeps interior cell boundary cohesive
            if (cross === 0 && dot > 0) return 1; // Straight
            if (cross < 0) return 2; // Left turn
            return 3;
          };
          return score(a) - score(b);
        })[0];
      }

      chosen.used = true;
      cur = chosen;
    }

    const simplified = simplifyCollinear(loop);
    if (simplified.length >= 3) {
      loops.push(simplified);
    }
  }

  return loops;
}

export function halfGridToCanvas(
  hx: number,
  hy: number,
  metrics: BoardMetrics,
  boardSize: number
): Pt2 {
  const { pad, cell } = metrics;
  const maxHalf = 2 * (boardSize - 1);
  const edgeExtent = Math.min(0.45 * cell, pad * 0.34);

  const mapAxis = (h: number): number => {
    if (h < 0) {
      return pad - edgeExtent;
    }
    if (h > maxHalf) {
      return pad + (boardSize - 1) * cell + edgeExtent;
    }
    return pad + (h * 0.5) * cell;
  };

  return { x: mapAxis(hx), y: mapAxis(hy) };
}

export function traceRoundedPolygon(
  ctx: CanvasRenderingContext2D,
  pts: Pt2[],
  cornerRadius: number
): void {
  const n = pts.length;
  if (n < 3) return;

  for (let i = 0; i < n; i += 1) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    const r = Math.min(cornerRadius, len1 * 0.42, len2 * 0.42);
    const pStart =
      len1 > 0.001
        ? { x: curr.x + (v1x / len1) * r, y: curr.y + (v1y / len1) * r }
        : curr;
    const pEnd =
      len2 > 0.001
        ? { x: curr.x + (v2x / len2) * r, y: curr.y + (v2y / len2) * r }
        : curr;

    if (i === 0) {
      ctx.moveTo(pStart.x, pStart.y);
    } else {
      ctx.lineTo(pStart.x, pStart.y);
    }
    if (r > 0.5) {
      ctx.quadraticCurveTo(curr.x, curr.y, pEnd.x, pEnd.y);
    }
  }
  ctx.closePath();
}

function traceAllLoops(
  ctx: CanvasRenderingContext2D,
  loops: [number, number][][],
  metrics: BoardMetrics,
  boardSize: number,
  cornerRadius: number
): void {
  ctx.beginPath();
  for (const loop of loops) {
    const canvasPts = loop.map(([hx, hy]) => halfGridToCanvas(hx, hy, metrics, boardSize));
    traceRoundedPolygon(ctx, canvasPts, cornerRadius);
  }
}

function centroidOfPoints(points: [number, number][]): [number, number] {
  let sx = 0;
  let sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  return [sx / Math.max(1, points.length), sy / Math.max(1, points.length)];
}

function drawDiamondPip(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
}

function drawBlackholeCluster(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  cluster: [number, number][],
  opts: ZoneDrawOptions
): void {
  const { pad, cell } = metrics;
  const { board, boardSize, theme, owner } = opts;
  const isDark = theme === "walnut";
  const isAi = owner === "ai";
  const loops = buildZoneLoops(cluster);
  if (loops.length === 0) return;

  const [gx, gy] = centroidOfPoints(cluster);
  const cx = pad + gx * cell;
  const cy = pad + gy * cell;
  const rx = Math.round(gx);
  const ry = Math.round(gy);
  const maxSpread = cluster.reduce(
    (best, [x, y]) => Math.max(best, Math.hypot((x - gx) * cell, (y - gy) * cell)),
    cell
  );
  const fieldR = maxSpread + cell * 0.65;

  const palette = isAi
    ? {
        core: "rgba(32, 8, 28, 0.30)",
        mid: "rgba(128, 34, 118, 0.16)",
        edge: "rgba(190, 56, 138, 0.05)",
        rim: isDark ? "rgba(244, 114, 182, 0.65)" : "rgba(162, 28, 92, 0.56)",
        arc: isDark ? "rgba(249, 168, 212, 0.34)" : "rgba(157, 23, 77, 0.28)",
        glow: "rgba(219, 39, 119, 0.20)",
        pip: isDark ? "rgba(244, 114, 182, 0.72)" : "rgba(157, 23, 77, 0.62)"
      }
    : {
        core: isDark ? "rgba(8, 14, 34, 0.36)" : "rgba(18, 16, 46, 0.25)",
        mid: isDark ? "rgba(44, 72, 162, 0.20)" : "rgba(58, 48, 148, 0.14)",
        edge: isDark ? "rgba(56, 189, 248, 0.06)" : "rgba(79, 70, 229, 0.04)",
        rim: isDark ? "rgba(125, 211, 252, 0.64)" : "rgba(76, 62, 186, 0.58)",
        arc: isDark ? "rgba(165, 180, 252, 0.32)" : "rgba(67, 56, 202, 0.26)",
        glow: isDark ? "rgba(96, 165, 250, 0.22)" : "rgba(99, 102, 241, 0.18)",
        pip: isDark ? "rgba(165, 220, 255, 0.72)" : "rgba(67, 56, 202, 0.64)"
      };

  ctx.save();
  traceAllLoops(ctx, loops, metrics, boardSize, cell * 0.24);
  ctx.save();
  ctx.clip();

  const grad = ctx.createRadialGradient(cx, cy, cell * 0.12, cx, cy, fieldR);
  grad.addColorStop(0, palette.core);
  grad.addColorStop(0.55, palette.mid);
  grad.addColorStop(1, palette.edge);
  ctx.fillStyle = grad;
  ctx.fillRect(cx - fieldR, cy - fieldR, fieldR * 2, fieldR * 2);

  // Subtle concentric accretion arcs inside the well
  const radii = [cell * 0.78, cell * 1.38, cell * 1.95];
  radii.forEach((r, idx) => {
    ctx.strokeStyle = palette.arc;
    ctx.lineWidth = idx === 0 ? 1.3 : 1.0;
    const baseAngle = idx * 1.15 + 0.35;
    ctx.beginPath();
    ctx.arc(cx, cy, r, baseAngle, baseAngle + Math.PI * 0.62);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, baseAngle + Math.PI, baseAngle + Math.PI * 1.62);
    ctx.stroke();
  });

  ctx.restore();

  // Outer silhouette glow + crisp rim
  traceAllLoops(ctx, loops, metrics, boardSize, cell * 0.24);
  ctx.strokeStyle = palette.glow;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Event-horizon center ring (only when center intersection is empty)
  if (cluster.length >= 4 && board[ry]?.[rx] === 0) {
    const coreR = Math.max(4, cell * 0.25);
    const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
    coreGrad.addColorStop(0, "rgba(10, 10, 20, 0.72)");
    coreGrad.addColorStop(0.72, "rgba(22, 18, 42, 0.56)");
    coreGrad.addColorStop(1, "rgba(22, 18, 42, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 0.92, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Tiny quiet anchor pips on remaining empty points
  ctx.fillStyle = palette.pip;
  const pipR = Math.max(1.8, cell * 0.105);
  for (const [px, py] of cluster) {
    if (board[py]?.[px] !== 0) continue;
    if (cluster.length >= 4 && px === rx && py === ry) continue;
    drawDiamondPip(ctx, pad + px * cell, pad + py * cell, pipR);
    ctx.fill();
  }

  ctx.restore();
}

function drawGoldenCornerCluster(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  cluster: [number, number][],
  opts: ZoneDrawOptions
): void {
  const { pad, cell } = metrics;
  const { board, boardSize, theme, owner } = opts;
  const isDark = theme === "walnut";
  const isAi = owner === "ai";
  const loops = buildZoneLoops(cluster);
  if (loops.length === 0) return;

  let minX = boardSize;
  let maxX = -1;
  let minY = boardSize;
  let maxY = -1;
  for (const [x, y] of cluster) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const nearLeft = minX <= boardSize - 1 - maxX;
  const nearTop = minY <= boardSize - 1 - maxY;
  const anchorHx = nearLeft ? minX * 2 - 1 : maxX * 2 + 1;
  const anchorHy = nearTop ? minY * 2 - 1 : maxY * 2 + 1;
  const innerHx = nearLeft ? maxX * 2 + 1 : minX * 2 - 1;
  const innerHy = nearTop ? maxY * 2 + 1 : minY * 2 - 1;

  const anchorPt = halfGridToCanvas(anchorHx, anchorHy, metrics, boardSize);
  const innerPt = halfGridToCanvas(innerHx, innerHy, metrics, boardSize);
  const diagLen = Math.max(cell * 2, Math.hypot(innerPt.x - anchorPt.x, innerPt.y - anchorPt.y));

  const palette = isAi
    ? {
        grad0: isDark ? "rgba(244, 114, 182, 0.22)" : "rgba(190, 48, 108, 0.16)",
        grad1: isDark ? "rgba(217, 70, 148, 0.06)" : "rgba(180, 38, 92, 0.04)",
        hatch: isDark ? "rgba(251, 182, 206, 0.09)" : "rgba(157, 23, 77, 0.08)",
        borderOuter: isDark ? "rgba(249, 168, 212, 0.72)" : "rgba(168, 34, 88, 0.74)",
        borderInner: isDark ? "rgba(253, 224, 240, 0.34)" : "rgba(244, 194, 214, 0.55)",
        pip: isDark ? "rgba(249, 168, 212, 0.56)" : "rgba(168, 34, 88, 0.48)"
      }
    : {
        grad0: isDark ? "rgba(245, 208, 108, 0.25)" : "rgba(224, 152, 24, 0.24)",
        grad1: isDark ? "rgba(212, 162, 56, 0.08)" : "rgba(184, 114, 16, 0.07)",
        hatch: isDark ? "rgba(254, 232, 163, 0.1)" : "rgba(146, 84, 10, 0.11)",
        borderOuter: isDark ? "rgba(246, 211, 110, 0.8)" : "rgba(142, 82, 8, 0.86)",
        borderInner: isDark ? "rgba(255, 244, 204, 0.38)" : "rgba(252, 224, 132, 0.68)",
        pip: isDark ? "rgba(246, 211, 110, 0.56)" : "rgba(142, 82, 8, 0.52)"
      };

  const radius = cell * 0.28;
  ctx.save();
  traceAllLoops(ctx, loops, metrics, boardSize, radius);
  ctx.save();
  ctx.clip();

  const grad = ctx.createRadialGradient(
    anchorPt.x,
    anchorPt.y,
    cell * 0.3,
    anchorPt.x,
    anchorPt.y,
    diagLen * 1.08
  );
  grad.addColorStop(0, palette.grad0);
  grad.addColorStop(0.75, palette.grad1);
  grad.addColorStop(1, "rgba(212, 162, 56, 0.01)");
  ctx.fillStyle = grad;
  const minPx = Math.min(anchorPt.x, innerPt.x) - cell;
  const minPy = Math.min(anchorPt.y, innerPt.y) - cell;
  const spanW = Math.abs(innerPt.x - anchorPt.x) + cell * 2;
  const spanH = Math.abs(innerPt.y - anchorPt.y) + cell * 2;
  ctx.fillRect(minPx, minPy, spanW, spanH);

  // Subtle lacquer diagonal sheen hatch
  ctx.strokeStyle = palette.hatch;
  ctx.lineWidth = 0.85;
  const step = Math.max(8, cell * 0.85);
  ctx.beginPath();
  for (let d = -spanH; d <= spanW + spanH; d += step) {
    ctx.moveTo(minPx + d, minPy);
    ctx.lineTo(minPx + d - spanH, minPy + spanH);
  }
  ctx.stroke();

  ctx.restore();

  // Gilded double border
  traceAllLoops(ctx, loops, metrics, boardSize, radius);
  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = palette.borderOuter;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Small filigree diamond ornament near the inner corner
  const insetDirX = nearLeft ? -1 : 1;
  const insetDirY = nearTop ? -1 : 1;
  const badgeX = innerPt.x + insetDirX * cell * 0.24;
  const badgeY = innerPt.y + insetDirY * cell * 0.24;
  ctx.fillStyle = palette.borderOuter;
  drawDiamondPip(ctx, badgeX, badgeY, Math.max(2.6, cell * 0.14));
  ctx.fill();
  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Muted golden pips only on empty points inside the sanctuary
  ctx.fillStyle = palette.pip;
  const pipR = Math.max(1.5, cell * 0.085);
  for (const [px, py] of cluster) {
    if (board[py]?.[px] !== 0) continue;
    drawDiamondPip(ctx, pad + px * cell, pad + py * cell, pipR);
    ctx.fill();
  }

  ctx.restore();
}

function drawFogCluster(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  cluster: [number, number][],
  opts: ZoneDrawOptions
): void {
  const { pad, cell } = metrics;
  const { board, boardSize, theme, owner } = opts;
  const isDark = theme === "walnut";
  const isAi = owner === "ai";

  const palette = isAi
    ? {
        base: isDark ? "rgba(167, 139, 250, 0.16)" : "rgba(124, 58, 237, 0.11)",
        puffHi: isDark ? "rgba(221, 214, 254, 0.24)" : "rgba(237, 233, 254, 0.34)",
        puffLo: isDark ? "rgba(139, 92, 246, 0.02)" : "rgba(109, 40, 217, 0.02)",
        wisp: isDark ? "rgba(221, 214, 254, 0.38)" : "rgba(109, 40, 217, 0.32)",
        rim: isDark ? "rgba(196, 181, 253, 0.56)" : "rgba(109, 40, 217, 0.48)"
      }
    : {
        base: isDark ? "rgba(148, 210, 224, 0.15)" : "rgba(58, 102, 124, 0.12)",
        puffHi: isDark ? "rgba(224, 242, 254, 0.25)" : "rgba(238, 246, 250, 0.38)",
        puffLo: isDark ? "rgba(103, 182, 206, 0.02)" : "rgba(44, 88, 112, 0.02)",
        wisp: isDark ? "rgba(186, 230, 253, 0.36)" : "rgba(48, 92, 116, 0.32)",
        rim: isDark ? "rgba(165, 222, 238, 0.58)" : "rgba(46, 94, 118, 0.52)"
      };

  // Single-point lingering fog wisps
  if (cluster.length === 1) {
    const [px, py] = cluster[0];
    const cx = pad + px * cell;
    const cy = pad + py * cell;
    const puffR = cell * 0.45;
    ctx.save();
    const grad = ctx.createRadialGradient(cx - puffR * 0.18, cy - puffR * 0.18, puffR * 0.08, cx, cy, puffR);
    grad.addColorStop(0, palette.puffHi);
    grad.addColorStop(0.55, palette.base);
    grad.addColorStop(1, palette.puffLo);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, puffR, 0, Math.PI * 2);
    ctx.fill();

    // Two delicate opposing ink-mist swirl arcs
    const arcR = cell * 0.28;
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 1.25;
    const phase = ((px * 7 + py * 13) % 6) * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, phase, phase + Math.PI * 0.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, phase + Math.PI, phase + Math.PI * 1.65);
    ctx.stroke();

    if (board[py]?.[px] === 0) {
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2.2, cell * 0.095), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Contiguous multi-cell mist bank (e.g., 3x3 opening fog)
  const loops = buildZoneLoops(cluster);
  if (loops.length === 0) return;
  const radius = cell * 0.34;
  const [gx, gy] = centroidOfPoints(cluster);
  const cx = pad + gx * cell;
  const cy = pad + gy * cell;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of cluster) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const boxX = pad + (minX - 0.55) * cell;
  const boxY = pad + (minY - 0.55) * cell;
  const boxW = (maxX - minX + 1.1) * cell;
  const boxH = (maxY - minY + 1.1) * cell;

  ctx.save();
  traceAllLoops(ctx, loops, metrics, boardSize, radius);
  ctx.save();
  ctx.clip();

  ctx.fillStyle = palette.base;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  // Layered deterministic ink-mist puffs
  const puffOffsets = [
    [-0.55, -0.45, 0.95],
    [0.5, -0.35, 0.88],
    [0.0, 0.05, 1.05],
    [-0.45, 0.52, 0.9],
    [0.58, 0.45, 0.92]
  ];
  for (const [ox, oy, scale] of puffOffsets) {
    const px = cx + ox * cell;
    const py = cy + oy * cell;
    const pr = cell * scale;
    const grad = ctx.createRadialGradient(px, py, pr * 0.08, px, py, pr);
    grad.addColorStop(0, palette.puffHi);
    grad.addColorStop(0.6, palette.base);
    grad.addColorStop(1, palette.puffLo);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft curved mist tendrils
  ctx.strokeStyle = palette.wisp;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(cx - cell * 1.15, cy - cell * 0.35);
  ctx.quadraticCurveTo(cx - cell * 0.25, cy - cell * 0.72, cx + cell * 0.95, cy - cell * 0.18);
  ctx.moveTo(cx - cell * 0.95, cy + cell * 0.42);
  ctx.quadraticCurveTo(cx + cell * 0.1, cy + cell * 0.15, cx + cell * 1.1, cy + cell * 0.48);
  ctx.stroke();

  ctx.restore();

  // Dashed atmospheric contour
  traceAllLoops(ctx, loops, metrics, boardSize, radius);
  ctx.save();
  ctx.setLineDash([Math.max(3, cell * 0.15), Math.max(2.5, cell * 0.13)]);
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1.35;
  ctx.stroke();
  ctx.restore();

  // Hollow mist rings on empty intersections inside the fog bank
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1.15;
  const ringR = Math.max(2.2, cell * 0.11);
  for (const [px, py] of cluster) {
    if (board[py]?.[px] !== 0) continue;
    ctx.beginPath();
    ctx.arc(pad + px * cell, pad + py * cell, ringR, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawSealPoints(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  points: [number, number][],
  opts: ZoneDrawOptions
): void {
  const { pad, cell } = metrics;
  const { board, theme, owner } = opts;
  const isDark = theme === "walnut";
  const isAi = owner === "ai";

  const palette = isAi
    ? {
        aura0: isDark ? "rgba(192, 132, 252, 0.24)" : "rgba(147, 51, 234, 0.18)",
        aura1: "rgba(147, 51, 234, 0)",
        frame: isDark ? "rgba(216, 180, 254, 0.88)" : "rgba(147, 51, 234, 0.86)",
        inner: isDark ? "rgba(249, 168, 212, 0.72)" : "rgba(192, 38, 211, 0.56)",
        dot: isDark ? "rgba(233, 213, 255, 0.85)" : "rgba(126, 34, 206, 0.78)"
      }
    : {
        aura0: isDark ? "rgba(251, 113, 133, 0.24)" : "rgba(214, 52, 52, 0.18)",
        aura1: "rgba(214, 52, 52, 0)",
        frame: isDark ? "rgba(253, 164, 175, 0.9)" : "rgba(196, 38, 46, 0.86)",
        inner: isDark ? "rgba(251, 191, 36, 0.72)" : "rgba(212, 148, 34, 0.68)",
        dot: isDark ? "rgba(254, 205, 211, 0.9)" : "rgba(196, 38, 46, 0.82)"
      };

  const auraR = cell * 0.44;
  const frameR = cell * 0.33;
  const tickIn = frameR * 0.78;
  const tickOut = frameR * 1.18;
  const innerR = cell * 0.165;
  const dotR = Math.max(1.8, cell * 0.06);

  ctx.save();
  for (const [px, py] of points) {
    const cx = pad + px * cell;
    const cy = pad + py * cell;

    // Soft radial talisman glow
    const grad = ctx.createRadialGradient(cx, cy, cell * 0.05, cx, cy, auraR);
    grad.addColorStop(0, palette.aura0);
    grad.addColorStop(1, palette.aura1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Rotated diamond sigil frame + 4 cardinal ticks
    ctx.strokeStyle = palette.frame;
    ctx.lineWidth = 1.45;
    drawDiamondPip(ctx, cx, cy, frameR);
    ctx.stroke();

    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - tickIn);
    ctx.lineTo(cx, cy - tickOut);
    ctx.moveTo(cx, cy + tickIn);
    ctx.lineTo(cx, cy + tickOut);
    ctx.moveTo(cx - tickIn, cy);
    ctx.lineTo(cx - tickOut, cy);
    ctx.moveTo(cx + tickIn, cy);
    ctx.lineTo(cx + tickOut, cy);
    ctx.stroke();

    // Delicate inner ring
    ctx.strokeStyle = palette.inner;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // Small crimson dot on empty intersection
    if (board[py]?.[px] === 0) {
      ctx.fillStyle = palette.dot;
      ctx.beginPath();
      ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawGenericZone(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  points: [number, number][],
  opts: ZoneDrawOptions
): void {
  const { pad, cell } = metrics;
  const isAi = opts.owner === "ai";
  const stroke = isAi ? "rgba(168, 85, 247, 0.78)" : "rgba(220, 62, 62, 0.78)";
  const fill = isAi ? "rgba(168, 85, 247, 0.12)" : "rgba(220, 62, 62, 0.12)";
  ctx.save();
  for (const [px, py] of points) {
    const cx = pad + px * cell;
    const cy = pad + py * cell;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    if (opts.board[py]?.[px] === 0) {
      drawDiamondPip(ctx, cx, cy, Math.max(1.8, cell * 0.1));
      ctx.fillStyle = stroke;
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawRogueZoneUnderStones(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  points: [number, number][],
  kind: ZoneKind,
  opts: ZoneDrawOptions
): void {
  const clean = dedupePoints(points, opts.boardSize);
  if (clean.length === 0) return;

  if (kind === "seal") {
    drawSealPoints(ctx, metrics, clean, opts);
    return;
  }

  if (kind === "fog") {
    for (const cluster of clusterPoints(clean)) {
      drawFogCluster(ctx, metrics, cluster, opts);
    }
    return;
  }

  if (kind === "blackhole") {
    for (const cluster of clusterPoints(clean)) {
      drawBlackholeCluster(ctx, metrics, cluster, opts);
    }
    return;
  }

  if (kind === "golden_corner") {
    for (const cluster of clusterPoints(clean)) {
      drawGoldenCornerCluster(ctx, metrics, cluster, opts);
    }
    return;
  }

  drawGenericZone(ctx, metrics, clean, opts);
}

export function drawRogueZoneOverStones(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  points: [number, number][],
  kind: ZoneKind,
  opts: ZoneDrawOptions
): void {
  if (kind !== "seal" || points.length === 0) return;
  const { pad, cell } = metrics;
  const stoneRadius = cell * 0.46;
  const haloColor =
    opts.owner === "ai"
      ? "rgba(192, 132, 252, 0.7)"
      : "rgba(220, 56, 62, 0.72)";

  ctx.save();
  ctx.strokeStyle = haloColor;
  ctx.lineWidth = Math.max(1.4, cell * 0.05);
  for (const [px, py] of dedupePoints(points, opts.boardSize)) {
    if ((opts.board[py]?.[px] ?? 0) === 0) continue;
    ctx.beginPath();
    ctx.arc(pad + px * cell, pad + py * cell, stoneRadius * 1.09, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLethalTrapMarker(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  point: [number, number]
): void {
  const { pad, cell } = metrics;
  const cx = pad + point[0] * cell;
  const cy = pad + point[1] * cell;
  const r = cell * 0.34;

  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.4);
  glow.addColorStop(0, "rgba(239, 68, 68, 0.28)");
  glow.addColorStop(1, "rgba(239, 68, 68, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.setLineDash([Math.max(3, cell * 0.13), Math.max(2, cell * 0.09)]);
  ctx.strokeStyle = "rgba(248, 113, 113, 0.92)";
  ctx.lineWidth = Math.max(1.5, cell * 0.055);
  drawDiamondPip(ctx, cx, cy, r);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(251, 191, 36, 0.88)";
  ctx.lineWidth = Math.max(1.2, cell * 0.045);
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}


export function drawTargetingPreview(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  point: { x: number; y: number },
  targetingMode: TargetingMode,
  alreadySealed: boolean
): void {
  const { pad, cell } = metrics;
  const cx = pad + point.x * cell;
  const cy = pad + point.y * cell;

  ctx.save();
  if (targetingMode === "seal") {
    const r = cell * 0.36;
    ctx.globalAlpha = alreadySealed ? 0.38 : 0.92;
    ctx.setLineDash([Math.max(3, cell * 0.14), Math.max(2, cell * 0.1)]);
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 1.8;
    drawDiamondPip(ctx, cx, cy, r);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.17, 0, Math.PI * 2);
    ctx.stroke();
  } else if (targetingMode === "trap") {
    const r = cell * 0.36;
    ctx.globalAlpha = alreadySealed ? 0.32 : 0.94;
    ctx.setLineDash([Math.max(3, cell * 0.13), Math.max(2, cell * 0.09)]);
    ctx.strokeStyle = "#f87171";
    ctx.lineWidth = 1.9;
    drawDiamondPip(ctx, cx, cy, r);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.14, 0, Math.PI * 2);
    ctx.stroke();
  } else if (targetingMode === "puppet") {
    const r = cell * 0.38;
    ctx.strokeStyle = "rgba(245, 158, 11, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.25);
    ctx.lineTo(cx, cy - r * 0.65);
    ctx.moveTo(cx, cy + r * 0.65);
    ctx.lineTo(cx, cy + r * 1.25);
    ctx.moveTo(cx - r * 1.25, cy);
    ctx.lineTo(cx - r * 0.65, cy);
    ctx.moveTo(cx + r * 0.65, cy);
    ctx.lineTo(cx + r * 1.25, cy);
    ctx.stroke();
  } else if (targetingMode === "exchange_to") {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(56, 189, 248, 0.2)";
    ctx.fill();
  }
  ctx.restore();
}
