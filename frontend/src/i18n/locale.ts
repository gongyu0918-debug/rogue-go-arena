import type { CatalogCardConfig, GameState, LocaleCode } from "../contracts/protocol";

export interface LocalePack {
  locale: LocaleCode;
  name: string;
  phrases: Record<string, string>;
  rankGroups?: Record<string, string>;
  cardMeta?: Record<string, string>;
  cards?: {
    rogue?: Record<string, { name?: string; desc?: string; summary?: string }>;
  };
  eventTerms?: Record<string, string>;
  events?: Record<string, string>;
}

export const SUPPORTED_LOCALES: { code: LocaleCode; label: string }[] = [
  { code: "zh-CN", label: "简体中文" },
  { code: "zh-TW", label: "繁體中文" },
  { code: "en-US", label: "English" },
  { code: "ja-JP", label: "日本語" },
  { code: "ko-KR", label: "한국어" },
  { code: "fr-FR", label: "Français" },
  { code: "de-DE", label: "Deutsch" }
];

const _packCache = new Map<LocaleCode, LocalePack>();

export function detectDefaultLocale(): LocaleCode {
  if (typeof navigator === "undefined") return "zh-CN";
  const lang = navigator.language.toLowerCase();
  if (lang.startsWith("zh-tw") || lang.startsWith("zh-hk") || lang.includes("hant")) return "zh-TW";
  if (lang.startsWith("zh")) return "zh-CN";
  if (lang.startsWith("ja")) return "ja-JP";
  if (lang.startsWith("ko")) return "ko-KR";
  if (lang.startsWith("fr")) return "fr-FR";
  if (lang.startsWith("de")) return "de-DE";
  return "en-US";
}

export async function loadLocalePack(locale: LocaleCode): Promise<LocalePack | null> {
  const cached = _packCache.get(locale);
  if (cached) return cached;
  try {
    const resp = await fetch(`/static/locales/${locale}.json`, { cache: "no-cache" });
    if (!resp.ok) return null;
    const pack = (await resp.json()) as LocalePack;
    _packCache.set(locale, pack);
    return pack;
  } catch {
    return null;
  }
}

export function tPhrase(pack: LocalePack | null, keyOrText: string, fallback?: string): string {
  const mapped = pack?.phrases?.[keyOrText];
  if (mapped) return mapped;
  return fallback ?? keyOrText;
}

export function getCardText(
  pack: LocalePack | null,
  cardId: string,
  catalogCard?: CatalogCardConfig,
  offerFallback?: { name?: string; desc?: string }
): { name: string; desc: string; summary: string } {
  const fromPack = pack?.cards?.rogue?.[cardId];
  const locale = pack?.locale ?? "zh-CN";
  const pickFromCatalog = (field: Record<string, string> | string | undefined): string => {
    if (!field) return "";
    if (typeof field === "string") return field;
    return field[locale] ?? field["zh-CN"] ?? field["en-US"] ?? Object.values(field)[0] ?? "";
  };
  return {
    name: pickFromCatalog(catalogCard?.name) || offerFallback?.name || fromPack?.name || cardId,
    desc: pickFromCatalog(catalogCard?.desc) || offerFallback?.desc || fromPack?.desc || "",
    summary: pickFromCatalog(catalogCard?.summary) || fromPack?.summary || ""
  };
}

const ACTIVE_SKILL_CARDS = new Set(["twin", "puppet", "exchange", "coach_mode"]);

export interface UsableSkill {
  id: string;
  name: string;
  uses: number;
}

export function listUsableSkills(
  game: GameState | null,
  pack: LocalePack | null,
  catalogCards: Record<string, CatalogCardConfig>
): UsableSkill[] {
  if (!game || game.game_over || game.two_player) return [];
  const held = [game.rogue_card, ...(game.challenge_cards ?? [])].filter(
    (cid): cid is string => Boolean(cid)
  );
  const seen = new Set<string>();
  const skills: UsableSkill[] = [];
  for (const cid of held) {
    if (seen.has(cid)) continue;
    seen.add(cid);
    const uses = game.rogue_uses?.[cid] ?? 0;
    if (!ACTIVE_SKILL_CARDS.has(cid) || uses <= 0) continue;
    skills.push({
      id: cid,
      name: getCardText(pack, cid, catalogCards[cid]).name,
      uses
    });
  }
  return skills;
}

