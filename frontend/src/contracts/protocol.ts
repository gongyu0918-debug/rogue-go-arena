export type BoardSize = 9 | 13 | 19;
export type StoneColor = "B" | "W";
export type GameMode = "rogue" | "challenge" | "normal" | "study" | "two_player";
export type BoardTheme = "kingdom" | "kaya" | "hinoki" | "walnut" | "slate";
export type OwnershipStyle = "kingdom" | "traditional";
export type LocaleCode = "zh-CN" | "zh-TW" | "en-US" | "ja-JP" | "ko-KR" | "fr-FR" | "de-DE";
export type TouchConfirmMode = "auto" | "always" | "off";
export type TargetingMode = "none" | "seal" | "trap" | "puppet" | "exchange_from" | "exchange_to";
export type AiThinkingPhase = "ai_move" | "coach_move" | "scoring";
export type RankTierId =
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "emerald"
  | "diamond"
  | "master"
  | "challenger";

export interface CardProgress {
  card_id: string;
  level: number;
  xp: number;
  next_xp: number | null;
  total_xp: number;
  max_level: number;
  total_triggers: number;
  xp_gained?: number;
  leveled_up?: boolean;
  previous_level?: number;
  match_start_level?: number;
  match_xp_gained?: number;
}

export interface RankedState {
  tier_id: RankTierId;
  tier_index: number;
  division: number;
  division_roman: string;
  linear_index: number;
  ai_level: string;
  extra_komi: number;
  ai_rogue: boolean;
  loss_lp: number;
  phase: number;
  lp: number;
  next_lp: number | null;
  wins: number;
  losses: number;
  draws: number;
  win_streak: number;
  peak_linear_index: number;
  peak_tier_id: RankTierId;
  peak_division_roman: string;
}

export interface RankUpdate {
  outcome: "win" | "loss" | "draw";
  before: RankedState;
  after: RankedState;
  lp_delta: number;
  promoted: boolean;
  demoted: boolean;
  win_streak: number;
}

export interface PlayerProfile {
  schema_version: number;
  rank: RankedState;
  cards: Record<string, CardProgress>;
  recent_matches: unknown[];
  profile_path?: string;
}

export interface RecentStoneFx {
  x: number;
  y: number;
  color: StoneColor;
  at: number;
}

export interface KomiShiftFx {
  id: number;
  delta: number;
  komi: number;
  favorable: boolean;
  cardId: string | null;
}

export interface CardEvolution {
  level: number;
  charge: number;
  floor: number;
  next: number | null;
  max_level: number;
}

export interface ChallengeTarget {
  points: number;
  stones: number;
  stone_points: number;
  stage: number;
  difficulty: string;
  cards: number;
}

export interface GameState {
  board: number[][];
  size: BoardSize;
  komi: number;
  rules: "chinese" | "japanese";
  handicap: number;
  current_player: StoneColor;
  player_color: StoneColor;
  ai_color: StoneColor;
  captures: { B: number; W: number };
  ko_point: [number, number, number] | [number, number] | null;
  move_number: number;
  game_over: boolean;
  winner: StoneColor | "draw" | null;
  last_move: [StoneColor, string] | null;
  moves_list: [StoneColor, string][];
  level: string;
  two_player: boolean;
  ai_observer: boolean;
  ai_style: string;
  ai_level_black: string;
  ai_level_white: string;
  ai_style_black: string;
  ai_style_white: string;
  rogue_enabled: boolean;
  rogue_card: string | null;
  rogue_uses: Record<string, number>;
  rogue_seal_points: [number, number][];
  rogue_seal_required?: number;
  rogue_waiting_seal?: boolean;
  rogue_waiting_trap?: boolean;
  rogue_trap_point?: [number, number] | null;
  rogue_trap_sprung?: boolean;
  rogue_puppet_target: [number, number] | null;
  ai_rogue_enabled: boolean;
  ai_rogue_card: string | null;
  ai_rogue_seal_points: [number, number][];
  rogue_joseki_targets: [number, number][];
  rogue_joseki_done: boolean;
  rogue_undo_disabled: boolean;
  rogue_coach_moves_left: number;
  rogue_quickthink_stage: number;
  rogue_methodical_remaining: number;
  rogue_evolution: CardEvolution | null;
  rogue_card_levels?: Record<string, number>;
  rogue_card_progress?: CardProgress | null;
  ranked_rogue?: boolean;
  ranked_tier_index?: number;
  ranked_division?: number;
  ranked_extra_komi?: number;
  rogue_streaks: Record<string, number>;
  rogue_quickthink_seconds: number;
  rogue_handicap_active: boolean;
  rogue_handicap_passes: number;
  challenge_beta: boolean;
  challenge_stage: number;
  difficulty: string | null;
  card_komi_points: number;
  target: ChallengeTarget | null;
  challenge_cards: string[];
  challenge_refreshes: number;
  challenge_limits: { undo: number; hint: number; coach: number };
  challenge_usage: { undo: number; hint: number; coach: number };
  challenge_remaining: { undo: number; hint: number; coach: number };
}

export interface TopMove {
  move: string;
  gtp: string;
  x: number | null;
  y: number | null;
  winrate: number;
  score: number;
  visits: number;
  order: number;
  prior: number;
  pv: string[];
}

export interface AnalysisResult {
  winrate: number;
  score: number;
  top_moves: TopMove[];
  ownership: number[][];
  analysis_ready: boolean;
}

