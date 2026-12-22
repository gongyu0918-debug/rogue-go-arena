import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import {
  fetchCardConfig,
  fetchGpu,
  fetchProfile,
  fetchRanks,
  fetchStatus,
  GameSocket,
  postControlAction,
  postIdleTimeout,
  resetProfile,
  type SocketStatus
} from "../api/client";
import { playCaptureClink, playGameOverSound, playStoneSound } from "../audio/stoneSound";
import { toGoCoord } from "../board/coordinates";
import type { BoardHit } from "../board/input";
import { clearKingdomWorldCache, resolveTerritoryField } from "../board/kingdomMap";
import type {
  AiThinkingPhase,
  AnalysisResult,
  BoardSize,
  BoardTheme,
  CardImpactPayload,
  CardOfferItem,
  CardProgress,
  CatalogCardConfig,
  GameState,
  GpuInfo,
  KomiShiftFx,
  LocaleCode,
  NewGameOptions,
  OwnershipStyle,
  PlayerProfile,
  RankOption,
  RankUpdate,
  RecentStoneFx,
  ServerStatus,
  StoneColor,
  TargetingMode,
  UiSettings,
  WsIncomingMessage
} from "../contracts/protocol";
import {
  detectDefaultLocale,
  formatEventMessage,
  getCardText,
  loadLocalePack,
  uiLabel,
  type LocalePack
} from "../i18n/locale";
import { replayGoHistory } from "../utils/goReplay";
import { buildClientSgf, downloadSgfFile, parseSgf } from "../utils/sgf";

const SETTINGS_STORAGE_KEY = "rga.ui.settings.v2";
const GAME_ID_STORAGE_KEY = "rga.active.game_id.v2";

export interface EventEntry {
  id: number;
  time: string;
  text: string;
  tone: "info" | "rogue" | "error" | "good";
  uiKey?: string;
  uiVars?: Record<string, string | number>;
  aiCardId?: string;
  aiCardFallbackName?: string;
  eventKey?: string;
  eventParams?: Record<string, unknown>;
  fallbackText?: string;
}

export type EventEntryMeta = Omit<EventEntry, "id" | "time" | "text" | "tone">;

export function resolveEventText(
  entry: EventEntry,
  locale: LocaleCode,
  pack: LocalePack | null,
  catalogCards: Record<string, CatalogCardConfig>
): string {
  if (entry.aiCardId) {
    const name = getCardText(
      pack,
      entry.aiCardId,
      catalogCards[entry.aiCardId],
      { name: entry.aiCardFallbackName },
      locale
    ).name;
    return uiLabel(locale, "eventAiCard", { name });
  }
  if (entry.uiKey) {
    return uiLabel(locale, entry.uiKey, entry.uiVars);
  }
  if (entry.eventKey) {
    return formatEventMessage(pack, entry.fallbackText ?? entry.text, entry.eventKey, entry.eventParams, catalogCards, locale);
  }
  if (entry.fallbackText) {
    return formatEventMessage(pack, entry.fallbackText, undefined, undefined, catalogCards, locale);
  }
  return entry.text;
}

export interface PendingOffer {
  cards: CardOfferItem[];
  challengeBeta: boolean;
  challengeStage: number;
  refreshRemaining: number;
}

export type { KomiShiftFx, TargetingMode } from "../contracts/protocol";

export interface FloatingCardBanner {
  id: number;
  cardId: string | null;
  title: string;
  kind: "selected" | "trigger";
}

export interface GameContextValue {
  status: ServerStatus | null;
  gpu: GpuInfo | null;
  ranks: RankOption[];
  catalogCards: Record<string, CatalogCardConfig>;
  disabledCardIds: string[];
  profile: PlayerProfile | null;
  refreshProfile: () => Promise<void>;
  resetPlayerProfile: () => Promise<void>;
  localePack: LocalePack | null;
  settings: UiSettings;
  updateSettings: (patch: Partial<UiSettings>) => void;
  socketStatus: SocketStatus;
  gameId: string;
  game: GameState | null;
  analysis: AnalysisResult | null;
  reviewAnalysis: AnalysisResult | null;
  mapSeed: number;
  territoryAge: number[][];
  winrateHistory: number[];
  pendingOffer: PendingOffer | null;
  sealRemaining: number;
  targetingMode: TargetingMode;
  exchangeFrom: [number, number] | null;
  pendingPoint: BoardHit | null;
  awaitingServerMove: boolean;
  aiThinking: { active: boolean; color: StoneColor | null; phase: AiThinkingPhase | null };
  waitingForOpponent: boolean;
  waitingPhase: AiThinkingPhase | null;
  recentStoneFx: RecentStoneFx | null;
  quickthinkLeft: number | null;
  lastImpact: CardImpactPayload | null;
  impactPopup: CardImpactPayload | null;
  cardBanner: FloatingCardBanner | null;
  evolvedBanner: { card_id: string | null; level: number } | null;
  initialKomi: number | null;
  komiShiftFx: KomiShiftFx | null;
  events: EventEntry[];
  toasts: EventEntry[];
  dismissToast: (id: number) => void;
  gameOverInfo: {
    winner: StoneColor | "draw";
    score?: string | null;
    reason?: string;
    rank_update?: RankUpdate;
    card_progress?: CardProgress;
  } | null;
  lastNewGameOpts: NewGameOptions;

  // Review / SGF
  reviewMoves: [StoneColor, string][] | null;
  reviewSize: BoardSize;
  reviewKomi: number;
  reviewIndex: number | null;
  displayedBoard: number[][];
  displayedCaptures: { B: number; W: number };
  displayedLastMove: [StoneColor, string] | null;
  displayedMovesList: [StoneColor, string][];
  setReviewStep: (step: number | null) => void;
  analyzeCurrentReview: () => void;
  importSgfText: (text: string) => void;
  exportCurrentSgf: () => void;

  // Modals / Sheets
  newGameOpen: boolean;
  setNewGameOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  wikiOpen: boolean;
  setWikiOpen: (open: boolean) => void;
  mobileSheetOpen: boolean;
  setMobileSheetOpen: (open: boolean) => void;
  closeGameOverModal: () => void;