function formatParam(
  pack: LocalePack | null,
  key: string,
  kind: string | undefined,
  extraArgs: string[],
  params: Record<string, unknown>
): string {
  const value = params[key];
  const terms = pack?.eventTerms ?? {};

  if (!kind) return value == null ? "" : String(value);
  if (kind === "card") {
    const cid = String(value ?? "");
    return pack?.cards?.rogue?.[cid]?.name ?? cid;
  }
  if (kind === "color") {
    return terms[`color.${String(value ?? "")}`] ?? String(value ?? "");
  }
  if (kind === "corner") {
    return terms[`corner.${String(value ?? "")}`] ?? String(value ?? "");
  }
  if (kind === "set") {
    const list = Array.isArray(value) ? value : [value];
    const sep = terms["list.separator"] ?? "、";
    return list.map((item) => terms[`set.${String(item ?? "")}`] ?? String(item ?? "")).join(sep);
  }
  if (kind === "rank") {
    const rk = String(value ?? "");
    return pack?.phrases?.[rk] ?? rk;
  }
  if (kind === "list") {
    const sep = terms["list.separator"] ?? ", ";
    return Array.isArray(value) ? value.map(String).join(sep) : String(value ?? "");
  }
  if (kind === "chain") {
    return Array.isArray(value) ? value.map(String).join(" -> ") : String(value ?? "");
  }
  if (kind === "pl") {
    const count = Number(value ?? 0);
    const [singular = "", plural = singular] = extraArgs;
    return count === 1 ? singular : plural;
  }
  return value == null ? "" : String(value);
}

export function formatEventMessage(
  pack: LocalePack | null,
  fallbackText: string,
  eventKey?: string,
  params?: Record<string, unknown>
): string {
  if (!eventKey) {
    return tPhrase(pack, fallbackText, fallbackText);
  }
  const template = pack?.events?.[eventKey];
  if (!template) {
    return tPhrase(pack, fallbackText, fallbackText);
  }
  const safeParams = params ?? {};
  return template.replace(/\{([a-zA-Z0-9_]+)(?:\|([^}]+))?\}/g, (_match, rawKey: string, pipeSpec?: string) => {
    if (!pipeSpec) {
      return formatParam(pack, rawKey, undefined, [], safeParams);
    }
    const [kind, ...rest] = pipeSpec.split(":");
    return formatParam(pack, rawKey, kind, rest, safeParams);
  });
}