export interface CardOfferItem {
  id: string;
  name: string;
  desc: string;
  icon: string;
  meta?: {
    type?: string;
    effect?: string;
    trigger?: string;
    impact?: string;
    challenge_category?: string;
  };
  i18n?: Record<string, { name?: string; desc?: string }>;
  level?: number;
  xp?: number;
  next_xp?: number | null;
  max_level?: number;
  total_triggers?: number;
}

export interface CatalogCardConfig {
  name?: Record<string, string> | string;
  desc?: Record<string, string> | string;
  summary?: Record<string, string> | string;
  icon?: string;
  uses?: number;
  enabled?: boolean;
  ai_supported?: boolean;
  two_player_supported?: boolean;
  challenge_category?: string;
  offer_weight?: number;
  featured?: boolean;
  value_points?: number;
  meta?: Record<string, string>;
}

export interface CardConfigResponse {
  ok: boolean;
  source: string;
  errors: string[];
  config: {
    cards: {
      rogue: Record<string, CatalogCardConfig>;
    };
    offers?: {
      rogue_disabled?: string[];
      rogue_weights?: Record<string, number>;
    };
  };
}

export interface CardImpactPayload {
  type: "card_impact";
  card_id: string | null;
  stones_gained: number;
  enemy_stones_lost: number;
  komi_gain: number;
  echo_points: [number, number][];
  echo_komi: number;
  evolution: CardEvolution;
  measured: boolean;
  winrate_before?: number;
  winrate_after?: number;
  winrate_delta?: number;
  lead_before?: number;
  lead_after?: number;
  lead_delta?: number;
  card_progress?: CardProgress;
}

export interface AccessUrls {
  local: string[];
  lan: string[];
}

export interface ServerStatus {
  version?: string;
  server_rev: string;
  host: string;
  port: number;
  access_urls: AccessUrls;
  katago_ready: boolean;
  katago_exe: boolean;
  katago_model: boolean;
  katago_model_name: string | null;
  katago_model_loaded: boolean;
  no_katago: boolean;
  cpu_mode: boolean;
  static_ready: boolean;
  engine_phase: string;
  engine_message: string;
  engine_backend: string | null;
  engine_model: string | null;
  engine_last_error: string | null;
  engine_idle_timeout_seconds: number | null;
  engine_idle_seconds: number | null;
  engine_idle_auto_release: boolean | null;
  active_games_count: number;
  desktop_exit_available: boolean;
  desktop_exit_token?: string;
}

export interface GpuInfo {
  name: string;
  vram_mb: number;
  tier: number;
  default_rank: string;
  slow_from: string;
  tier_label: string;
  cpu_mode: boolean;
  large_model: boolean;
}

export interface RankOption {
  id: string;
  value: string;
  label: string;
  visits: number;
}

export interface UiSettings {
  locale: LocaleCode;
  theme: BoardTheme;
  ownershipStyle: OwnershipStyle;
  showCoords: boolean;
  showMoveNumbers: boolean;
  soundEnabled: boolean;
  touchConfirm: TouchConfirmMode;
  showOwnership: boolean;
  showHints: boolean;
}

export interface NewGameOptions {
  mode: GameMode;
  size: BoardSize;
  player_color: StoneColor;
  difficulty: string;
  level: string;
  komi: number;
  handicap: number;
  rules: "chinese" | "japanese";
  ai_rogue: boolean;
  ranked?: boolean;
  twoPlayerRogue?: boolean;
  ai_style: string;
  ai_level_black: string;
  ai_level_white: string;
  ai_style_black: string;
  ai_style_white: string;
  challenge_stage?: number;
  challenge_cards?: string[];
  challenge_refreshes?: number;
  challenge_limits?: { undo: number; hint: number; coach: number };
}

export type WsIncomingMessage =
  | ({ type: "game_start" } & GameState)
  | ({ type: "game_state" } & GameState)
  | ({ type: "reconnected" } & GameState)
  | { type: "reconnect_failed" }
  | ({ type: "analysis" } & AnalysisResult)
  | { type: "ai_thinking"; active: boolean; color?: StoneColor; phase?: AiThinkingPhase }
  | { type: "ai_move"; gtp: string; color: StoneColor; x: number | null; y: number | null }
  | {
      type: "game_over";
      winner: StoneColor | "draw";
      score?: string | null;
      reason?: string;
      rank_update?: RankUpdate;
      card_progress?: CardProgress;
    }
  | { type: "error"; message: string; key?: string; params?: Record<string, unknown> }
  | {
      type: "engine_not_ready";
      phase?: string;
      message?: string;
      key?: string;
      params?: Record<string, unknown>;
      last_error?: string;
      log_tail?: string[];
    }
  | { type: "level_set"; level: string }
  | {
      type: "rogue_offer";
      cards: CardOfferItem[];
      challenge_beta?: boolean;
      challenge_stage?: number;
      refresh_remaining?: number;
    }
  | ({ type: "rogue_card_selected"; card_id: string; name: string; icon: string; waiting_seal: boolean; waiting_trap?: boolean; rogue_seal_required?: number } & GameState)
  | ({ type: "rogue_ai_selected"; card_id: string; name: string; icon: string; desc: string } & GameState)
  | { type: "rogue_event"; msg: string; key?: string; params?: Record<string, unknown> }
  | { type: "rogue_uses_update"; uses: Record<string, number> }
  | { type: "rogue_seal_update"; points: [number, number][]; remaining: number; required: number; selected: number }
  | { type: "rogue_seal_done" }
  | { type: "rogue_trap_done"; point: [number, number] }
  | { type: "quickthink_armed"; key: string; seconds: number }
  | CardImpactPayload
  | ({ type: "card_evolved"; card_id: string | null } & CardEvolution);
