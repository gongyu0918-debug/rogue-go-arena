import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AiThinkingPhase,
  BoardTheme,
  LocaleCode,
  OwnershipStyle,
  RecentStoneFx,
  StoneColor,
  TargetingMode,
  TopMove
} from "../contracts/protocol";
import { uiLabel } from "../i18n/locale";
import { gtpToCoord } from "./coordinates";
import { nearestPoint, type BoardHit } from "./input";
import { getBoardCssSize, getMetrics } from "./metrics";
import { renderGoBoard } from "./renderer";
import type { ZoneKind } from "./zoneEffects";

interface BoardCanvasProps {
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
  lastMove: [StoneColor, string] | null;
  koPoint: [number, number, number] | [number, number] | null;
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
  pendingPoint: { x: number; y: number } | null;
  recentStoneFx?: RecentStoneFx | null;
  waitingForOpponent?: boolean;
  waitingPhase?: AiThinkingPhase | null;
  waitingColor?: StoneColor;
  interactive: boolean;
  onSelectPoint: (hit: BoardHit, isTouch: boolean) => void;
}

export function BoardCanvas({
  board,
  boardSize,
  theme,
  ownershipStyle,
  locale,
  mapSeed,
  territoryAge,
  showCoords,
  showMoveNumbers,
  showOwnership,
  showHints,
  nextColor,
  movesList,
  lastMove,
  koPoint,
  ownership,
  topMoves,
  rogueSealPoints,
  aiRogueSealPoints,
  rogueZoneKind,
  aiRogueZoneKind,
  targetingMode,
  josekiTargets,
  josekiDone,
  puppetTarget,
  rogueTrapPoint,
  exchangeSource,
  pendingPoint,
  recentStoneFx,
  waitingForOpponent = false,
  waitingPhase = null,
  waitingColor = "W",
  interactive,
  onSelectPoint
}: BoardCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<BoardHit | null>(null);
  const [textureTick, setTextureTick] = useState(0);
  const activePointerId = useRef<number | null>(null);
  const landingRippleRef = useRef<{ x: number; y: number; color: StoneColor; progress: number } | null>(null);

  const drawNow = useCallback(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const rect = stage.getBoundingClientRect();
    const cssSize = getBoardCssSize(rect.width, rect.height);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const targetW = Math.round(cssSize * dpr);
    const targetH = Math.round(cssSize * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    canvas.style.width = `${cssSize}px`;
    canvas.style.height = `${cssSize}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const lastMoveCoord = lastMove ? gtpToCoord(lastMove[1], boardSize) : null;
    const preview = pendingPoint
      ? { x: pendingPoint.x, y: pendingPoint.y, confirmPending: true }
      : interactive && hover
        ? { x: hover.x, y: hover.y, confirmPending: false }
        : null;

    renderGoBoard(
      ctx,
      getMetrics(cssSize, boardSize, showCoords),
      {
        board,
        boardSize,
        theme,
        ownershipStyle,
        locale,
        mapSeed,
        territoryAge,
        showCoords,
        showMoveNumbers,
        showOwnership,
        showHints,
        nextColor,
        movesList,
        lastMoveCoord,
        koPoint: koPoint ? [koPoint[0], koPoint[1]] : null,
        ownership,
        topMoves,
        rogueSealPoints,
        aiRogueSealPoints,
        rogueZoneKind,
        aiRogueZoneKind,
        targetingMode,
        josekiTargets,
        josekiDone,
        puppetTarget,
        rogueTrapPoint,
        exchangeSource,
        previewPoint: preview,
        landingRipple: landingRippleRef.current
      },
      () => setTextureTick((n) => n + 1)
    );
  }, [
    aiRogueSealPoints,
    board,
    boardSize,
    exchangeSource,
    hover,
    interactive,
    josekiDone,
    josekiTargets,
    koPoint,
    lastMove,
    movesList,
    nextColor,
    ownership,
    pendingPoint,
    puppetTarget,
    rogueTrapPoint,
    rogueSealPoints,
    rogueZoneKind,
    aiRogueZoneKind,
    targetingMode,
    showCoords,
    showHints,
    showMoveNumbers,
    showOwnership,
    theme,
    ownershipStyle,
    locale,
    mapSeed,
    territoryAge,
    topMoves,
    textureTick
  ]);

  useEffect(() => {
    drawNow();
  }, [drawNow]);

  useEffect(() => {
    if (!recentStoneFx) {
      landingRippleRef.current = null;
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (reduced) {
      landingRippleRef.current = null;
      return;
    }
    const durationMs = 520;
    let rafId = 0;
    const step = (now: number) => {
      const elapsed = Math.max(0, now - recentStoneFx.at);
      const progress = elapsed / durationMs;
      if (progress >= 1) {
        landingRippleRef.current = null;
        drawNow();
        return;
      }
      landingRippleRef.current = {
        x: recentStoneFx.x,
        y: recentStoneFx.y,
        color: recentStoneFx.color,
        progress
      };
      drawNow();
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [drawNow, recentStoneFx]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => drawNow());
    observer.observe(stage);
    return () => observer.disconnect();
  }, [drawNow]);

  const hitFromEvent = useCallback(
    (clientX: number, clientY: number): BoardHit | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      return nearestPoint(clientX, clientY, canvas.getBoundingClientRect(), boardSize, showCoords);
    },
    [boardSize, showCoords]
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      activePointerId.current = event.pointerId;
      if (event.pointerType !== "mouse") {
        const hit = hitFromEvent(event.clientX, event.clientY);
        setHover(hit);
      }
    },
    [hitFromEvent, interactive]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) {
        if (hover) setHover(null);
        return;
      }
      if (event.pointerType === "mouse" || activePointerId.current === event.pointerId) {
        setHover(hitFromEvent(event.clientX, event.clientY));
      }
    },
    [hitFromEvent, hover, interactive]
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) return;
      if (activePointerId.current !== null && activePointerId.current !== event.pointerId) return;
      activePointerId.current = null;
      const hit = hitFromEvent(event.clientX, event.clientY);
      const isTouch = event.pointerType === "touch" || event.pointerType === "pen";
      if (isTouch) setHover(null);
      if (hit) {
        onSelectPoint(hit, isTouch);
      }
    },
    [hitFromEvent, interactive, onSelectPoint]
  );

  const handlePointerCancel = useCallback(() => {
    activePointerId.current = null;
    setHover(null);
  }, []);

  const waitText =
    waitingPhase === "scoring"
      ? uiLabel(locale, "scoringInProgress")
      : waitingPhase === "coach_move"
        ? uiLabel(locale, "coachThinking")
        : uiLabel(locale, "aiThinking");

  return (
    <div className="board-stage" ref={stageRef}>
      <div
        className={`board-frame${waitingForOpponent ? " is-ai-thinking" : ""}`}
        data-board-style={theme === "kingdom" ? "kingdom" : "traditional"}
      >
        <canvas
          aria-label="Go board"
          className="board-canvas"
          data-testid="go-board-canvas"
          onPointerCancel={handlePointerCancel}
          onPointerDown={handlePointerDown}
          onPointerLeave={() => setHover(null)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          ref={canvasRef}
        />
      </div>
      <div
        aria-live="polite"
        className={`turn-wait-pill${waitingForOpponent ? " is-visible" : ""}`}
        data-testid="turn-wait-pill"
      >
        <span className={`stone-badge ${waitingColor === "B" ? "stone-b" : "stone-w"} is-pulsing`} />
        <span>{waitText}</span>
        <span aria-hidden="true" className="thinking-dots">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}