  // Actions
  startNewGame: (opts: NewGameOptions) => void;
  selectDraftCard: (cardId: string) => void;
  rerollDraftOffer: () => void;
  handleBoardSelect: (hit: BoardHit, isTouchPointer: boolean) => void;
  confirmPendingMove: () => void;
  cancelPendingMove: () => void;
  undoMove: () => void;
  passTurn: () => void;
  requestHint: () => void;
  scoreGame: () => void;
  resignGame: () => void;
  triggerActiveSkill: (cardId?: string) => void;
  cancelTargeting: () => void;
  proceedNextChallengeStage: () => void;
  restartKataGo: () => Promise<void>;
  stopKataGo: () => Promise<void>;
  updateIdleTimeout: (seconds: number) => Promise<void>;
  exitDesktopApp: () => Promise<void>;
}

const DEFAULT_SETTINGS: UiSettings = {
  locale: detectDefaultLocale(),
  theme: "kingdom",
  ownershipStyle: "kingdom",
  showCoords: true,
  showMoveNumbers: false,
  soundEnabled: true,
  touchConfirm: "auto",
  showOwnership: true,
  showHints: true
};

const VALID_THEMES = new Set<BoardTheme>(["kingdom", "kaya", "hinoki", "walnut", "slate"]);

function createMapSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff) || 1;
}

function createZeroMatrix(size: number): number[][] {
  return Array.from({ length: size }, () => Array<number>(size).fill(0));
}

function estimateMaturityAgeMatrix(
  board: number[][],
  field: number[][],
  size: number,
  moveCount: number
): number[][] {
  const age = createZeroMatrix(size);
  const baseScale = Math.min(22, Math.max(0, Math.floor(moveCount / 3)));
  if (baseScale <= 0 || field.length !== size) return age;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const val = field[y]?.[x] ?? 0;
      if (Math.abs(val) < 0.34) continue;
      const sign = val > 0 ? 1 : -1;
      let friendlyNeighbors = 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nv = field[y + dy]?.[x + dx] ?? 0;
          if (nv * sign >= 0.34 && (board[y + dy]?.[x + dx] ?? 0) === 0) {
            friendlyNeighbors += 1;
          }
        }
      }
      const depthFactor = 0.45 + Math.min(0.65, friendlyNeighbors / 18);
      age[y][x] = Math.max(1, Math.min(36, Math.round(baseScale * depthFactor)));
    }
  }
  return age;
}

