import type {
  BoardTheme,
  LocaleCode,
  OwnershipStyle,
  StoneColor,
  TargetingMode,
  TopMove
} from "../contracts/protocol";
import { GTP_LETTERS, gtpToCoord } from "./coordinates";
import {
  classifyKingdomStone,
  drawKingdomCartographyLabels,
  drawKingdomFeaturesUnderStones,
  drawKingdomOceanAndIsland,
  drawKingdomTerritoryLayer,
  drawOpeningRivers,
  getOpeningRivers,
  planKingdomScene,
  resolveTerritoryField,
  stabilizeTerritoryField,
  type KingdomScene,
  type Point
} from "./kingdomMap";
import type { BoardMetrics } from "./metrics";
import {
  drawLethalTrapMarker,
  drawRogueZoneOverStones,
  drawRogueZoneUnderStones,
  drawTargetingPreview,
  type ZoneKind
} from "./zoneEffects";

export interface BoardRenderState {
  board: number[][];
  boardSize: number;
  theme: BoardTheme;
  ownershipStyle: OwnershipStyle;
  locale: LocaleCode;
  mapSeed: number;
  territoryAge: number[][];
  showCoords: boolean;
  showMoveNumbers: boolean;
  showOwnership: boolean;
  showHints: boolean;
  nextColor: StoneColor;
  movesList: [StoneColor, string][];
  lastMoveCoord: { x: number; y: number } | null;
  koPoint: [number, number] | null;
  ownership: number[][];
  topMoves: TopMove[];
  rogueSealPoints: [number, number][];
  aiRogueSealPoints: [number, number][];
  rogueZoneKind: ZoneKind;
  aiRogueZoneKind: ZoneKind;
  targetingMode: TargetingMode;
  josekiTargets: [number, number][];
  josekiDone: boolean;
  puppetTarget: [number, number] | null;
  rogueTrapPoint: [number, number] | null;
  exchangeSource: [number, number] | null;
  previewPoint: { x: number; y: number; confirmPending?: boolean } | null;
  landingRipple?: { x: number; y: number; color: StoneColor; progress: number } | null;
}

const _textureCache = new Map<string, HTMLImageElement | null>();