const UI_LABELS: Record<LocaleCode, Record<string, string>> = {
  "zh-CN": {
    newGame: "新局",
    undo: "悔棋",
    pass: "虚手",
    hint: "提示",
    more: "更多",
    score: "数目",
    resign: "认输",
    settings: "设置",
    wiki: "图鉴",
    cardEditor: "卡库实验室",
    confirmMove: "确认落子",
    cancel: "取消",
    pickCardPrompt: "选择一张 Rogue 卡牌强化本局",
    pickThisCard: "选择此卡",
    reroll: "换一批",
    sealHint: "请在棋盘点击 {n} 个红框禁区点位",
    puppetHint: "请点击棋盘上一个空点作为 AI 被迫下一手",
    exchangeFromHint: "步骤 1/2：点击一颗对方棋子",
    exchangeToHint: "步骤 2/2：点击一个空点将棋子挪过去",
    reviewMode: "复盘模式",
    exitReview: "返回对局",
    importSgf: "导入 SGF",
    exportSgf: "导出 SGF",
    lanShare: "局域网联机 / 手机访问",
    copy: "复制",
    copied: "已复制",
    touchConfirmLabel: "触屏落子二次确认",
    touchAuto: "自动 (触屏设备开启)",
    touchAlways: "总是开启",
    touchOff: "直接落子",
    boardThemeLabel: "棋盘材质",
    soundLabel: "落子音效",
    coordsLabel: "显示坐标",
    moveNumsLabel: "显示手数",
    ownershipLabel: "领地热力图",
    hintsLabel: "推荐选点",
    noCard: "暂无卡牌（普通对局）",
    engineReady: "KataGo 就绪",
    engineOffline: "离线双人 / 无引擎",
    engineBusy: "引擎启动中",
    desktopExit: "关闭程序"
  },
  "zh-TW": {
    newGame: "新局",
    undo: "悔棋",
    pass: "虛手",
    hint: "提示",
    more: "更多",
    score: "數目",
    resign: "認輸",
    settings: "設定",
    wiki: "圖鑑",
    cardEditor: "卡庫實驗室",
    confirmMove: "確認落子",
    cancel: "取消",
    pickCardPrompt: "選擇一張 Rogue 卡牌強化本局",
    pickThisCard: "選擇此卡",
    reroll: "換一批",
    sealHint: "請在棋盤點擊 {n} 個禁區點位",
    puppetHint: "請點擊一個空點作為 AI 被迫下一手",
    exchangeFromHint: "步驟 1/2：點擊一顆對方棋子",
    exchangeToHint: "步驟 2/2：點擊空點將棋子移過去",
    reviewMode: "復盤模式",
    exitReview: "返回對局",
    importSgf: "匯入 SGF",
    exportSgf: "匯出 SGF",
    lanShare: "區域網連線 / 手機存取",
    copy: "複製",
    copied: "已複製",
    touchConfirmLabel: "觸控落子二次確認",
    touchAuto: "自動 (觸控裝置開啟)",
    touchAlways: "總是開啟",
    touchOff: "直接落子",
    boardThemeLabel: "棋盤材質",
    soundLabel: "落子音效",
    coordsLabel: "顯示座標",
    moveNumsLabel: "顯示手數",
    ownershipLabel: "領地熱力圖",
    hintsLabel: "推薦選點",
    noCard: "暫無卡牌（普通對局）",
    engineReady: "KataGo 就緒",
    engineOffline: "離線雙人 / 無引擎",
    engineBusy: "引擎啟動中",
    desktopExit: "關閉程式"
  },
  "en-US": {
    newGame: "New Game",
    undo: "Undo",
    pass: "Pass",
    hint: "Hint",
    more: "More",
    score: "Score",
    resign: "Resign",
    settings: "Settings",
    wiki: "Codex",
    cardEditor: "Card Lab",
    confirmMove: "Play Stone",
    cancel: "Cancel",
    pickCardPrompt: "Draft a Rogue Card for this match",
    pickThisCard: "Select Card",
    reroll: "Reroll",
    sealHint: "Tap {n} intersections to seal from AI",
    puppetHint: "Tap an empty intersection to force AI's next move",
    exchangeFromHint: "Step 1/2: Select an opponent stone",
    exchangeToHint: "Step 2/2: Select an empty destination",
    reviewMode: "Review Mode",
    exitReview: "Back to Game",
    importSgf: "Import SGF",
    exportSgf: "Export SGF",
    lanShare: "LAN / Mobile Access URL",
    copy: "Copy",
    copied: "Copied",
    touchConfirmLabel: "Touch Move Confirmation",
    touchAuto: "Auto (Touch Devices)",
    touchAlways: "Always On",
    touchOff: "Tap Immediately",
    boardThemeLabel: "Board Surface",
    soundLabel: "Stone Sound",
    coordsLabel: "Coordinates",
    moveNumsLabel: "Move Numbers",
    ownershipLabel: "Territory Map",
    hintsLabel: "AI Hints",
    noCard: "Standard Game (No Card)",
    engineReady: "KataGo Ready",
    engineOffline: "Offline / No Engine",
    engineBusy: "Starting Engine",
    desktopExit: "Quit App"
  },
  "ja-JP": {
    newGame: "新規",
    undo: "待った",
    pass: "パス",
    hint: "ヒント",
    more: "その他",
    score: "終局",
    resign: "投了",
    settings: "設定",
    wiki: "図鑑",
    cardEditor: "カード調整",
    confirmMove: "着手確定",
    cancel: "キャンセル",
    pickCardPrompt: "対局を強化するカードを1枚選択",
    pickThisCard: "これを選ぶ",
    reroll: "引き直し",
    sealHint: "盤上で封印する点をあと {n} か所選択",
    puppetHint: "AI に強制する空点を選んでください",
    exchangeFromHint: "手順 1/2: 相手の石を選択",
    exchangeToHint: "手順 2/2: 移動先の空点を選択",
    reviewMode: "検討モード",
    exitReview: "対局に戻る",
    importSgf: "SGF 読込",
    exportSgf: "SGF 保存",
    lanShare: "LAN / モバイル接続 URL",
    copy: "コピー",
    copied: "コピー済",
    touchConfirmLabel: "タッチ着手確認",
    touchAuto: "自動 (タッチ端末)",
    touchAlways: "常に確認",
    touchOff: "即座に打つ",
    boardThemeLabel: "盤面素材",
    soundLabel: "着手音",
    coordsLabel: "座標表示",
    moveNumsLabel: "手数表示",
    ownershipLabel: "地合い予測",
    hintsLabel: "AI 候補手",
    noCard: "通常対局 (カードなし)",
    engineReady: "KataGo 稼働中",
    engineOffline: "オフライン / エンジンなし",
    engineBusy: "エンジン起動中",
    desktopExit: "終了"
  },
  "ko-KR": {
    newGame: "새 대국",
    undo: "무르기",
    pass: "패스",
    hint: "추천수",
    more: "더보기",
    score: "계가",
    resign: "기권",
    settings: "설정",
    wiki: "도감",
    cardEditor: "카드 연구소",
    confirmMove: "착수 확인",
    cancel: "취소",
    pickCardPrompt: "이번 대국을 강화할 로그 카드를 선택하세요",
    pickThisCard: "선택하기",
    reroll: "다시 뽑기",
    sealHint: "바둑판에서 AI 금지점을 {n}곳 선택하세요",
    puppetHint: "AI에게 강제할 빈 교차점을 선택하세요",
    exchangeFromHint: "1/2단계: 상대 돌을 선택하세요",
    exchangeToHint: "2/2단계: 이동할 빈 곳을 선택하세요",
    reviewMode: "복기 모드",
    exitReview: "대국 복귀",
    importSgf: "SGF 불러오기",
    exportSgf: "SGF 저장",
    lanShare: "LAN / 모바일 접속 주소",
    copy: "복사",
    copied: "복사됨",
    touchConfirmLabel: "터치 착수 확인",
    touchAuto: "자동 (터치 기기)",
    touchAlways: "항상 확인",
    touchOff: "즉시 착수",
    boardThemeLabel: "바둑판 재질",
    soundLabel: "착수음",
    coordsLabel: "좌표 표시",
    moveNumsLabel: "수순 표시",
    ownershipLabel: "집 영역",
    hintsLabel: "AI 추천",
    noCard: "일반 대국 (카드 없음)",
    engineReady: "KataGo 준비됨",
    engineOffline: "오프라인 / 엔진 없음",
    engineBusy: "엔진 시작 중",
    desktopExit: "종료"
  },
  "fr-FR": {
    newGame: "Nouveau",
    undo: "Annuler",
    pass: "Passer",
    hint: "Indice",
    more: "Plus",
    score: "Score",
    resign: "Abandon",
    settings: "Réglages",
    wiki: "Cartes",
    cardEditor: "Éditeur",
    confirmMove: "Valider",
    cancel: "Annuler",
    pickCardPrompt: "Choisissez une carte Rogue",
    pickThisCard: "Choisir",
    reroll: "Relancer",
    sealHint: "Sélectionnez {n} points interdits à l'IA",
    puppetHint: "Choisissez le point forcé du prochain coup de l'IA",
    exchangeFromHint: "Étape 1/2 : Sélectionnez une pierre adverse",
    exchangeToHint: "Étape 2/2 : Sélectionnez un point vide",
    reviewMode: "Analyse SGF",
    exitReview: "Retour au jeu",
    importSgf: "Importer SGF",
    exportSgf: "Exporter SGF",
    lanShare: "Accès réseau local / mobile",
    copy: "Copier",
    copied: "Copié",
    touchConfirmLabel: "Confirmation tactile",
    touchAuto: "Auto (Tactile)",
    touchAlways: "Toujours",
    touchOff: "Direct",
    boardThemeLabel: "Goban",
    soundLabel: "Son des pierres",
    coordsLabel: "Coordonnées",
    moveNumsLabel: "Numéros de coups",
    ownershipLabel: "Territoire",
    hintsLabel: "Conseils IA",
    noCard: "Partie standard",
    engineReady: "KataGo prêt",
    engineOffline: "Hors ligne",
    engineBusy: "Démarrage...",
    desktopExit: "Quitter"
  },
  "de-DE": {
    newGame: "Neu",
    undo: "Zurück",
    pass: "Passen",
    hint: "Hinweis",
    more: "Mehr",
    score: "Zählen",
    resign: "Aufgeben",
    settings: "Optionen",
    wiki: "Karten",
    cardEditor: "Editor",
    confirmMove: "Bestätigen",
    cancel: "Abbrechen",
    pickCardPrompt: "Wähle eine Rogue-Karte",
    pickThisCard: "Auswählen",
    reroll: "Neu würfeln",
    sealHint: "Markiere {n} Sperrfelder für die KI",
    puppetHint: "Wähle das Zwangsfeld für den KI-Zug",
    exchangeFromHint: "Schritt 1/2: Gegnerischen Stein wählen",
    exchangeToHint: "Schritt 2/2: Leeres Zielfeld wählen",
    reviewMode: "Analysemodus",
    exitReview: "Zurück zum Spiel",
    importSgf: "SGF laden",
    exportSgf: "SGF speichern",
    lanShare: "LAN / Mobil-Adresse",
    copy: "Kopieren",
    copied: "Kopiert",
    touchConfirmLabel: "Touch-Bestätigung",
    touchAuto: "Auto (Touch)",
    touchAlways: "Immer",
    touchOff: "Direkt",
    boardThemeLabel: "Brett-Design",
    soundLabel: "Stein-Ton",
    coordsLabel: "Koordinaten",
    moveNumsLabel: "Zugnummern",
    ownershipLabel: "Gebiet",
    hintsLabel: "KI-Tipps",
    noCard: "Normales Spiel",
    engineReady: "KataGo bereit",
    engineOffline: "Offline",
    engineBusy: "Startet...",
    desktopExit: "Beenden"
  }
};

export function uiLabel(locale: LocaleCode, key: string, vars?: Record<string, string | number>): string {
  const dict = UI_LABELS[locale] ?? UI_LABELS["zh-CN"];
  let text = dict[key] ?? UI_LABELS["zh-CN"][key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}