function loadInitialSettings(): UiSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UiSettings> & { boardStyle?: OwnershipStyle };
    const ownershipStyle: OwnershipStyle =
      parsed.ownershipStyle === "traditional" || parsed.ownershipStyle === "kingdom"
        ? parsed.ownershipStyle
        : parsed.boardStyle === "traditional"
          ? "traditional"
          : DEFAULT_SETTINGS.ownershipStyle;
    const theme: BoardTheme =
      parsed.theme && VALID_THEMES.has(parsed.theme)
        ? parsed.theme
        : DEFAULT_SETTINGS.theme;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      ownershipStyle,
      theme
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getOrCreateGameId(): string {
  try {
    const existing = window.sessionStorage.getItem(GAME_ID_STORAGE_KEY);
    if (existing) return existing;
    const generated = `g-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(GAME_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `g-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function emptyBoard(size: BoardSize): number[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 0));
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UiSettings>(loadInitialSettings);
  const [localePack, setLocalePack] = useState<LocalePack | null>(null);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [gpu, setGpu] = useState<GpuInfo | null>(null);
  const [ranks, setRanks] = useState<RankOption[]>([]);
  const [catalogCards, setCatalogCards] = useState<Record<string, CatalogCardConfig>>({});
  const [disabledCardIds, setDisabledCardIds] = useState<string[]>([]);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>("connecting");
  const [gameId] = useState<string>(getOrCreateGameId);

  const [game, setGame] = useState<GameState | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [reviewAnalysis, setReviewAnalysis] = useState<AnalysisResult | null>(null);
  const [mapSeed, setMapSeed] = useState<number>(() => createMapSeed());
  const [territoryAge, setTerritoryAge] = useState<number[][]>(() => createZeroMatrix(19));
  const [winrateHistory, setWinrateHistory] = useState<number[]>([]);
  const [pendingOffer, setPendingOffer] = useState<PendingOffer | null>(null);
  const [sealRemaining, setSealRemaining] = useState(0);
  const [targetingMode, setTargetingMode] = useState<TargetingMode>("none");
  const [exchangeFrom, setExchangeFrom] = useState<[number, number] | null>(null);
  const [pendingPoint, setPendingPoint] = useState<BoardHit | null>(null);
  const [optimisticMove, setOptimisticMove] = useState<{ x: number; y: number; color: StoneColor } | null>(null);
  const [awaitingServerMove, setAwaitingServerMove] = useState(false);
  const [aiThinking, setAiThinking] = useState<{
    active: boolean;
    color: StoneColor | null;
    phase: AiThinkingPhase | null;
  }>({ active: false, color: null, phase: null });
  const [recentStoneFx, setRecentStoneFx] = useState<RecentStoneFx | null>(null);
  const [quickthinkLeft, setQuickthinkLeft] = useState<number | null>(null);
  const [lastImpact, setLastImpact] = useState<CardImpactPayload | null>(null);
  const [impactPopup, setImpactPopup] = useState<CardImpactPayload | null>(null);
  const [cardBanner, setCardBanner] = useState<FloatingCardBanner | null>(null);
  const [evolvedBanner, setEvolvedBanner] = useState<{ card_id: string | null; level: number } | null>(null);
  const [initialKomi, setInitialKomi] = useState<number | null>(null);
  const [komiShiftFx, setKomiShiftFx] = useState<KomiShiftFx | null>(null);
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [toasts, setToasts] = useState<EventEntry[]>([]);
  const [gameOverInfo, setGameOverInfo] = useState<{
    winner: StoneColor | "draw";
    score?: string | null;
    reason?: string;
    rank_update?: RankUpdate;
    card_progress?: CardProgress;
  } | null>(null);

  const [importedSgf, setImportedSgf] = useState<{
    size: BoardSize;
    komi: number;
    moves: [StoneColor, string][];
  } | null>(null);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);

  const [newGameOpen, setNewGameOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [lastNewGameOpts, setLastNewGameOpts] = useState<NewGameOptions>({
    mode: "rogue",
    size: 19,
    player_color: "B",
    difficulty: "normal",
    level: "standard",
    komi: 7.5,
    handicap: 0,
    rules: "chinese",
    ai_rogue: false,
    ranked: true,
    twoPlayerRogue: true,
    ai_style: "balanced",
    ai_level_black: "standard",
    ai_level_white: "standard",
    ai_style_black: "balanced",
    ai_style_white: "balanced"
  });

  const socketRef = useRef<GameSocket | null>(null);
  const packRef = useRef<LocalePack | null>(null);
  const catalogCardsRef = useRef(catalogCards);
  const gameRef = useRef(game);
  const settingsRef = useRef(settings);
  const seqRef = useRef(1);
  const armedQuickthinkKeyRef = useRef<string>("");
  const cardBannerTimerRef = useRef<number | null>(null);
  const impactPopupTimerRef = useRef<number | null>(null);
  const evolvedTimerRef = useRef<number | null>(null);
  const komiShiftTimerRef = useRef<number | null>(null);
  const lastCapturedRef = useRef(false);
  const territorySignRef = useRef<number[][]>(createZeroMatrix(19));
  const lastAgedMoveRef = useRef<number>(-1);
  const prevBoardSizeRef = useRef<number>(19);
  const reviewIndexRef = useRef<number | null>(null);
  const awaitingServerMoveRef = useRef(false);

  packRef.current = localePack;
  catalogCardsRef.current = catalogCards;
  gameRef.current = game;
  settingsRef.current = settings;
  reviewIndexRef.current = reviewIndex;

  const showCardBanner = useCallback(
    (cardId: string | null, title: string, kind: "selected" | "trigger", durationMs = 2400) => {
      if (cardBannerTimerRef.current !== null) {
        window.clearTimeout(cardBannerTimerRef.current);
      }
      const id = seqRef.current++;
      setCardBanner({ id, cardId, title, kind });
      cardBannerTimerRef.current = window.setTimeout(() => {
        setCardBanner((prev) => (prev && prev.id === id ? null : prev));
        cardBannerTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  const pushEvent = useCallback(
    (
      text: string,
      tone: EventEntry["tone"] = "info",
      toast = true,
      meta?: EventEntryMeta
    ) => {
      const id = seqRef.current++;
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
      const entry: EventEntry = { id, time, text, tone, ...meta };
      setEvents((prev) => [entry, ...prev].slice(0, 80));
      if (toast) {
        setToasts((prev) => [...prev.slice(-3), entry]);
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, 4200);
      }
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const updateSettings = useCallback((patch: Partial<UiSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Load locale pack dynamically and keep document language/title + shared storage in sync
  useEffect(() => {
    let active = true;
    document.documentElement.lang = settings.locale;
    document.title = uiLabel(settings.locale, "appTitle");
    try {
      window.localStorage.setItem("rogue_go_arena_lang", settings.locale);
    } catch {
      // ignore storage errors
    }
    void loadLocalePack(settings.locale).then((pack) => {
      if (active && pack) {
        setLocalePack(pack);
        document.documentElement.lang = pack.locale;
      }
    });
    return () => {
      active = false;
    };
  }, [settings.locale]);

  // Initial server metadata + periodic engine readiness poll while starting
  const refreshStatus = useCallback(async () => {
    try {
      const s = await fetchStatus();
      setStatus(s);
      return s;
    } catch {
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const p = await fetchProfile();
      setProfile(p);
    } catch {
      // ignore transient fetch errors
    }
  }, []);

  const resetPlayerProfile = useCallback(async () => {
    const p = await resetProfile();
    setProfile(p);
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshProfile();
    void fetchGpu().then(setGpu).catch(() => undefined);
    void fetchRanks()
      .then((res) => setRanks(res.ranks))
      .catch(() => undefined);
    void fetchCardConfig()
      .then((res) => {
        setCatalogCards(res.config?.cards?.rogue ?? {});
        setDisabledCardIds(res.config?.offers?.rogue_disabled ?? []);
      })
      .catch(() => undefined);
  }, [refreshProfile, refreshStatus]);

  useEffect(() => {
    if (!status || status.no_katago || status.katago_ready) return;
    const timer = window.setInterval(() => {
      void refreshStatus();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [refreshStatus, status]);

  // WebSocket lifecycle
  useEffect(() => {
    const handleMsg = (msg: WsIncomingMessage) => {
      const pack = packRef.current;
      switch (msg.type) {
        case "game_start":
        case "reconnected": {
          clearKingdomWorldCache();
          setGame(msg);
          setAnalysis(null);
          setReviewAnalysis(null);
          if (msg.type === "game_start" || prevBoardSizeRef.current !== msg.size) {
            setMapSeed(createMapSeed());
          }
          prevBoardSizeRef.current = msg.size;
          territorySignRef.current = createZeroMatrix(msg.size);
          lastAgedMoveRef.current = -1;
          setTerritoryAge(createZeroMatrix(msg.size));
          setPendingOffer(null);
          setPendingPoint(null);
          awaitingServerMoveRef.current = false;
          setAwaitingServerMove(false);
          setOptimisticMove(null);
          setAiThinking({ active: false, color: null, phase: null });
          setRecentStoneFx(null);
          if (msg.rogue_waiting_seal) {
            setTargetingMode("seal");
            setSealRemaining(Math.max(1, (msg.rogue_seal_required ?? 3) - (msg.rogue_seal_points?.length ?? 0)));
          } else if (msg.rogue_waiting_trap) {
            setTargetingMode("trap");
            setSealRemaining(0);
          } else {
            setTargetingMode("none");
            setSealRemaining(0);
          }
          setExchangeFrom(null);
          setGameOverInfo(null);
          setImportedSgf(null);
          setReviewIndex(null);
          setWinrateHistory([]);
          setLastImpact(null);
          setImpactPopup(null);
          setCardBanner(null);
          setEvolvedBanner(null);
          setInitialKomi(msg.komi);
          setKomiShiftFx(null);
          if (msg.type === "game_start") {
            setEvents([]);
            setToasts([]);
          }
          if (msg.type === "reconnected") {
            setNewGameOpen(false);
          }
          break;
        }
        case "game_state": {
          const prevGame = gameRef.current;
          if (prevGame && msg.move_number < prevGame.move_number) {
            clearKingdomWorldCache();
          }
          const prevCaps = (prevGame?.captures.B ?? 0) + (prevGame?.captures.W ?? 0);
          const nextCaps = (msg.captures.B ?? 0) + (msg.captures.W ?? 0);
          const didCapture = nextCaps > prevCaps;
          lastCapturedRef.current = didCapture;
          if (didCapture && settingsRef.current.soundEnabled && msg.two_player) {
            playCaptureClink();
          } else if (
            didCapture &&
            settingsRef.current.soundEnabled &&
            prevGame &&
            msg.last_move?.[0] === prevGame.player_color
          ) {
            playCaptureClink();
          }
          if (
            prevGame &&
            msg.move_number >= prevGame.move_number &&
            Math.abs(msg.komi - prevGame.komi) > 0.01
          ) {
            const delta = Number((msg.komi - prevGame.komi).toFixed(1));
            const favorable = msg.two_player
              ? true
              : msg.player_color === "B"
                ? delta < 0
                : delta > 0;
            const shiftId = seqRef.current++;
            setKomiShiftFx({
              id: shiftId,
              delta,
              komi: msg.komi,
              favorable,
              cardId: msg.rogue_card
            });
            if (komiShiftTimerRef.current !== null) {
              window.clearTimeout(komiShiftTimerRef.current);
            }
            komiShiftTimerRef.current = window.setTimeout(() => {
              setKomiShiftFx((prev) => (prev && prev.id === shiftId ? null : prev));
              komiShiftTimerRef.current = null;
            }, 2600);
          }
          if (msg.rogue_waiting_seal) {
            setTargetingMode("seal");
          } else if (msg.rogue_waiting_trap) {
            setTargetingMode("trap");
          }
          setGame(msg);
          if (msg.rogue_card_progress) {
            const cp = msg.rogue_card_progress;
            setProfile((prev) =>
              prev ? { ...prev, cards: { ...prev.cards, [cp.card_id]: cp } } : prev
            );
          }
          setPendingPoint(null);
          awaitingServerMoveRef.current = false;
          setAwaitingServerMove(false);
          setOptimisticMove(null);
          break;
        }
        case "rogue_offer": {
          setPendingOffer({
            cards: msg.cards,
            challengeBeta: Boolean(msg.challenge_beta),
            challengeStage: Number(msg.challenge_stage ?? 0),
            refreshRemaining: Number(msg.refresh_remaining ?? 0)
          });
          break;
        }
        case "rogue_card_selected": {
          setPendingOffer(null);
          setGame(msg);
          if (msg.rogue_card_progress) {
            const cp = msg.rogue_card_progress;
            setProfile((prev) =>
              prev ? { ...prev, cards: { ...prev.cards, [cp.card_id]: cp } } : prev
            );
          }
          setInitialKomi(msg.komi);
          setKomiShiftFx(null);
          if (msg.card_id) {
            const name = getCardText(
              pack,
              msg.card_id,
              catalogCardsRef.current[msg.card_id],
              { name: msg.name },
              settingsRef.current.locale
            ).name;
            showCardBanner(msg.card_id, name, "selected", 2200);
          }
          if (msg.waiting_seal) {
            setTargetingMode("seal");
            setSealRemaining(msg.rogue_seal_required ?? 3);
          } else if (msg.waiting_trap) {
            setTargetingMode("trap");
            setSealRemaining(0);
          } else {
            setTargetingMode("none");
            setSealRemaining(0);
          }
          break;
        }
        case "rogue_ai_selected": {
          setGame(msg);
          const aiName = getCardText(
            pack,
            msg.card_id,
            catalogCardsRef.current[msg.card_id],
            { name: msg.name },
            settingsRef.current.locale
          ).name;
          pushEvent(
            uiLabel(settingsRef.current.locale, "eventAiCard", { name: aiName }),
            "rogue",
            false,
            { aiCardId: msg.card_id, aiCardFallbackName: msg.name }
          );
          break;
        }
        case "rogue_seal_update": {
          setSealRemaining(msg.remaining);
          setGame((prev) => (prev ? { ...prev, rogue_seal_points: msg.points } : prev));
          break;
        }
        case "rogue_seal_done": {
          setSealRemaining(0);
          setTargetingMode(gameRef.current?.rogue_waiting_trap ? "trap" : "none");
          break;
        }
        case "rogue_trap_done": {
          setTargetingMode("none");
          setGame((prev) =>
            prev ? { ...prev, rogue_waiting_trap: false, rogue_trap_point: msg.point } : prev
          );
          break;
        }
        case "rogue_uses_update": {
          setGame((prev) => (prev ? { ...prev, rogue_uses: msg.uses } : prev));
          break;
        }
        case "rogue_event": {
          const rendered = formatEventMessage(
            pack,
            msg.msg,
            msg.key,
            msg.params,
            catalogCardsRef.current,
            settingsRef.current.locale
          );
          const eventCardId =
            typeof msg.params?.card === "string"
              ? msg.params.card
              : gameRef.current?.rogue_card ?? null;
          showCardBanner(eventCardId, rendered, "trigger", 2600);
          pushEvent(rendered, "rogue", false, {
            eventKey: msg.key,
            eventParams: msg.params,
            fallbackText: msg.msg
          });
          break;
        }
        case "ai_thinking": {
          setAiThinking({
            active: Boolean(msg.active),
            color: msg.color ?? null,
            phase: msg.active ? (msg.phase ?? "ai_move") : null
          });
          break;
        }
        case "ai_move": {
          const captured = lastCapturedRef.current;
          lastCapturedRef.current = false;
          setAiThinking((prev) => (prev.active ? { active: false, color: null, phase: null } : prev));
          if (msg.x !== null && msg.y !== null) {
            setRecentStoneFx({
              x: msg.x,
              y: msg.y,
              color: msg.color,
              at: typeof performance !== "undefined" ? performance.now() : Date.now()
            });
          }
          if (settingsRef.current.soundEnabled && msg.gtp.toLowerCase() !== "pass") {
            playStoneSound(captured, msg.color === "W");
          }
          break;
        }
        case "analysis": {
          if (reviewIndexRef.current !== null) {
            setReviewAnalysis(msg);
            clearKingdomWorldCache();
          } else {
            setAnalysis(msg);
            if (msg.analysis_ready) {
              setWinrateHistory((prev) => [...prev.slice(-120), msg.winrate]);
            }
          }
          break;
        }
        case "card_impact": {
          setLastImpact(msg);
          setImpactPopup(msg);
          if (msg.card_progress) {
            const cp = msg.card_progress;
            setProfile((prev) =>
              prev ? { ...prev, cards: { ...prev.cards, [cp.card_id]: cp } } : prev
            );
            setGame((prev) =>
              prev
                ? {
                    ...prev,
                    rogue_evolution: msg.evolution ?? prev.rogue_evolution,
                    rogue_card_progress: cp,
                    rogue_card_levels: { ...(prev.rogue_card_levels ?? {}), [cp.card_id]: cp.level }
                  }
                : prev
            );
          }
          if (impactPopupTimerRef.current !== null) {
            window.clearTimeout(impactPopupTimerRef.current);
          }
          impactPopupTimerRef.current = window.setTimeout(() => {
            setImpactPopup(null);
            impactPopupTimerRef.current = null;
          }, 2800);
          break;
        }
        case "card_evolved": {
          setEvolvedBanner({ card_id: msg.card_id, level: msg.level });
          void refreshProfile();
          if (evolvedTimerRef.current !== null) {
            window.clearTimeout(evolvedTimerRef.current);
          }
          evolvedTimerRef.current = window.setTimeout(() => {
            setEvolvedBanner(null);
            evolvedTimerRef.current = null;
          }, 3400);
          break;
        }
        case "quickthink_armed": {
          setQuickthinkLeft(msg.seconds);
          break;
        }
        case "game_over": {
          awaitingServerMoveRef.current = false;
          setAwaitingServerMove(false);
          setOptimisticMove(null);
          setAiThinking({ active: false, color: null, phase: null });
          const cur = gameRef.current;
          if (settingsRef.current.soundEnabled) {
            const outcome =
              msg.winner === "draw"
                ? "draw"
                : cur && !cur.two_player && !cur.ai_observer
                  ? msg.winner === cur.player_color
                    ? "victory"
                    : "defeat"
                  : "victory";
            playGameOverSound(outcome);
          }
          setGame((prev) => (prev ? { ...prev, game_over: true, winner: msg.winner } : prev));
          if (msg.rank_update) {
            setProfile((prev) => (prev ? { ...prev, rank: msg.rank_update!.after } : prev));
          }
          if (msg.card_progress) {
            const cp = msg.card_progress;
            setProfile((prev) =>
              prev ? { ...prev, cards: { ...prev.cards, [cp.card_id]: cp } } : prev
            );
          }
          void refreshProfile();
          setGameOverInfo({
            winner: msg.winner,
            score: msg.score,
            reason: msg.reason,
            rank_update: msg.rank_update,
            card_progress: msg.card_progress
          });
          break;
        }
        case "engine_not_ready": {
          awaitingServerMoveRef.current = false;
          setAwaitingServerMove(false);
          setOptimisticMove(null);
          setAiThinking({ active: false, color: null, phase: null });
          if (msg.message) {
            pushEvent(
              formatEventMessage(
                pack,
                msg.message,
                msg.key,
                msg.params,
                catalogCardsRef.current,
                settingsRef.current.locale
              ),
              "info",
              true,
              {
                eventKey: msg.key,
                eventParams: msg.params,
                fallbackText: msg.message
              }
            );
          }
          break;
        }
        case "error": {
          awaitingServerMoveRef.current = false;
          setAwaitingServerMove(false);
          setOptimisticMove(null);
          setAiThinking({ active: false, color: null, phase: null });
          const rendered = formatEventMessage(
            pack,
            msg.message,
            msg.key,
            msg.params,
            catalogCardsRef.current,
            settingsRef.current.locale
          );
          pushEvent(rendered, "error", true, {
            eventKey: msg.key,
            eventParams: msg.params,
            fallbackText: msg.message
          });
          break;
        }
        default:
          break;
      }
    };

    const sock = new GameSocket(gameId, handleMsg, setSocketStatus);
    socketRef.current = sock;
    return () => {
      if (cardBannerTimerRef.current !== null) window.clearTimeout(cardBannerTimerRef.current);
      if (impactPopupTimerRef.current !== null) window.clearTimeout(impactPopupTimerRef.current);
      if (evolvedTimerRef.current !== null) window.clearTimeout(evolvedTimerRef.current);
      if (komiShiftTimerRef.current !== null) window.clearTimeout(komiShiftTimerRef.current);
      sock.close();
      socketRef.current = null;
    };
  }, [gameId, pushEvent, refreshProfile, showCardBanner]);

  // QuickThink prompt reporting & countdown ticker
  useEffect(() => {
    const active =
      Boolean(game) &&
      !game!.two_player &&
      !game!.game_over &&
      (game!.rogue_card === "quickthink" || game!.challenge_cards.includes("quickthink")) &&
      game!.rogue_quickthink_stage > 0 &&
      game!.current_player === game!.player_color;
    if (!active) {
      armedQuickthinkKeyRef.current = "";
      setQuickthinkLeft(null);
      return;
    }
    const qtKey = `rq:${game!.move_number}:${game!.rogue_quickthink_stage}`;
    if (armedQuickthinkKeyRef.current !== qtKey) {
      armedQuickthinkKeyRef.current = qtKey;
      socketRef.current?.send({ action: "quickthink_shown", key: qtKey });
    }
  }, [game]);

  useEffect(() => {
    if (quickthinkLeft === null || quickthinkLeft <= 0) return;
    const timer = window.setInterval(() => {
      setQuickthinkLeft((prev) => {
        if (prev === null) return null;
        const next = Math.max(0, Number((prev - 0.1).toFixed(1)));
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [quickthinkLeft !== null]);

  useEffect(() => {
    if (!game || reviewIndex !== null) return;
    const size = game.size;
    if (
      territoryAge.length !== size ||
      territorySignRef.current.length !== size ||
      lastAgedMoveRef.current > game.move_number
    ) {
      territorySignRef.current = createZeroMatrix(size);
      lastAgedMoveRef.current = -1;
      setTerritoryAge(createZeroMatrix(size));
      return;
    }
    if (game.move_number === lastAgedMoveRef.current && lastAgedMoveRef.current >= 0) {
      return;
    }

    const field = resolveTerritoryField(game.board, size, analysis?.ownership ?? []);
    if (lastAgedMoveRef.current === -1 && game.move_number >= 4) {
      const seededAge = estimateMaturityAgeMatrix(game.board, field, size, game.move_number);
      const signs = createZeroMatrix(size);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const val = field[y]?.[x] ?? 0;
          signs[y][x] = Math.abs(val) >= 0.34 ? (val > 0 ? 1 : -1) : 0;
        }
      }
      territorySignRef.current = signs;
      lastAgedMoveRef.current = game.move_number;
      setTerritoryAge(seededAge);
      return;
    }

    const nextAge = createZeroMatrix(size);
    const nextSign = createZeroMatrix(size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const val = field[y]?.[x] ?? 0;
        if (Math.abs(val) < 0.34) {
          nextAge[y][x] = 0;
          nextSign[y][x] = 0;
          continue;
        }
        const sign = val > 0 ? 1 : -1;
        nextSign[y][x] = sign;
        const prevSign = territorySignRef.current[y]?.[x] ?? 0;
        const prevAge = territoryAge[y]?.[x] ?? 0;
        nextAge[y][x] = prevSign === sign ? Math.min(40, prevAge + 1) : 1;
      }
    }
    territorySignRef.current = nextSign;
    lastAgedMoveRef.current = game.move_number;
    setTerritoryAge(nextAge);
  }, [analysis?.ownership, game, reviewIndex, territoryAge]);

  const startNewGame = useCallback((opts: NewGameOptions) => {
    setLastNewGameOpts(opts);
    setNewGameOpen(false);
    setMobileSheetOpen(false);
    setGameOverInfo(null);
    setPendingPoint(null);
    setTargetingMode("none");
    setImportedSgf(null);
    setReviewIndex(null);

    const payload: Record<string, unknown> = {
      action: "new_game",
      size: opts.size,
      komi: opts.komi,
      handicap: opts.handicap,
      player_color: opts.player_color,
      level: opts.level,
      rules: opts.rules,
      difficulty: opts.mode === "normal" || opts.mode === "rogue" || opts.mode === "challenge" ? opts.difficulty : null,
      two_player: opts.mode === "two_player",
      ai_observer: opts.mode === "study",
      rogue:
        opts.mode === "rogue" ||
        opts.mode === "challenge" ||
        (opts.mode === "two_player" && Boolean(opts.twoPlayerRogue ?? true)),
      ranked: opts.mode === "rogue" ? Boolean(opts.ranked ?? true) : false,
      ai_rogue: opts.mode === "rogue" && !(opts.ranked ?? true) ? opts.ai_rogue : false,
      challenge_beta: opts.mode === "challenge",
      ai_style: opts.ai_style,
      ai_level_black: opts.ai_level_black,
      ai_level_white: opts.ai_level_white,
      ai_style_black: opts.ai_style_black,
      ai_style_white: opts.ai_style_white
    };
    if (opts.mode === "challenge") {
      payload.challenge_stage = opts.challenge_stage ?? 1;
      payload.challenge_cards = opts.challenge_cards ?? [];
      payload.challenge_refreshes = opts.challenge_refreshes ?? 2;
      payload.challenge_limits = opts.challenge_limits ?? { undo: 3, hint: 3, coach: 2 };
    }
    socketRef.current?.send(payload);
  }, []);

  const selectDraftCard = useCallback((cardId: string) => {
    socketRef.current?.send({ action: "rogue_select_card", card_id: cardId });
  }, []);

  const rerollDraftOffer = useCallback(() => {
    socketRef.current?.send({ action: "challenge_refresh_offer" });
  }, []);

  const commitPlayPoint = useCallback((hit: BoardHit) => {
    const cur = gameRef.current;
    if (!cur || awaitingServerMoveRef.current) return;
    const activeColor = cur.current_player;
    awaitingServerMoveRef.current = true;
    setAwaitingServerMove(true);
    setOptimisticMove({ x: hit.x, y: hit.y, color: activeColor });
    setRecentStoneFx({
      x: hit.x,
      y: hit.y,
      color: activeColor,
      at: typeof performance !== "undefined" ? performance.now() : Date.now()
    });
    if (settingsRef.current.soundEnabled) {
      playStoneSound(false, activeColor === "W");
    }
    setPendingPoint(null);
    socketRef.current?.send({ action: "play", x: hit.x, y: hit.y });
  }, []);

  const handleBoardSelect = useCallback(
    (hit: BoardHit, isTouchPointer: boolean) => {
      if (!game || reviewIndex !== null || game.game_over || game.ai_observer || awaitingServerMoveRef.current) return;

      if (targetingMode === "seal") {
        socketRef.current?.send({ action: "rogue_seal_point", x: hit.x, y: hit.y });
        return;
      }
      if (targetingMode === "trap") {
        socketRef.current?.send({ action: "rogue_trap_point", x: hit.x, y: hit.y });
        return;
      }
      if (targetingMode === "puppet") {
        setTargetingMode("none");
        socketRef.current?.send({ action: "rogue_use_puppet", x: hit.x, y: hit.y });
        return;
      }
      if (targetingMode === "exchange_from") {
        const activeColor = game.two_player ? game.current_player : game.player_color;
        const oppVal = activeColor === "B" ? 2 : 1;
        if (game.board[hit.y]?.[hit.x] !== oppVal) {
          pushEvent(uiLabel(settings.locale, "errPickEnemyStone"), "error", true, {
            uiKey: "errPickEnemyStone"
          });
          return;
        }
        setExchangeFrom([hit.x, hit.y]);
        setTargetingMode("exchange_to");
        return;
      }
      if (targetingMode === "exchange_to" && exchangeFrom) {
        if (game.board[hit.y]?.[hit.x] !== 0) {
          pushEvent(uiLabel(settings.locale, "errPickEmptyPoint"), "error", true, {
            uiKey: "errPickEmptyPoint"
          });
          return;
        }
        const [fx, fy] = exchangeFrom;
        setExchangeFrom(null);
        setTargetingMode("none");
        socketRef.current?.send({
          action: "rogue_use_exchange",
          from_x: fx,
          from_y: fy,
          to_x: hit.x,
          to_y: hit.y
        });
        return;
      }

      if (!game.two_player && game.current_player !== game.player_color) return;
      if (game.board[hit.y]?.[hit.x] !== 0) return;

      const isCoarsePointer =
        typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);
      const needsConfirm =
        settings.touchConfirm === "always" ||
        (settings.touchConfirm === "auto" && (isTouchPointer || isCoarsePointer));

      if (!needsConfirm) {
        commitPlayPoint(hit);
        return;
      }
      if (pendingPoint && pendingPoint.x === hit.x && pendingPoint.y === hit.y) {
        commitPlayPoint(hit);
        return;
      }
      setPendingPoint(hit);
    },
    [
      commitPlayPoint,
      exchangeFrom,
      game,
      pendingPoint,
      pushEvent,
      reviewIndex,
      settings.locale,
      settings.touchConfirm,
      targetingMode
    ]
  );

  const confirmPendingMove = useCallback(() => {
    if (pendingPoint) commitPlayPoint(pendingPoint);
  }, [commitPlayPoint, pendingPoint]);

  const cancelPendingMove = useCallback(() => setPendingPoint(null), []);
  const undoMove = useCallback(() => {
    setPendingPoint(null);
    socketRef.current?.send({ action: "undo" });
  }, []);
  const passTurn = useCallback(() => {
    setPendingPoint(null);
    socketRef.current?.send({ action: "pass" });
  }, []);
  const requestHint = useCallback(() => {
    socketRef.current?.send({ action: "request_hint" });
  }, []);
  const scoreGame = useCallback(() => {
    socketRef.current?.send({ action: "score" });
  }, []);
  const resignGame = useCallback(() => {
    socketRef.current?.send({ action: "resign" });
  }, []);

  const triggerActiveSkill = useCallback(
    (cardId?: string) => {
      const cid = cardId ?? game?.rogue_card;
      if (!game || !cid) return;
      if (cid === "twin") {
        socketRef.current?.send({ action: "rogue_use_twin" });
      } else if (cid === "coach_mode") {
        socketRef.current?.send({ action: "rogue_use_coach" });
      } else if (cid === "puppet") {
        setTargetingMode((prev) => (prev === "puppet" ? "none" : "puppet"));
      } else if (cid === "exchange") {
        setExchangeFrom(null);
        setTargetingMode((prev) => (prev === "exchange_from" ? "none" : "exchange_from"));
      }
    },
    [game]
  );

  const cancelTargeting = useCallback(() => {
    setTargetingMode("none");
    setExchangeFrom(null);
  }, []);

  const proceedNextChallengeStage = useCallback(() => {
    if (!game || !game.challenge_beta) return;
    const nextStage = Math.min(5, (game.challenge_stage || 1) + 1);
    startNewGame({
      ...lastNewGameOpts,
      mode: "challenge",
      challenge_stage: nextStage,
      challenge_cards: game.challenge_cards,
      challenge_refreshes: game.challenge_refreshes,
      challenge_limits: game.challenge_limits
    });
  }, [game, lastNewGameOpts, startNewGame]);

  // Review / SGF display computation
  const reviewMoves = importedSgf ? importedSgf.moves : game?.moves_list ?? null;
  const reviewSize: BoardSize = importedSgf ? importedSgf.size : game?.size ?? 19;
  const reviewKomi = importedSgf ? importedSgf.komi : game?.komi ?? 7.5;

  const { displayedBoard, displayedCaptures, displayedLastMove, displayedMovesList } = useMemo(() => {
    if (reviewIndex !== null && reviewMoves) {
      const replayed = replayGoHistory(
        reviewSize,
        importedSgf ? 0 : game?.handicap ?? 0,
        reviewMoves,
        reviewIndex
      );
      return {
        displayedBoard: replayed.board,
        displayedCaptures: replayed.captures,
        displayedLastMove: replayed.lastMove,
        displayedMovesList: reviewMoves.slice(0, reviewIndex)
      };
    }
    if (!game) {
      return {
        displayedBoard: emptyBoard(19),
        displayedCaptures: { B: 0, W: 0 },
        displayedLastMove: null,
        displayedMovesList: [] as [StoneColor, string][]
      };
    }
    if (
      optimisticMove &&
      optimisticMove.y >= 0 &&
      optimisticMove.y < game.size &&
      optimisticMove.x >= 0 &&
      optimisticMove.x < game.size &&
      game.board[optimisticMove.y]?.[optimisticMove.x] === 0
    ) {
      const nextBoard = game.board.map((row) => row.slice());
      nextBoard[optimisticMove.y][optimisticMove.x] = optimisticMove.color === "B" ? 1 : 2;
      const gtp = toGoCoord(optimisticMove.x, optimisticMove.y, game.size);
      return {
        displayedBoard: nextBoard,
        displayedCaptures: game.captures,
        displayedLastMove: [optimisticMove.color, gtp] as [StoneColor, string],
        displayedMovesList: game.moves_list
      };
    }
    return {
      displayedBoard: game.board,
      displayedCaptures: game.captures,
      displayedLastMove: game.last_move,
      displayedMovesList: game.moves_list
    };
  }, [game, importedSgf, optimisticMove, reviewIndex, reviewMoves, reviewSize]);

  const displayedTerritoryAge = useMemo(() => {
    if (reviewIndex === null) return territoryAge;
    const field = resolveTerritoryField(displayedBoard, reviewSize, reviewAnalysis?.ownership ?? []);
    return estimateMaturityAgeMatrix(displayedBoard, field, reviewSize, reviewIndex);
  }, [displayedBoard, reviewAnalysis?.ownership, reviewIndex, reviewSize, territoryAge]);

  const setReviewStep = useCallback(
    (step: number | null) => {
      clearKingdomWorldCache();
      setReviewAnalysis(null);
      if (step === null) {
        if (importedSgf) setImportedSgf(null);
        setReviewIndex(null);
        return;
      }
      const total = reviewMoves?.length ?? 0;
      setReviewIndex(Math.max(0, Math.min(total, step)));
    },
    [importedSgf, reviewMoves]
  );

  const analyzeCurrentReview = useCallback(() => {
    if (reviewIndex === null || !reviewMoves) return;
    socketRef.current?.send({
      action: "load_position",
      size: reviewSize,
      komi: reviewKomi,
      moves: reviewMoves.slice(0, reviewIndex)
    });
  }, [reviewIndex, reviewKomi, reviewMoves, reviewSize]);

  const importSgfText = useCallback(
    (text: string) => {
      const parsed = parseSgf(text);
      if (parsed.moves.length === 0) {
        pushEvent(uiLabel(settings.locale, "errSgfNoMoves"), "error", true, {
          uiKey: "errSgfNoMoves"
        });
        return;
      }
      clearKingdomWorldCache();
      setImportedSgf(parsed);
      setReviewAnalysis(null);
      setMapSeed(createMapSeed());
      setReviewIndex(parsed.moves.length);
      setNewGameOpen(false);
      setMobileSheetOpen(false);
      pushEvent(
        uiLabel(settings.locale, "eventSgfLoaded", { size: parsed.size, n: parsed.moves.length }),
        "good",
        true,
        {
          uiKey: "eventSgfLoaded",
          uiVars: { size: parsed.size, n: parsed.moves.length }
        }
      );
    },
    [pushEvent, settings.locale]
  );

  const exportCurrentSgf = useCallback(() => {
    const moves = reviewMoves ?? game?.moves_list ?? [];
    const content = buildClientSgf(reviewSize, reviewKomi, moves);
    downloadSgfFile(`rogue-go-${gameId}.sgf`, content);
  }, [game?.moves_list, gameId, reviewKomi, reviewMoves, reviewSize]);

  const restartKataGo = useCallback(async () => {
    await postControlAction("/restart_katago", status?.desktop_exit_token);
    await refreshStatus();
  }, [refreshStatus, status?.desktop_exit_token]);

  const stopKataGo = useCallback(async () => {
    await postControlAction("/stop_katago", status?.desktop_exit_token);
    await refreshStatus();
  }, [refreshStatus, status?.desktop_exit_token]);

  const updateIdleTimeout = useCallback(
    async (seconds: number) => {
      await postIdleTimeout(seconds, status?.desktop_exit_token);
      await refreshStatus();
    },
    [refreshStatus, status?.desktop_exit_token]
  );

  const exitDesktopApp = useCallback(async () => {
    if (!status?.desktop_exit_token) return;
    await postControlAction("/desktop_exit", status.desktop_exit_token);
  }, [status?.desktop_exit_token]);

  const coachBusy = Boolean(game && !game.two_player && (game.rogue_coach_moves_left ?? 0) > 0);
  const waitingForOpponent = Boolean(
    game &&
      !game.game_over &&
      reviewIndex === null &&
      (aiThinking.active ||
        awaitingServerMove ||
        (!game.two_player &&
          !game.ai_observer &&
          (game.current_player === game.ai_color || coachBusy)))
  );
  const waitingPhase: AiThinkingPhase | null = aiThinking.active
    ? aiThinking.phase ?? "ai_move"
    : coachBusy
      ? "coach_move"
      : waitingForOpponent
        ? "ai_move"
        : null;

  const value: GameContextValue = {
    status,
    gpu,
    ranks,
    catalogCards,
    disabledCardIds,
    profile,
    refreshProfile,
    resetPlayerProfile,
    localePack,
    settings,
    updateSettings,
    socketStatus,
    gameId,
    game,
    analysis,
    reviewAnalysis,
    mapSeed,
    territoryAge: displayedTerritoryAge,
    winrateHistory,
    pendingOffer,
    sealRemaining,
    targetingMode,
    exchangeFrom,
    pendingPoint,
    awaitingServerMove,
    aiThinking,
    waitingForOpponent,
    waitingPhase,
    recentStoneFx,
    quickthinkLeft,
    lastImpact,
    impactPopup,
    cardBanner,
    evolvedBanner,
    initialKomi,
    komiShiftFx,
    events,
    toasts,
    dismissToast,
    gameOverInfo,
    lastNewGameOpts,
    reviewMoves,
    reviewSize,
    reviewKomi,
    reviewIndex,
    displayedBoard,
    displayedCaptures,
    displayedLastMove,
    displayedMovesList,
    setReviewStep,
    analyzeCurrentReview,
    importSgfText,
    exportCurrentSgf,
    newGameOpen,
    setNewGameOpen,
    settingsOpen,
    setSettingsOpen,
    wikiOpen,
    setWikiOpen,
    mobileSheetOpen,
    setMobileSheetOpen,
    closeGameOverModal: () => setGameOverInfo(null),
    startNewGame,
    selectDraftCard,
    rerollDraftOffer,
    handleBoardSelect,
    confirmPendingMove,
    cancelPendingMove,
    undoMove,
    passTurn,
    requestHint,
    scoreGame,
    resignGame,
    triggerActiveSkill,
    cancelTargeting,
    proceedNextChallengeStage,
    restartKataGo,
    stopKataGo,
    updateIdleTimeout,
    exitDesktopApp
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used inside GameProvider");
  return ctx;
}