function getTexture(src: string, onLoad: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  if (_textureCache.has(src)) {
    const img = _textureCache.get(src) ?? null;
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
  const img = new Image();
  _textureCache.set(src, img);
  img.onload = onLoad;
  img.onerror = () => _textureCache.set(src, null);
  img.src = src;
  return null;
}

function drawSurface(
  ctx: CanvasRenderingContext2D,
  size: number,
  theme: BoardTheme,
  onTextureLoaded: () => void
): void {
  if (theme === "kaya" || theme === "walnut") {
    const texPath =
      theme === "kaya"
        ? "/static/assets/textures/board-kaya-classic-v1.webp"
        : "/static/assets/textures/ui-dark-wood-v1.webp";
    const img = getTexture(texPath, onTextureLoaded);
    if (img) {
      ctx.drawImage(img, 0, 0, size, size);
      if (theme === "walnut") {
        ctx.fillStyle = "rgba(18, 12, 8, 0.22)";
        ctx.fillRect(0, 0, size, size);
      } else {
        ctx.fillStyle = "rgba(235, 198, 130, 0.08)";
        ctx.fillRect(0, 0, size, size);
      }
      return;
    }
  }

  const grad = ctx.createLinearGradient(0, 0, size, size);
  if (theme === "hinoki") {
    grad.addColorStop(0, "#ead6a7");
    grad.addColorStop(0.5, "#dfc48a");
    grad.addColorStop(1, "#cca96a");
  } else if (theme === "walnut") {
    grad.addColorStop(0, "#755237");
    grad.addColorStop(0.55, "#63422a");
    grad.addColorStop(1, "#4e331f");
  } else if (theme === "slate") {
    grad.addColorStop(0, "#d9dfe4");
    grad.addColorStop(0.5, "#cbd3db");
    grad.addColorStop(1, "#bac4cf");
  } else {
    grad.addColorStop(0, "#dfb772");
    grad.addColorStop(0.52, "#cfa055");
    grad.addColorStop(1, "#b8873d");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (theme !== "slate") {
    ctx.fillStyle = theme === "walnut" ? "rgba(255, 224, 185, 0.04)" : "rgba(92, 52, 16, 0.05)";
    for (let i = 0; i < 36; i += 1) {
      const y = (i / 36) * size;
      ctx.fillRect(0, y, size, 1);
    }
  }
}

function drawTerritoryMarks(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  state: BoardRenderState,
  dotsOnly = false
): void {
  const { pad, cell } = metrics;
  const { boardSize, ownership, board } = state;
  if (!state.showOwnership || ownership.length !== boardSize) return;

  ctx.save();
  for (let y = 0; y < boardSize; y += 1) {
    const row = ownership[y];
    if (!row || row.length !== boardSize) continue;
    for (let x = 0; x < boardSize; x += 1) {
      const val = row[x] ?? 0;
      const abs = Math.abs(val);
      if (abs < 0.2) continue;
      const cellVal = board[y]?.[x] ?? 0;
      const cx = pad + x * cell;
      const cy = pad + y * cell;
      const isBlackOwned = val > 0;
      const conf = Math.min(1, (abs - 0.2) / 0.8);

      if (cellVal === 1 || cellVal === 2) {
        // Dead stone captured marker: contrasting territory dot
        if ((cellVal === 1 && val < -0.45) || (cellVal === 2 && val > 0.45)) {
          const r = Math.max(2.4, cell * 0.14);
          ctx.fillStyle = isBlackOwned ? "rgba(18, 19, 22, 0.86)" : "rgba(248, 245, 236, 0.9)";
          ctx.strokeStyle = isBlackOwned ? "rgba(255, 255, 255, 0.45)" : "rgba(30, 26, 20, 0.45)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        continue;
      }

      if (!dotsOnly && abs >= 0.58) {
        // High-confidence territory: translucent mini ghost stone
        const r = Math.max(3.6, cell * (0.24 + conf * 0.11));
        const alpha = 0.42 + conf * 0.24;
        const grad = ctx.createRadialGradient(
          cx - r * 0.32,
          cy - r * 0.34,
          r * 0.08,
          cx,
          cy,
          r
        );
        if (isBlackOwned) {
          grad.addColorStop(0, `rgba(92, 88, 82, ${alpha})`);
          grad.addColorStop(0.5, `rgba(34, 32, 30, ${alpha})`);
          grad.addColorStop(1, `rgba(12, 11, 10, ${alpha})`);
        } else {
          grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
          grad.addColorStop(0.7, `rgba(236, 231, 222, ${alpha})`);
          grad.addColorStop(1, `rgba(186, 179, 168, ${alpha})`);
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isBlackOwned
          ? `rgba(255, 255, 255, ${0.18 * conf})`
          : `rgba(40, 32, 24, ${0.26 * conf})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        // Soft contested/partial territory: sleek dot
        const r = Math.max(2.2, cell * (0.11 + conf * 0.09));
        const alpha = 0.4 + conf * 0.32;
        ctx.fillStyle = isBlackOwned
          ? `rgba(20, 22, 26, ${alpha})`
          : `rgba(252, 248, 238, ${alpha + 0.1})`;
        ctx.strokeStyle = isBlackOwned ? "rgba(255, 255, 255, 0.24)" : "rgba(44, 34, 22, 0.32)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function renderGoBoard(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  state: BoardRenderState,
  onTextureLoaded: () => void
): void {
  const { size, pad, cell } = metrics;
  const { boardSize, theme, ownershipStyle, showOwnership } = state;
  const isKingdomBoard = theme === "kingdom";
  const isKingdomHeatmap = showOwnership && ownershipStyle === "kingdom";
  const isTraditionalHeatmap = showOwnership && ownershipStyle === "traditional";
  const isDarkSurface = !isKingdomBoard && theme === "walnut";
  const inkColor = isKingdomBoard || isKingdomHeatmap
    ? "rgba(58, 42, 22, 0.36)"
    : isDarkSurface
      ? "rgba(245, 232, 212, 0.78)"
      : theme === "slate"
        ? "rgba(24, 34, 46, 0.86)"
        : "rgba(44, 24, 8, 0.85)";
  const coordColor = isKingdomBoard
    ? "rgba(244, 224, 172, 0.88)"
    : isDarkSurface
      ? "rgba(242, 226, 200, 0.72)"
      : theme === "slate"
        ? "rgba(42, 56, 72, 0.8)"
        : "rgba(58, 34, 12, 0.78)";

  ctx.clearRect(0, 0, size, size);

  let islandPts: Point[] | null = null;
  let kingdomField: number[][] | null = null;
  let kingdomScene: KingdomScene | null = null;

  if (isKingdomBoard) {
    islandPts = drawKingdomOceanAndIsland(ctx, metrics);
  } else {
    drawSurface(ctx, size, theme, onTextureLoaded);
    // Subtle inset rim shadow
    ctx.strokeStyle = isDarkSurface ? "rgba(255, 236, 205, 0.14)" : "rgba(45, 24, 8, 0.18)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }

  const rivers =
    isKingdomBoard || isKingdomHeatmap ? getOpeningRivers(boardSize, state.mapSeed) : [];

  if (isKingdomHeatmap) {
    const rawField = resolveTerritoryField(state.board, boardSize, state.ownership);
    kingdomField = stabilizeTerritoryField(rawField, boardSize, state.mapSeed);
    drawKingdomTerritoryLayer(
      ctx,
      metrics,
      kingdomField,
      state.territoryAge,
      boardSize,
      state.mapSeed,
      islandPts
    );
  }

  // Persistent opening rivers flow center -> coast cleanly over landmass & translucent fills
  if (rivers.length > 0) {
    drawOpeningRivers(ctx, metrics, rivers, islandPts);
  }

  // Grid lines
  ctx.strokeStyle = inkColor;
  for (let i = 0; i < boardSize; i += 1) {
    const p = Math.round(pad + i * cell) + 0.5;
    const start = Math.round(pad) + 0.5;
    const end = Math.round(size - pad) + 0.5;
    ctx.lineWidth = i === 0 || i === boardSize - 1 ? 1.4 : 0.9;
    ctx.beginPath();
    ctx.moveTo(p, start);
    ctx.lineTo(p, end);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(start, p);
    ctx.lineTo(end, p);
    ctx.stroke();
  }

  // Star points (Hoshi)
  const hoshi = boardSize === 19 ? [3, 9, 15] : boardSize === 13 ? [3, 6, 9] : [2, 4, 6];
  ctx.fillStyle = inkColor;
  const hoshiR = Math.max(2.2, Math.min(4.2, cell * 0.095));
  for (const hx of hoshi) {
    for (const hy of hoshi) {
      ctx.beginPath();
      ctx.arc(pad + hx * cell, pad + hy * cell, hoshiR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (isKingdomHeatmap && kingdomField) {
    kingdomScene = planKingdomScene(
      metrics,
      state.board,
      kingdomField,
      state.territoryAge,
      boardSize,
      state.mapSeed,
      rivers,
      state.locale
    );
    drawKingdomFeaturesUnderStones(ctx, metrics, state.board, kingdomScene, state.mapSeed);
  }

  // Coordinates (drawn over ocean border in Kingdom board mode for crisp legibility)
  if (state.showCoords) {
    const fontSize = Math.max(9, Math.min(13, Math.round(cell * 0.34)));
    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = coordColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const edgeOffset = isKingdomBoard
      ? Math.max(7, Math.round(pad * 0.28))
      : Math.max(10, Math.round(pad * 0.45));
    for (let i = 0; i < boardSize; i += 1) {
      const p = pad + i * cell;
      const letter = GTP_LETTERS[i] ?? "";
      const rowNum = String(boardSize - i);
      ctx.fillText(letter, p, edgeOffset);
      ctx.fillText(letter, p, size - edgeOffset);
      ctx.fillText(rowNum, edgeOffset, p);
      ctx.fillText(rowNum, size - edgeOffset, p);
    }
  }

  // Rogue board point zones (under stones so board grid & stones remain crisp)
  drawRogueZoneUnderStones(ctx, metrics, state.rogueSealPoints, state.rogueZoneKind, {
    board: state.board,
    boardSize,
    theme,
    owner: "player"
  });
  drawRogueZoneUnderStones(ctx, metrics, state.aiRogueSealPoints, state.aiRogueZoneKind, {
    board: state.board,
    boardSize,
    theme,
    owner: "ai"
  });

  if (!state.josekiDone && state.josekiTargets.length > 0) {
    ctx.strokeStyle = "rgba(32, 168, 120, 0.92)";
    ctx.lineWidth = 2;
    for (const [jx, jy] of state.josekiTargets) {
      if (state.board[jy]?.[jx] !== 0) continue;
      const cx = pad + jx * cell;
      const cy = pad + jy * cell;
      const r = cell * 0.28;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.stroke();
    }
  }

  if (state.puppetTarget) {
    const [tx, ty] = state.puppetTarget;
    const cx = pad + tx * cell;
    const cy = pad + ty * cell;
    ctx.strokeStyle = "rgba(245, 158, 11, 0.95)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (state.rogueTrapPoint && state.board[state.rogueTrapPoint[1]]?.[state.rogueTrapPoint[0]] === 0) {
    drawLethalTrapMarker(ctx, metrics, state.rogueTrapPoint);
  }

  // Build move number lookup if toggled
  const moveNums = new Map<string, number>();
  if (state.showMoveNumbers) {
    state.movesList.forEach(([_, gtp], idx) => {
      const c = gtpToCoord(gtp, boardSize);
      if (c) {
        moveNums.set(`${c.x},${c.y}`, idx + 1);
      }
    });
  }

  // Draw stones
  const stoneRadius = cell * 0.46;
  for (let y = 0; y < boardSize; y += 1) {
    const row = state.board[y];
    if (!row) continue;
    for (let x = 0; x < boardSize; x += 1) {
      const cellVal = row[x];
      if (cellVal !== 1 && cellVal !== 2) continue;
      const cx = pad + x * cell;
      const cy = pad + y * cell;
      const isBlack = cellVal === 1;
      const stoneRole =
        isKingdomHeatmap && kingdomField
          ? classifyKingdomStone(state.board, kingdomField, x, y, boardSize)
          : null;

      ctx.save();
      // In Kingdom Map heatmap mode, make ALL stones semi-transparent so the map & borders shine cleanly
      if (stoneRole === "frontier") {
        ctx.globalAlpha = 0.46;
      } else if (stoneRole === "interior") {
        ctx.globalAlpha = 0.26;
      } else if (stoneRole === "dead") {
        ctx.globalAlpha = 0.2;
      }

      // Shadow
      const shadowAlpha =
        stoneRole === "dead"
          ? 0.08
          : stoneRole === "interior"
            ? 0.12
            : stoneRole === "frontier"
              ? 0.16
              : 0.28;
      ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(
        cx + stoneRadius * 0.1,
        cy + stoneRadius * 0.15,
        stoneRadius * 0.98,
        stoneRadius * 0.9,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Stone body
      const grad = ctx.createRadialGradient(
        cx - stoneRadius * 0.34,
        cy - stoneRadius * 0.38,
        stoneRadius * 0.08,
        cx,
        cy,
        stoneRadius
      );
      if (isBlack) {
        grad.addColorStop(0, "#5e5a54");
        grad.addColorStop(0.35, "#23211e");
        grad.addColorStop(1, "#090807");
      } else {
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.65, "#ebe7df");
        grad.addColorStop(1, "#b8b1a6");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, stoneRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isBlack ? "rgba(0,0,0,0.45)" : "rgba(105,96,84,0.45)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      if (stoneRole === "frontier") {
        ctx.strokeStyle = isBlack ? "rgba(226, 184, 87, 0.58)" : "rgba(88, 148, 224, 0.62)";
        ctx.lineWidth = Math.max(1.2, stoneRadius * 0.11);
        ctx.beginPath();
        ctx.arc(cx, cy, stoneRadius * 1.05, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Move number OR last move marker
      const moveNum = moveNums.get(`${x},${y}`);
      const isLast = state.lastMoveCoord && state.lastMoveCoord.x === x && state.lastMoveCoord.y === y;
      if (moveNum !== undefined) {
        const fontPx = Math.max(9, Math.min(13, Math.round(stoneRadius * 0.92)));
        ctx.font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isLast ? (isBlack ? "#f5c26b" : "#c2410c") : isBlack ? "#f4efe6" : "#1c1917";
        ctx.fillText(String(moveNum), cx, cy + 0.5);
      } else if (isLast) {
        ctx.strokeStyle = isBlack ? "#f5c26b" : "#c2410c";
        ctx.lineWidth = Math.max(1.6, stoneRadius * 0.14);
        ctx.beginPath();
        ctx.arc(cx, cy, stoneRadius * 0.42, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (state.exchangeSource && state.exchangeSource[0] === x && state.exchangeSource[1] === y) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, stoneRadius * 1.06, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // Smooth landing ripple on the latest placed stone
  if (
    state.landingRipple &&
    state.landingRipple.progress >= 0 &&
    state.landingRipple.progress < 1
  ) {
    const { x: rx, y: ry, color: rColor, progress } = state.landingRipple;
    if (rx >= 0 && ry >= 0 && rx < boardSize && ry < boardSize && state.board[ry]?.[rx] !== 0) {
      const ease = 1 - Math.pow(1 - progress, 3);
      const cx = pad + rx * cell;
      const cy = pad + ry * cell;
      const ringR = stoneRadius * (1.02 + ease * 1.18);
      const alpha = (1 - progress) * 0.68;
      ctx.save();
      ctx.strokeStyle =
        rColor === "B"
          ? `rgba(245, 194, 107, ${alpha.toFixed(3)})`
          : `rgba(226, 240, 255, ${(alpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, stoneRadius * 0.16 * (1 - progress * 0.45));
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle rim halo over occupied seal points
  drawRogueZoneOverStones(ctx, metrics, state.rogueSealPoints, state.rogueZoneKind, {
    board: state.board,
    boardSize,
    theme,
    owner: "player"
  });
  drawRogueZoneOverStones(ctx, metrics, state.aiRogueSealPoints, state.aiRogueZoneKind, {
    board: state.board,
    boardSize,
    theme,
    owner: "ai"
  });

  // Cartographic names above softened stones (Kingdom Heatmap) OR sleek dots (Traditional Heatmap)
  if (isKingdomHeatmap && kingdomScene) {
    drawKingdomCartographyLabels(ctx, metrics, kingdomScene);
  } else if (isTraditionalHeatmap) {
    drawTerritoryMarks(ctx, metrics, state, false);
  }

  // Ko marker
  if (state.koPoint) {
    const [kx, ky] = state.koPoint;
    if (state.board[ky]?.[kx] === 0) {
      const cx = pad + kx * cell;
      const cy = pad + ky * cell;
      const r = cell * 0.22;
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.8;
      ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);
    }
  }

  // AI hint badges
  if (state.showHints && state.topMoves.length > 0) {
    const hints = state.topMoves
      .filter((m) => m.x !== null && m.y !== null && state.board[m.y!]?.[m.x!] === 0)
      .slice(0, 3);
    hints.forEach((hint, idx) => {
      const cx = pad + hint.x! * cell;
      const cy = pad + hint.y! * cell;
      const r = stoneRadius * 0.72;
      ctx.fillStyle = idx === 0 ? "rgba(34, 197, 94, 0.9)" : "rgba(217, 155, 38, 0.86)";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();
      const fontPx = Math.max(9, Math.round(r * 1.1));
      ctx.font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillStyle = "#08140e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), cx, cy + 0.5);
    });
  }

  // Hover or touch pending preview (card targeting reticle OR stone ghost)
  if (state.previewPoint) {
    const { x, y, confirmPending } = state.previewPoint;
    if (
      state.targetingMode === "seal" ||
      state.targetingMode === "trap" ||
      state.targetingMode === "puppet" ||
      state.targetingMode === "exchange_to"
    ) {
      if (state.targetingMode === "seal" || state.board[y]?.[x] === 0) {
        const alreadySealed = state.rogueSealPoints.some(([sx, sy]) => sx === x && sy === y);
        drawTargetingPreview(ctx, metrics, { x, y }, state.targetingMode, alreadySealed);
      }
    } else if (state.targetingMode === "none" && state.board[y]?.[x] === 0) {
      const cx = pad + x * cell;
      const cy = pad + y * cell;
      const r = stoneRadius;
      ctx.save();
      ctx.globalAlpha = confirmPending ? 0.72 : 0.45;
      ctx.fillStyle = state.nextColor === "B" ? "#151311" : "#f7f4ec";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = confirmPending ? "#22c55e" : "rgba(47, 158, 118, 0.85)";
      ctx.lineWidth = confirmPending ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (confirmPending ? 1.14 : 1.05), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
