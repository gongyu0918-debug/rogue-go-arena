import type { CatalogCardConfig, GameState, LocaleCode, RankedState, RankTierId, StoneColor } from "../contracts/protocol";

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
  offerFallback?: { name?: string; desc?: string },
  activeLocale?: LocaleCode
): { name: string; desc: string; summary: string } {
  const locale = activeLocale ?? pack?.locale ?? "zh-CN";
  const fromPack = pack && pack.locale === locale ? pack.cards?.rogue?.[cardId] : undefined;
  const pickExact = (field: Record<string, string> | string | undefined): string => {
    if (!field) return "";
    if (typeof field === "string") return field;
    return field[locale] ?? "";
  };
  const pickFallback = (field: Record<string, string> | string | undefined): string => {
    if (!field || typeof field === "string") return "";
    return field["zh-CN"] ?? field["en-US"] ?? Object.values(field)[0] ?? "";
  };
  return {
    name:
      pickExact(catalogCard?.name) ||
      fromPack?.name ||
      pickFallback(catalogCard?.name) ||
      offerFallback?.name ||
      cardId,
    desc:
      pickExact(catalogCard?.desc) ||
      fromPack?.desc ||
      pickFallback(catalogCard?.desc) ||
      offerFallback?.desc ||
      "",
    summary: pickExact(catalogCard?.summary) || fromPack?.summary || pickFallback(catalogCard?.summary) || ""
  };
}

export function tCardCategory(pack: LocalePack | null, locale: LocaleCode, rawCategory?: string): string {
  if (!rawCategory) return uiLabel(locale, "catOther");
  if (rawCategory === "all") return uiLabel(locale, "allCategories");
  return pack?.cardMeta?.[rawCategory] ?? tPhrase(pack, rawCategory, rawCategory);
}

export function formatRankLabel(locale: LocaleCode, pack: LocalePack | null, rank: { id: string; label: string }): string {
  if (rank.id === "standard") return uiLabel(locale, "standardAi");
  const mapped = pack?.phrases?.[rank.label];
  if (mapped) return mapped;

  const kyuMatch = /^(\d+)k$/.exec(rank.id);
  if (kyuMatch) {
    const n = kyuMatch[1];
    switch (locale) {
      case "zh-CN":
        return `${n}级`;
      case "zh-TW":
      case "ja-JP":
        return `${n}級`;
      case "ko-KR":
        return `${n}급`;
      case "en-US":
        return `${n} Kyu`;
      case "fr-FR":
        return `${n}e kyu`;
      case "de-DE":
        return `${n}. Kyu`;
      default:
        return rank.label;
    }
  }

  const amMatch = /^a(\d+)d$/.exec(rank.id);
  if (amMatch) {
    const n = amMatch[1];
    switch (locale) {
      case "zh-CN":
        return `业余${n}段`;
      case "zh-TW":
        return `業餘${n}段`;
      case "ja-JP":
        return `アマ${n}段`;
      case "ko-KR":
        return `아마 ${n}단`;
      case "en-US":
        return `${n} Dan (Am.)`;
      case "fr-FR":
        return `${n}e dan am.`;
      case "de-DE":
        return `${n}. Dan Am.`;
      default:
        return rank.label;
    }
  }

  const proMatch = /^p(\d+)d$/.exec(rank.id);
  if (proMatch) {
    const n = proMatch[1];
    switch (locale) {
      case "zh-CN":
        return `职业${n}段`;
      case "zh-TW":
        return `職業${n}段`;
      case "ja-JP":
        return `プロ${n}段`;
      case "ko-KR":
        return `프로 ${n}단`;
      case "en-US":
        return `${n} Pro`;
      case "fr-FR":
        return `${n}e dan pro`;
      case "de-DE":
        return `${n}. Dan Pro`;
      default:
        return rank.label;
    }
  }

  return rank.label;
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
  catalogCards: Record<string, CatalogCardConfig>,
  activeLocale?: LocaleCode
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
      name: getCardText(pack, cid, catalogCards[cid], undefined, activeLocale).name,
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
  params: Record<string, unknown>,
  catalogCards?: Record<string, CatalogCardConfig>,
  activeLocale?: LocaleCode
): string {
  const value = params[key];
  const terms = pack?.eventTerms ?? {};
  const locale = activeLocale ?? pack?.locale ?? "zh-CN";

  if (!kind) return value == null ? "" : String(value);
  if (kind === "card") {
    const cid = String(value ?? "");
    return getCardText(pack, cid, catalogCards?.[cid], undefined, locale).name;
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
    return formatRankLabel(locale, pack, { id: rk, label: rk });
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
  params?: Record<string, unknown>,
  catalogCards?: Record<string, CatalogCardConfig>,
  activeLocale?: LocaleCode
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
      return formatParam(pack, rawKey, undefined, [], safeParams, catalogCards, activeLocale);
    }
    const [kind, ...rest] = pipeSpec.split(":");
    return formatParam(pack, rawKey, kind, rest, safeParams, catalogCards, activeLocale);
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
    pickCardPrompt: "抽取卡牌",
    pickThisCard: "选择此卡",
    reroll: "换一批",
    sealHint: "点选 {n} 个封印点",
    trapHint: "💀 致命陷阱：点选 1 个伏击陷阱点",
    puppetHint: "点选 AI 落点",
    exchangeFromHint: "点选对方棋子",
    exchangeToHint: "点选空点",
    reviewMode: "复盘",
    exitReview: "返回对局",
    importSgf: "导入 SGF",
    exportSgf: "导出 SGF",
    lanShare: "局域网地址",
    copy: "复制",
    copied: "已复制",
    touchConfirmLabel: "触控确认",
    touchAuto: "自动",
    touchAlways: "开启",
    touchOff: "直落",
    boardThemeLabel: "棋盘材质",
    themeKingdom: "王国海图",
    themeKaya: "Kaya 榧木",
    themeHinoki: "Hinoki 桧木",
    themeWalnut: "Walnut 胡桃",
    themeSlate: "Slate 曜石",
    ownershipStyleLabel: "热力图样式",
    styleKingdom: "王国地图",
    styleTraditional: "传统点阵",
    soundLabel: "落子音效",
    coordsLabel: "显示坐标",
    moveNumsLabel: "显示手数",
    ownershipLabel: "领地热力图",
    hintsLabel: "推荐选点",
    noCard: "无卡牌",
    engineReady: "KataGo 就绪",
    engineOffline: "离线双人",
    engineBusy: "引擎启动中",
    desktopExit: "关闭程序",
    blackTurn: "黑行棋",
    whiteTurn: "白行棋",
    blackWinShort: "黑胜",
    whiteWinShort: "白胜",
    drawShort: "平局",
    moveCount: "第 {n} 手",
    capturesPair: "提子 {b}/{w}",
    playerBlack: "黑方",
    playerWhite: "白方",
    youBlack: "你 (黑)",
    youWhite: "你 (白)",
    aiBlack: "KataGo (黑)",
    aiWhite: "KataGo (白)",
    capShort: "提 {n}",
    komiShort: "贴 {komi}",
    quickthinkTitle: "⚡ 快速思考倒计时",
    useSkillNamed: "发动「{name}」（剩余 {n} 次）",
    useSkill: "发动技能（剩余 {n} 次）",
    lastTrigger: "上次触发：+{g}子 / 消{l}子",
    winrateDelta: "胜率 {d}%",
    challengeProgress: "第 {s}/5 关 · 已携 {c} 张卡",
    challengeTarget: "残局让子 {n} · 贴目 {k}",
    challengeLineup: "阵容：{names}",
    challengeStageLineup: "第 {s}/5 关阵容：{names}",
    erosionShiftLine: "蚕食偏移：贴目 {komi}（累计 {delta}）",
    aiCardLine: "AI 卡牌：{name}",
    blackWinrate: "黑胜率 {n}%",
    evalEven: "均势",
    evalBlackLead: "黑 +{n}",
    evalWhiteLead: "白 +{n}",
    aiAnalyzePos: "AI 分析当前局面",
    standardPlay: "标准对弈",
    readyToStart: "待开局",
    menuToggle: "菜单 ▾",
    matchMenu: "对局菜单",
    languageLabel: "界面语言",
    engineHeading: "KataGo 分析引擎",
    engineStopped: "未运行",
    idle60: "空闲 60 秒释放",
    idle300: "空闲 5 分钟释放",
    idle900: "空闲 15 分钟释放",
    idleNever: "永不自动释放",
    restartEngine: "重启引擎",
    stopEngine: "暂停引擎",
    gpuCpuMode: "CPU 模式",
    gpuUnknown: "未知",
    gpuTierHigh: "高端",
    gpuTierMid: "中端",
    gpuTierEntry: "入门",
    gpuTierLow: "低端",
    idleTimeoutLabel: "空闲释放时间",
    mobileControlsLabel: "移动端操作栏",
    appTitle: "Rogue Go Arena · 肉鸽围棋竞技场",
    newGameTitle: "开始新对局",
    backendReady: "{backend} 就绪",
    modeRogue: "肉鸽对战 AI",
    modeChallenge: "5 关闯关",
    modeNormal: "标准围棋",
    modeStudy: "AI 观战",
    modeTwoPlayer: "本地双人",
    boardSizeLabel: "棋盘路数",
    playAsLabel: "执棋",
    playBlack: "执黑先",
    playWhite: "执白",
    difficultyLabel: "对局难度",
    diffEasy: "轻松 · 14级",
    diffNormal: "标准 · 10级",
    diffHard: "挑战 · 6级",
    diffMaster: "大师 · 3级",
    aiMirrorLabel: "AI 镜像肉鸽",
    aiMirrorToggle: "AI 同步抽卡",
    twoPlayerRogueLabel: "双人肉鸽",
    twoPlayerRogueToggle: "开局抽卡",
    advancedSettings: "高级设置",
    rulesLabel: "规则",
    rulesChinese: "中国规则",
    rulesJapanese: "日本规则",
    komiLabel: "贴目",
    handicapLabel: "让子",
    evenGame: "分先",
    handicapStones: "让 {h} 子",
    aiStyleLabel: "AI 棋风",
    styleBalanced: "均衡",
    styleTerritory: "实地",
    styleInfluence: "厚势",
    styleAttack: "好战",
    styleDefense: "稳健",
    aiRankLabel: "AI 算力段位",
    standardAi: "标准 AI",
    offlineTwoPlayerOnly: "仅支持本地双人",
    startMatch: "开始对局",
    searchCardsPlaceholder: "搜索卡牌...",
    allCategories: "全部",
    catOther: "其他",
    challengeDraftTitle: "第 {s} 关 · 抽取卡牌",
    blackWins: "黑棋获胜",
    whiteWins: "白棋获胜",
    drawResult: "平局",
    reasonResign: "认输",
    reasonTimeout: "超时",
    nextStageBtn: "进入第 {s} 关 →",
    reviewGameBtn: "复盘查看",
    playAgainBtn: "再来一局",
    eventAiCard: "AI 获得卡牌：{name}",
    errPickEnemyStone: "请选择一颗对方棋子",
    errPickEmptyPoint: "请选择一个空点放置",
    errSgfNoMoves: "未在 SGF 文件中解析到有效手顺",
    eventSgfLoaded: "已加载 SGF 棋谱（{size} 路，共 {n} 手）",
    aiThinking: "KataGo 思考中",
    coachThinking: "代练思考中",
    scoringInProgress: "正在结算目数",
    thinkingBadge: "思考中",
    yourTurnShort: "轮到你",
    gameoverVictory: "胜利！",
    gameoverDefeat: "惜败",
    gameoverVictorySub: "精彩一局，棋局由你掌控",
    gameoverChallengeStageSub: "第 {s} 关突破！准备好迎接更强对手",
    gameoverChallengeClearSub: "五关全破！你征服了整座肉鸽擂台",
    gameoverDefeatSub: "胜负乃兵家常事，复盘一局再战",
    gameoverDrawSub: "棋逢对手，难分伯仲",
    gameoverMatchEndSub: "对局已结束，可随时复盘回顾关键变化",
    scoreBlackWinPts: "黑棋胜 {n} 目",
    scoreWhiteWinPts: "白棋胜 {n} 目",
    scoreBlackWinResign: "黑棋中盘胜",
    scoreWhiteWinResign: "白棋中盘胜",
    scoreBlackWinTime: "黑棋超时胜",
    scoreWhiteWinTime: "白棋超时胜",
    scoreDrawLabel: "双方和棋",
    reasonDoublePass: "双方虚手终局",
    reasonScore: "终局数目结算",
    reasonAiResign: "AI 投子认负",
    gameoverStatMoves: "总手数",
    gameoverStatCaptures: "黑/白提子",
    gameoverStatKomi: "最终贴目",
    gameoverStatCard: "本局卡牌",
    tierBronze: "青铜",
    tierSilver: "白银",
    tierGold: "黄金",
    tierPlatinum: "铂金",
    tierEmerald: "翡翠",
    tierDiamond: "钻石",
    tierMaster: "大师",
    tierChallenger: "最强王者",
    rankedModeLabel: "排位模式",
    rankedToggleOn: "排位赛",
    rankedToggleOff: "自由对局",
    rankedPhase1: "阶段 1 · 纯棋力晋升",
    rankedPhase2: "阶段 2 · 棋力 + 贴目让子",
    rankedPhase3: "阶段 3 · 棋力 + 贴目 + AI 卡牌",
    rankedRecord: "{w}胜 {l}负",
    rankedStreak: "{n}连胜",
    rankedExtraKomi: "贴目 +{k}",
    rankedAiCardOn: "AI 抽卡",
    rankedCurrentOpponent: "当前对手：{rank}",
    rankedPromoted: "段位晋升！",
    rankedDemoted: "段位下降",
    rankedLpLabel: "胜点",
    rankedMaxTier: "巅峰段位",
    rankedUnranked: "未定级",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "已升级！",
    profileHeading: "存档与段位",
    profileResetBtn: "重置段位与卡牌存档",
    profileResetConfirm: "确认清空存档？",
    profileResetDone: "存档已重置",
    profileCardsUpgraded: "已强化卡牌：{n}"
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
    pickCardPrompt: "抽取卡牌",
    pickThisCard: "選擇此卡",
    reroll: "換一批",
    sealHint: "點選 {n} 個封印點",
    trapHint: "💀 致命陷阱：點選 1 個伏擊陷阱點",
    puppetHint: "點選 AI 落點",
    exchangeFromHint: "點選對方棋子",
    exchangeToHint: "點選空點",
    reviewMode: "復盤",
    exitReview: "返回對局",
    importSgf: "匯入 SGF",
    exportSgf: "匯出 SGF",
    lanShare: "區域網位址",
    copy: "複製",
    copied: "已複製",
    touchConfirmLabel: "觸控確認",
    touchAuto: "自動",
    touchAlways: "開啟",
    touchOff: "直落",
    boardThemeLabel: "棋盤材質",
    themeKingdom: "王國海圖",
    themeKaya: "Kaya 榧木",
    themeHinoki: "Hinoki 檜木",
    themeWalnut: "Walnut 胡桃",
    themeSlate: "Slate 曜石",
    ownershipStyleLabel: "熱力圖樣式",
    styleKingdom: "王國地圖",
    styleTraditional: "傳統點陣",
    soundLabel: "落子音效",
    coordsLabel: "顯示座標",
    moveNumsLabel: "顯示手數",
    ownershipLabel: "領地熱力圖",
    hintsLabel: "推薦選點",
    noCard: "無卡牌",
    engineReady: "KataGo 就緒",
    engineOffline: "離線雙人",
    engineBusy: "引擎啟動中",
    desktopExit: "關閉程式",
    blackTurn: "黑行棋",
    whiteTurn: "白行棋",
    blackWinShort: "黑勝",
    whiteWinShort: "白勝",
    drawShort: "和棋",
    moveCount: "第 {n} 手",
    capturesPair: "提子 {b}/{w}",
    playerBlack: "黑方",
    playerWhite: "白方",
    youBlack: "你 (黑)",
    youWhite: "你 (白)",
    aiBlack: "KataGo (黑)",
    aiWhite: "KataGo (白)",
    capShort: "提 {n}",
    komiShort: "貼 {komi}",
    quickthinkTitle: "⚡ 快速思考倒數",
    useSkillNamed: "發動「{name}」（剩餘 {n} 次）",
    useSkill: "發動技能（剩餘 {n} 次）",
    lastTrigger: "上次觸發：+{g}子 / 消{l}子",
    winrateDelta: "勝率 {d}%",
    challengeProgress: "第 {s}/5 關 · 已攜 {c} 張卡",
    challengeTarget: "殘局讓子 {n} · 貼目 {k}",
    challengeLineup: "陣容：{names}",
    challengeStageLineup: "第 {s}/5 關陣容：{names}",
    erosionShiftLine: "蠶食偏移：貼目 {komi}（累計 {delta}）",
    aiCardLine: "AI 卡牌：{name}",
    blackWinrate: "黑勝率 {n}%",
    evalEven: "均勢",
    evalBlackLead: "黑 +{n}",
    evalWhiteLead: "白 +{n}",
    aiAnalyzePos: "AI 分析當前局面",
    standardPlay: "標準對弈",
    readyToStart: "待開局",
    menuToggle: "選單 ▾",
    matchMenu: "對局選單",
    languageLabel: "介面語言",
    engineHeading: "KataGo 分析引擎",
    engineStopped: "未執行",
    idle60: "閒置 60 秒釋放",
    idle300: "閒置 5 分鐘釋放",
    idle900: "閒置 15 分鐘釋放",
    idleNever: "永不自動釋放",
    restartEngine: "重啟引擎",
    stopEngine: "暫停引擎",
    gpuCpuMode: "CPU 模式",
    gpuUnknown: "未知",
    gpuTierHigh: "高階",
    gpuTierMid: "中階",
    gpuTierEntry: "入門",
    gpuTierLow: "低階",
    idleTimeoutLabel: "閒置釋放時間",
    mobileControlsLabel: "行動端操作列",
    appTitle: "Rogue Go Arena · 肉鴿圍棋競技場",
    newGameTitle: "開始新對局",
    backendReady: "{backend} 就緒",
    modeRogue: "肉鴿對戰 AI",
    modeChallenge: "5 關闖關",
    modeNormal: "標準圍棋",
    modeStudy: "AI 觀戰",
    modeTwoPlayer: "本地雙人",
    boardSizeLabel: "棋盤路數",
    playAsLabel: "執棋",
    playBlack: "執黑先",
    playWhite: "執白",
    difficultyLabel: "對局難度",
    diffEasy: "輕鬆 · 14級",
    diffNormal: "標準 · 10級",
    diffHard: "挑戰 · 6級",
    diffMaster: "大師 · 3級",
    aiMirrorLabel: "AI 鏡像肉鴿",
    aiMirrorToggle: "AI 同步抽卡",
    twoPlayerRogueLabel: "雙人肉鴿",
    twoPlayerRogueToggle: "開局抽卡",
    advancedSettings: "進階設定",
    rulesLabel: "規則",
    rulesChinese: "中國規則",
    rulesJapanese: "日本規則",
    komiLabel: "貼目",
    handicapLabel: "讓子",
    evenGame: "分先",
    handicapStones: "讓 {h} 子",
    aiStyleLabel: "AI 棋風",
    styleBalanced: "均衡",
    styleTerritory: "實地",
    styleInfluence: "厚勢",
    styleAttack: "好戰",
    styleDefense: "穩健",
    aiRankLabel: "AI 算力段位",
    standardAi: "標準 AI",
    offlineTwoPlayerOnly: "僅支援本地雙人",
    startMatch: "開始對局",
    searchCardsPlaceholder: "搜尋卡牌...",
    allCategories: "全部",
    catOther: "其他",
    challengeDraftTitle: "第 {s} 關 · 抽取卡牌",
    blackWins: "黑棋獲勝",
    whiteWins: "白棋獲勝",
    drawResult: "和棋",
    reasonResign: "認輸",
    reasonTimeout: "超時",
    nextStageBtn: "進入第 {s} 關 →",
    reviewGameBtn: "復盤查看",
    playAgainBtn: "再來一局",
    eventAiCard: "AI 獲得卡牌：{name}",
    errPickEnemyStone: "請選擇一顆對方棋子",
    errPickEmptyPoint: "請選擇一個空點放置",
    errSgfNoMoves: "未在 SGF 檔案中解析到有效手順",
    eventSgfLoaded: "已載入 SGF 棋譜（{size} 路，共 {n} 手）",
    aiThinking: "KataGo 思考中",
    coachThinking: "代練思考中",
    scoringInProgress: "正在結算目數",
    thinkingBadge: "思考中",
    yourTurnShort: "輪到你",
    gameoverVictory: "勝利！",
    gameoverDefeat: "惜敗",
    gameoverVictorySub: "精彩一局，棋局由你掌控",
    gameoverChallengeStageSub: "第 {s} 關突破！準備好迎接更強對手",
    gameoverChallengeClearSub: "五關全破！你征服了整座肉鴿擂台",
    gameoverDefeatSub: "勝負乃兵家常事，復盤一局再戰",
    gameoverDrawSub: "棋逢對手，難分伯仲",
    gameoverMatchEndSub: "對局已結束，可隨時復盤回顧關鍵變化",
    scoreBlackWinPts: "黑棋勝 {n} 目",
    scoreWhiteWinPts: "白棋勝 {n} 目",
    scoreBlackWinResign: "黑棋中盤勝",
    scoreWhiteWinResign: "白棋中盤勝",
    scoreBlackWinTime: "黑棋超時勝",
    scoreWhiteWinTime: "白棋超時勝",
    scoreDrawLabel: "雙方和棋",
    reasonDoublePass: "雙方虛手終局",
    reasonScore: "終局數目結算",
    reasonAiResign: "AI 投子認負",
    gameoverStatMoves: "總手數",
    gameoverStatCaptures: "黑/白提子",
    gameoverStatKomi: "最終貼目",
    gameoverStatCard: "本局卡牌",
    tierBronze: "青銅",
    tierSilver: "白銀",
    tierGold: "黃金",
    tierPlatinum: "白金",
    tierEmerald: "翡翠",
    tierDiamond: "鑽石",
    tierMaster: "大師",
    tierChallenger: "最強王者",
    rankedModeLabel: "排位模式",
    rankedToggleOn: "排位賽",
    rankedToggleOff: "自由對局",
    rankedPhase1: "階段 1 · 純棋力晉升",
    rankedPhase2: "階段 2 · 棋力 + 貼目讓子",
    rankedPhase3: "階段 3 · 棋力 + 貼目 + AI 卡牌",
    rankedRecord: "{w}勝 {l}負",
    rankedStreak: "{n}連勝",
    rankedExtraKomi: "貼目 +{k}",
    rankedAiCardOn: "AI 抽卡",
    rankedCurrentOpponent: "當前對手：{rank}",
    rankedPromoted: "段位晉升！",
    rankedDemoted: "段位下降",
    rankedLpLabel: "勝點",
    rankedMaxTier: "巔峰段位",
    rankedUnranked: "未定級",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "已升級！",
    profileHeading: "存檔與段位",
    profileResetBtn: "重置段位與卡牌存檔",
    profileResetConfirm: "確認清空存檔？",
    profileResetDone: "存檔已重置",
    profileCardsUpgraded: "已強化卡牌：{n}"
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
    pickCardPrompt: "Draft Card",
    pickThisCard: "Select Card",
    reroll: "Reroll",
    sealHint: "Seal {n} points",
    trapHint: "💀 Lethal Trap: pick 1 ambush point",
    puppetHint: "Pick AI move",
    exchangeFromHint: "Pick enemy stone",
    exchangeToHint: "Pick empty point",
    reviewMode: "Review",
    exitReview: "Resume",
    importSgf: "Import SGF",
    exportSgf: "Export SGF",
    lanShare: "LAN URL",
    copy: "Copy",
    copied: "Copied",
    touchConfirmLabel: "Touch Confirm",
    touchAuto: "Auto",
    touchAlways: "Always",
    touchOff: "Direct",
    boardThemeLabel: "Board Surface",
    themeKingdom: "Kingdom Sea",
    themeKaya: "Kaya",
    themeHinoki: "Hinoki",
    themeWalnut: "Walnut",
    themeSlate: "Slate",
    ownershipStyleLabel: "Heatmap Style",
    styleKingdom: "Kingdom Map",
    styleTraditional: "Classic Dots",
    soundLabel: "Stone Sound",
    coordsLabel: "Coordinates",
    moveNumsLabel: "Move Numbers",
    ownershipLabel: "Territory Map",
    hintsLabel: "AI Hints",
    noCard: "No Card",
    engineReady: "KataGo Ready",
    engineOffline: "Offline",
    engineBusy: "Starting Engine",
    desktopExit: "Quit App",
    blackTurn: "Black",
    whiteTurn: "White",
    blackWinShort: "Black Wins",
    whiteWinShort: "White Wins",
    drawShort: "Draw",
    moveCount: "Move {n}",
    capturesPair: "Cap {b}/{w}",
    playerBlack: "Black",
    playerWhite: "White",
    youBlack: "You (B)",
    youWhite: "You (W)",
    aiBlack: "KataGo (B)",
    aiWhite: "KataGo (W)",
    capShort: "Cap {n}",
    komiShort: "Komi {komi}",
    quickthinkTitle: "⚡ Quick Think",
    useSkillNamed: "Use \"{name}\" ({n} left)",
    useSkill: "Activate Skill ({n} left)",
    lastTrigger: "Last: +{g} / -{l}",
    winrateDelta: "WR {d}%",
    challengeProgress: "Stage {s}/5 · {c} cards",
    challengeTarget: "Handicap {n} · Komi {k}",
    challengeLineup: "Deck: {names}",
    challengeStageLineup: "Stage {s}/5 deck: {names}",
    erosionShiftLine: "Erosion shift: komi {komi} ({delta} net)",
    aiCardLine: "AI Card: {name}",
    blackWinrate: "Black {n}%",
    evalEven: "Even",
    evalBlackLead: "B +{n}",
    evalWhiteLead: "W +{n}",
    aiAnalyzePos: "AI Analyze",
    standardPlay: "Standard",
    readyToStart: "Ready",
    menuToggle: "Menu ▾",
    matchMenu: "Match Menu",
    languageLabel: "Language",
    engineHeading: "KataGo Engine",
    engineStopped: "Stopped",
    idle60: "Release after 60s idle",
    idle300: "Release after 5m idle",
    idle900: "Release after 15m idle",
    idleNever: "Keep engine active",
    restartEngine: "Restart Engine",
    stopEngine: "Stop Engine",
    gpuCpuMode: "CPU Mode",
    gpuUnknown: "Unknown",
    gpuTierHigh: "High-end",
    gpuTierMid: "Mid-range",
    gpuTierEntry: "Entry-level",
    gpuTierLow: "Low-end",
    idleTimeoutLabel: "Idle timeout",
    mobileControlsLabel: "Mobile controls",
    appTitle: "Rogue Go Arena",
    newGameTitle: "New Match",
    backendReady: "{backend} Ready",
    modeRogue: "Rogue vs AI",
    modeChallenge: "5-Stage Trial",
    modeNormal: "Classic Go",
    modeStudy: "AI vs AI",
    modeTwoPlayer: "2 Players",
    boardSizeLabel: "Board Size",
    playAsLabel: "Play As",
    playBlack: "Black (1st)",
    playWhite: "White (2nd)",
    difficultyLabel: "Difficulty",
    diffEasy: "Easy · 14k",
    diffNormal: "Normal · 10k",
    diffHard: "Hard · 6k",
    diffMaster: "Master · 3k",
    aiMirrorLabel: "AI Mirror Rogue",
    aiMirrorToggle: "AI drafts too",
    twoPlayerRogueLabel: "2P Rogue",
    twoPlayerRogueToggle: "Opening draft",
    advancedSettings: "Advanced",
    rulesLabel: "Rules",
    rulesChinese: "Chinese",
    rulesJapanese: "Japanese",
    komiLabel: "Komi",
    handicapLabel: "Handicap",
    evenGame: "Even",
    handicapStones: "{h} Stones",
    aiStyleLabel: "AI Style",
    styleBalanced: "Balanced",
    styleTerritory: "Territory",
    styleInfluence: "Influence",
    styleAttack: "Aggressive",
    styleDefense: "Solid",
    aiRankLabel: "AI Rank",
    standardAi: "Standard AI",
    offlineTwoPlayerOnly: "Local 2P Only",
    startMatch: "Start Game",
    searchCardsPlaceholder: "Search cards...",
    allCategories: "All",
    catOther: "Other",
    challengeDraftTitle: "Stage {s} · Draft Card",
    blackWins: "Black Wins",
    whiteWins: "White Wins",
    drawResult: "Draw",
    reasonResign: "Resign",
    reasonTimeout: "Timeout",
    nextStageBtn: "Next Stage ({s}) →",
    reviewGameBtn: "Review Board",
    playAgainBtn: "Play Again",
    eventAiCard: "AI drafted: {name}",
    errPickEnemyStone: "Select an opponent's stone",
    errPickEmptyPoint: "Select an empty intersection",
    errSgfNoMoves: "No valid moves found in SGF",
    eventSgfLoaded: "Loaded SGF ({size}×{size}, {n} moves)",
    aiThinking: "KataGo thinking",
    coachThinking: "Coach thinking",
    scoringInProgress: "Calculating score",
    thinkingBadge: "Thinking",
    yourTurnShort: "Your turn",
    gameoverVictory: "Victory!",
    gameoverDefeat: "Defeat",
    gameoverVictorySub: "Well played — the board is yours.",
    gameoverChallengeStageSub: "Stage {s} cleared! Ready for the next challenger.",
    gameoverChallengeClearSub: "All 5 stages conquered! You mastered the arena.",
    gameoverDefeatSub: "A hard-fought game — review the turning point and strike back.",
    gameoverDrawSub: "An evenly matched battle to the final stone.",
    gameoverMatchEndSub: "Match complete — review the key sequences anytime.",
    scoreBlackWinPts: "Black wins by {n} pts",
    scoreWhiteWinPts: "White wins by {n} pts",
    scoreBlackWinResign: "Black wins by resignation",
    scoreWhiteWinResign: "White wins by resignation",
    scoreBlackWinTime: "Black wins on time",
    scoreWhiteWinTime: "White wins on time",
    scoreDrawLabel: "Draw · Even Score",
    reasonDoublePass: "Both Passed",
    reasonScore: "Final Score Count",
    reasonAiResign: "AI Resigned",
    gameoverStatMoves: "Moves",
    gameoverStatCaptures: "Captures",
    gameoverStatKomi: "Final Komi",
    gameoverStatCard: "Card",
    tierBronze: "Bronze",
    tierSilver: "Silver",
    tierGold: "Gold",
    tierPlatinum: "Platinum",
    tierEmerald: "Emerald",
    tierDiamond: "Diamond",
    tierMaster: "Master",
    tierChallenger: "Challenger",
    rankedModeLabel: "Ladder Mode",
    rankedToggleOn: "Ranked",
    rankedToggleOff: "Free Play",
    rankedPhase1: "Phase 1 · Pure AI Rank",
    rankedPhase2: "Phase 2 · AI Rank + Komi",
    rankedPhase3: "Phase 3 · Rank + Komi + AI Card",
    rankedRecord: "{w}W {l}L",
    rankedStreak: "{n} Streak",
    rankedExtraKomi: "Komi +{k}",
    rankedAiCardOn: "AI Card",
    rankedCurrentOpponent: "Opponent: {rank}",
    rankedPromoted: "Promoted!",
    rankedDemoted: "Demoted",
    rankedLpLabel: "LP",
    rankedMaxTier: "Apex Tier",
    rankedUnranked: "Unranked",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "LEVEL UP!",
    profileHeading: "Rank & Card Save",
    profileResetBtn: "Reset Rank & Card Save",
    profileResetConfirm: "Confirm Reset?",
    profileResetDone: "Save reset",
    profileCardsUpgraded: "Upgraded cards: {n}"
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
    trapHint: "💀 致命の罠：盤上で伏兵点を 1 か所選択",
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
    themeKingdom: "王国海図",
    themeKaya: "榧 (Kaya)",
    themeHinoki: "檜 (Hinoki)",
    themeWalnut: "胡桃 (Walnut)",
    themeSlate: "玄武岩 (Slate)",
    ownershipStyleLabel: "勢力図スタイル",
    styleKingdom: "王国マップ",
    styleTraditional: "伝統ドット",
    soundLabel: "着手音",
    coordsLabel: "座標表示",
    moveNumsLabel: "手数表示",
    ownershipLabel: "地合い予測",
    hintsLabel: "AI 候補手",
    noCard: "通常対局 (カードなし)",
    engineReady: "KataGo 稼働中",
    engineOffline: "オフライン / エンジンなし",
    engineBusy: "エンジン起動中",
    desktopExit: "終了",
    blackTurn: "黒番",
    whiteTurn: "白番",
    blackWinShort: "黒勝",
    whiteWinShort: "白勝",
    drawShort: "持碁",
    moveCount: "{n}手目",
    capturesPair: "アゲハマ {b}/{w}",
    playerBlack: "黒番",
    playerWhite: "白番",
    youBlack: "あなた (黒)",
    youWhite: "あなた (白)",
    aiBlack: "KataGo (黒)",
    aiWhite: "KataGo (白)",
    capShort: "アゲ {n}",
    komiShort: "コミ {komi}",
    quickthinkTitle: "⚡ 早碁タイマー",
    useSkillNamed: "「{name}」発動（残り{n}回）",
    useSkill: "スキル発動（残り{n}回）",
    lastTrigger: "直近発動: +{g} / -{l}",
    winrateDelta: "勝率 {d}%",
    challengeProgress: "ステージ {s}/5 · カード{c}枚",
    challengeTarget: "置石 {n} · コミ {k}",
    challengeLineup: "編成: {names}",
    challengeStageLineup: "ステージ {s}/5 編成: {names}",
    erosionShiftLine: "侵食シフト：コミ {komi}（累計 {delta}）",
    aiCardLine: "AIカード: {name}",
    blackWinrate: "黒勝率 {n}%",
    evalEven: "互角",
    evalBlackLead: "黒 +{n}",
    evalWhiteLead: "白 +{n}",
    aiAnalyzePos: "AI 局面解析",
    standardPlay: "通常対局",
    readyToStart: "対局前",
    menuToggle: "メニュー ▾",
    matchMenu: "対局メニュー",
    languageLabel: "表示言語",
    engineHeading: "KataGo 解析エンジン",
    engineStopped: "停止中",
    idle60: "60秒アイドルで解放",
    idle300: "5分アイドルで解放",
    idle900: "15分アイドルで解放",
    idleNever: "自動解放しない",
    restartEngine: "エンジン再起動",
    stopEngine: "エンジン停止",
    gpuCpuMode: "CPU モード",
    gpuUnknown: "不明",
    gpuTierHigh: "ハイエンド",
    gpuTierMid: "ミドルレンジ",
    gpuTierEntry: "エントリー",
    gpuTierLow: "ローエンド",
    idleTimeoutLabel: "アイドル解放時間",
    mobileControlsLabel: "モバイル操作バー",
    appTitle: "Rogue Go Arena · ローグ囲碁アリーナ",
    newGameTitle: "新規対局",
    backendReady: "{backend} 準備完了",
    modeRogue: "ローグ対AI",
    modeChallenge: "5連戦チャレンジ",
    modeNormal: "通常囲碁",
    modeStudy: "AI観戦",
    modeTwoPlayer: "二人打ち",
    boardSizeLabel: "碁盤サイズ",
    playAsLabel: "手番",
    playBlack: "黒番 (先手)",
    playWhite: "白番",
    difficultyLabel: "難易度",
    diffEasy: "初級 · 14級",
    diffNormal: "標準 · 10級",
    diffHard: "挑戦 · 6級",
    diffMaster: "達人 · 3級",
    aiMirrorLabel: "AIローグ共有",
    aiMirrorToggle: "AIもカードを引く",
    twoPlayerRogueLabel: "2人ローグ",
    twoPlayerRogueToggle: "開始時カード選択",
    advancedSettings: "詳細設定",
    rulesLabel: "ルール",
    rulesChinese: "中国ルール",
    rulesJapanese: "日本ルール",
    komiLabel: "コミ",
    handicapLabel: "置石",
    evenGame: "互先",
    handicapStones: "{h}子局",
    aiStyleLabel: "AI棋風",
    styleBalanced: "バランス",
    styleTerritory: "実利重視",
    styleInfluence: "厚み重視",
    styleAttack: "積極",
    styleDefense: "堅実",
    aiRankLabel: "AI棋力",
    standardAi: "標準 AI",
    offlineTwoPlayerOnly: "2人打ち専用",
    startMatch: "対局開始",
    searchCardsPlaceholder: "カードを検索...",
    allCategories: "すべて",
    catOther: "その他",
    challengeDraftTitle: "ステージ {s} · カード選択",
    blackWins: "黒番勝ち",
    whiteWins: "白番勝ち",
    drawResult: "持碁",
    reasonResign: "中押し",
    reasonTimeout: "時間切れ",
    nextStageBtn: "ステージ {s} へ →",
    reviewGameBtn: "棋譜検討",
    playAgainBtn: "もう一局",
    eventAiCard: "AIがカード獲得: {name}",
    errPickEnemyStone: "相手の石を選択してください",
    errPickEmptyPoint: "空点を選択してください",
    errSgfNoMoves: "SGFに有効な手が見つかりません",
    eventSgfLoaded: "SGF読込完了（{size}路・{n}手）",
    aiThinking: "KataGo 思考中",
    coachThinking: "代打思考中",
    scoringInProgress: "整地計算中",
    thinkingBadge: "思考中",
    yourTurnShort: "あなたの手番",
    gameoverVictory: "勝利！",
    gameoverDefeat: "敗北",
    gameoverVictorySub: "見事な一局、あなたの勝利です。",
    gameoverChallengeStageSub: "ステージ {s} 突破！次の強敵へ挑みましょう。",
    gameoverChallengeClearSub: "全5ステージ制覇！アリーナを完全攻略しました。",
    gameoverDefeatSub: "惜しい一局でした。棋譜を振り返って再挑戦しましょう。",
    gameoverDrawSub: "最後まで互角の名勝負でした。",
    gameoverMatchEndSub: "対局終了。いつでも棋譜検討で振り返れます。",
    scoreBlackWinPts: "黒 {n}目勝ち",
    scoreWhiteWinPts: "白 {n}目勝ち",
    scoreBlackWinResign: "黒 中押し勝ち",
    scoreWhiteWinResign: "白 中押し勝ち",
    scoreBlackWinTime: "黒 時間切れ勝ち",
    scoreWhiteWinTime: "白 時間切れ勝ち",
    scoreDrawLabel: "持碁（引き分け）",
    reasonDoublePass: "両者パス終局",
    reasonScore: "終局整地",
    reasonAiResign: "AI 投了",
    gameoverStatMoves: "総手数",
    gameoverStatCaptures: "アゲハマ",
    gameoverStatKomi: "最終コミ",
    gameoverStatCard: "カード",
    tierBronze: "ブロンズ",
    tierSilver: "シルバー",
    tierGold: "ゴールド",
    tierPlatinum: "プラチナ",
    tierEmerald: "エメラルド",
    tierDiamond: "ダイヤモンド",
    tierMaster: "マスター",
    tierChallenger: "チャレンジャー",
    rankedModeLabel: "ランクモード",
    rankedToggleOn: "ランク戦",
    rankedToggleOff: "フリー対局",
    rankedPhase1: "第1段階 · AI棋力のみ",
    rankedPhase2: "第2段階 · AI棋力 + コミ",
    rankedPhase3: "第3段階 · 棋力 + コミ + AIカード",
    rankedRecord: "{w}勝 {l}敗",
    rankedStreak: "{n}連勝",
    rankedExtraKomi: "コミ +{k}",
    rankedAiCardOn: "AIカード",
    rankedCurrentOpponent: "対戦AI: {rank}",
    rankedPromoted: "昇格！",
    rankedDemoted: "降格",
    rankedLpLabel: "LP",
    rankedMaxTier: "最高ランク",
    rankedUnranked: "未設定",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "レベルアップ！",
    profileHeading: "セーブとランク",
    profileResetBtn: "ランク・カード記録を初期化",
    profileResetConfirm: "本当に初期化？",
    profileResetDone: "初期化しました",
    profileCardsUpgraded: "強化済みカード: {n}"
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
    trapHint: "💀 치명적 함정: 바둑판에서 매복 지점 1곳 선택",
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
    themeKingdom: "왕국 해도",
    themeKaya: "비자나무 (Kaya)",
    themeHinoki: "편백 (Hinoki)",
    themeWalnut: "호두나무 (Walnut)",
    themeSlate: "슬레이트 (Slate)",
    ownershipStyleLabel: "세력도 스타일",
    styleKingdom: "왕국 지도",
    styleTraditional: "전통 점",
    soundLabel: "착수음",
    coordsLabel: "좌표 표시",
    moveNumsLabel: "수순 표시",
    ownershipLabel: "집 영역",
    hintsLabel: "AI 추천",
    noCard: "일반 대국 (카드 없음)",
    engineReady: "KataGo 준비됨",
    engineOffline: "오프라인 / 엔진 없음",
    engineBusy: "엔진 시작 중",
    desktopExit: "종료",
    blackTurn: "흑 차례",
    whiteTurn: "백 차례",
    blackWinShort: "흑승",
    whiteWinShort: "백승",
    drawShort: "무승부",
    moveCount: "{n}수",
    capturesPair: "사석 {b}/{w}",
    playerBlack: "흑",
    playerWhite: "백",
    youBlack: "나 (흑)",
    youWhite: "나 (백)",
    aiBlack: "KataGo (흑)",
    aiWhite: "KataGo (백)",
    capShort: "사석 {n}",
    komiShort: "덤 {komi}",
    quickthinkTitle: "⚡ 퀵 싱크",
    useSkillNamed: "\"{name}\" 발동 (남은 {n}회)",
    useSkill: "스킬 발동 (남은 {n}회)",
    lastTrigger: "직전 발동: +{g} / -{l}",
    winrateDelta: "승률 {d}%",
    challengeProgress: "{s}/5단계 · 카드 {c}장",
    challengeTarget: "접바둑 {n} · 덤 {k}",
    challengeLineup: "덱: {names}",
    challengeStageLineup: "{s}/5단계 덱: {names}",
    erosionShiftLine: "잠식 변화: 덤 {komi} (누적 {delta})",
    aiCardLine: "AI 카드: {name}",
    blackWinrate: "흑 승률 {n}%",
    evalEven: "호각",
    evalBlackLead: "흑 +{n}",
    evalWhiteLead: "백 +{n}",
    aiAnalyzePos: "AI 형세 분석",
    standardPlay: "일반 대국",
    readyToStart: "대기 중",
    menuToggle: "메뉴 ▾",
    matchMenu: "대국 메뉴",
    languageLabel: "언어",
    engineHeading: "KataGo 분석 엔진",
    engineStopped: "중지됨",
    idle60: "유휴 60초 후 해제",
    idle300: "유휴 5분 후 해제",
    idle900: "유휴 15분 후 해제",
    idleNever: "자동 해제 안 함",
    restartEngine: "엔진 재시작",
    stopEngine: "엔진 중지",
    gpuCpuMode: "CPU 모드",
    gpuUnknown: "알 수 없음",
    gpuTierHigh: "고급형",
    gpuTierMid: "중급형",
    gpuTierEntry: "입문형",
    gpuTierLow: "저사양",
    idleTimeoutLabel: "유휴 해제 시간",
    mobileControlsLabel: "모바일 조작 막대",
    appTitle: "Rogue Go Arena · 로그 바둑 아레나",
    newGameTitle: "새 대국 시작",
    backendReady: "{backend} 준비됨",
    modeRogue: "로그 vs AI",
    modeChallenge: "5단계 도전",
    modeNormal: "정통 바둑",
    modeStudy: "AI 관전",
    modeTwoPlayer: "2인 대국",
    boardSizeLabel: "바둑판 크기",
    playAsLabel: "돌 색상",
    playBlack: "흑 (선)",
    playWhite: "백 (후)",
    difficultyLabel: "난이도",
    diffEasy: "쉬움 · 14급",
    diffNormal: "보통 · 10급",
    diffHard: "도전 · 6급",
    diffMaster: "마스터 · 3급",
    aiMirrorLabel: "AI 미러 로그",
    aiMirrorToggle: "AI도 카드 획득",
    twoPlayerRogueLabel: "2인 로그",
    twoPlayerRogueToggle: "시작 시 카드 뽑기",
    advancedSettings: "고급 설정",
    rulesLabel: "규칙",
    rulesChinese: "중국 룰",
    rulesJapanese: "일본 룰",
    komiLabel: "덤",
    handicapLabel: "접바둑",
    evenGame: "맞바둑",
    handicapStones: "{h}점",
    aiStyleLabel: "AI 기풍",
    styleBalanced: "균형",
    styleTerritory: "실리",
    styleInfluence: "두터움",
    styleAttack: "전투",
    styleDefense: "견실",
    aiRankLabel: "AI 기력",
    standardAi: "표준 AI",
    offlineTwoPlayerOnly: "2인 대국만 가능",
    startMatch: "대국 시작",
    searchCardsPlaceholder: "카드 검색...",
    allCategories: "전체",
    catOther: "기타",
    challengeDraftTitle: "{s}단계 · 카드 선택",
    blackWins: "흑 승",
    whiteWins: "백 승",
    drawResult: "무승부",
    reasonResign: "불계",
    reasonTimeout: "시간패",
    nextStageBtn: "{s}단계로 →",
    reviewGameBtn: "복기 보기",
    playAgainBtn: "한 판 더",
    eventAiCard: "AI 카드 획득: {name}",
    errPickEnemyStone: "상대 돌을 선택하세요",
    errPickEmptyPoint: "빈 교차점을 선택하세요",
    errSgfNoMoves: "SGF에서 유효한 수순을 찾지 못했습니다",
    eventSgfLoaded: "SGF 불러옴 ({size}줄, {n}수)",
    aiThinking: "KataGo 수읽기 중",
    coachThinking: "대리 AI 수읽기 중",
    scoringInProgress: "계가 계산 중",
    thinkingBadge: "생각 중",
    yourTurnShort: "내 차례",
    gameoverVictory: "승리!",
    gameoverDefeat: "패배",
    gameoverVictorySub: "멋진 대국! 승리를 거머쥐었습니다.",
    gameoverChallengeStageSub: "{s}단계 돌파! 다음 강적에 도전하세요.",
    gameoverChallengeClearSub: "5단계 올클리어! 아레나를 완전히 정복했습니다.",
    gameoverDefeatSub: "아쉬운 승부였습니다. 복기 후 다시 도전해 보세요.",
    gameoverDrawSub: "끝까지 팽팽한 명승부였습니다.",
    gameoverMatchEndSub: "대국이 종료되었습니다. 복기로 주요 장면을 확인하세요.",
    scoreBlackWinPts: "흑 {n}집 승",
    scoreWhiteWinPts: "백 {n}집 승",
    scoreBlackWinResign: "흑 불계승",
    scoreWhiteWinResign: "백 불계승",
    scoreBlackWinTime: "흑 시간승",
    scoreWhiteWinTime: "백 시간승",
    scoreDrawLabel: "무승부",
    reasonDoublePass: "양측 패스 종국",
    reasonScore: "종국 계가",
    reasonAiResign: "AI 기권",
    gameoverStatMoves: "총 수순",
    gameoverStatCaptures: "사석",
    gameoverStatKomi: "최종 덤",
    gameoverStatCard: "카드",
    tierBronze: "브론즈",
    tierSilver: "실버",
    tierGold: "골드",
    tierPlatinum: "플래티넘",
    tierEmerald: "에메랄드",
    tierDiamond: "다이아몬드",
    tierMaster: "마스터",
    tierChallenger: "챌린저",
    rankedModeLabel: "랭크 모드",
    rankedToggleOn: "랭크전",
    rankedToggleOff: "자유 대국",
    rankedPhase1: "1단계 · 순수 기력 상승",
    rankedPhase2: "2단계 · 기력 + 덤 핸디캡",
    rankedPhase3: "3단계 · 기력 + 덤 + AI 카드",
    rankedRecord: "{w}승 {l}패",
    rankedStreak: "{n}연승",
    rankedExtraKomi: "덤 +{k}",
    rankedAiCardOn: "AI 카드",
    rankedCurrentOpponent: "상대 AI: {rank}",
    rankedPromoted: "승급!",
    rankedDemoted: "강등",
    rankedLpLabel: "LP",
    rankedMaxTier: "최고 티어",
    rankedUnranked: "언랭크",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "레벨 업!",
    profileHeading: "저장 및 랭크",
    profileResetBtn: "랭크·카드 기록 초기화",
    profileResetConfirm: "초기화할까요?",
    profileResetDone: "초기화 완료",
    profileCardsUpgraded: "강화된 카드: {n}"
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
    trapHint: "💀 Piège mortel : choisissez 1 point d'embuscade",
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
    themeKingdom: "Carte Royale",
    themeKaya: "Kaya",
    themeHinoki: "Hinoki",
    themeWalnut: "Noyer",
    themeSlate: "Ardoise",
    ownershipStyleLabel: "Style de territoire",
    styleKingdom: "Carte Royaume",
    styleTraditional: "Points classiques",
    soundLabel: "Son des pierres",
    coordsLabel: "Coordonnées",
    moveNumsLabel: "Numéros de coups",
    ownershipLabel: "Territoire",
    hintsLabel: "Conseils IA",
    noCard: "Partie standard",
    engineReady: "KataGo prêt",
    engineOffline: "Hors ligne",
    engineBusy: "Démarrage...",
    desktopExit: "Quitter",
    blackTurn: "Noir",
    whiteTurn: "Blanc",
    blackWinShort: "Noir gagne",
    whiteWinShort: "Blanc gagne",
    drawShort: "Nulle",
    moveCount: "Coup {n}",
    capturesPair: "Prises {b}/{w}",
    playerBlack: "Noir",
    playerWhite: "Blanc",
    youBlack: "Vous (N)",
    youWhite: "Vous (B)",
    aiBlack: "KataGo (N)",
    aiWhite: "KataGo (B)",
    capShort: "Prises {n}",
    komiShort: "Komi {komi}",
    quickthinkTitle: "⚡ Jeu éclair",
    useSkillNamed: "Activer « {name} » ({n})",
    useSkill: "Activer ({n})",
    lastTrigger: "Dernier : +{g} / -{l}",
    winrateDelta: "Prob. {d}%",
    challengeProgress: "Étape {s}/5 · {c} cartes",
    challengeTarget: "Handicap {n} · Komi {k}",
    challengeLineup: "Cartes : {names}",
    challengeStageLineup: "Étape {s}/5 : {names}",
    erosionShiftLine: "Érosion : komi {komi} ({delta} net)",
    aiCardLine: "Carte IA : {name}",
    blackWinrate: "Noir {n}%",
    evalEven: "Égal",
    evalBlackLead: "N +{n}",
    evalWhiteLead: "B +{n}",
    aiAnalyzePos: "Analyser (IA)",
    standardPlay: "Classique",
    readyToStart: "Prêt",
    menuToggle: "Menu ▾",
    matchMenu: "Menu de partie",
    languageLabel: "Langue",
    engineHeading: "Moteur KataGo",
    engineStopped: "Arrêté",
    idle60: "Libérer après 60s",
    idle300: "Libérer après 5m",
    idle900: "Libérer après 15m",
    idleNever: "Toujours actif",
    restartEngine: "Redémarrer",
    stopEngine: "Arrêter",
    gpuCpuMode: "Mode CPU",
    gpuUnknown: "Inconnu",
    gpuTierHigh: "Haut de gamme",
    gpuTierMid: "Milieu de gamme",
    gpuTierEntry: "Entrée de gamme",
    gpuTierLow: "Bas de gamme",
    idleTimeoutLabel: "Délai d'inactivité",
    mobileControlsLabel: "Commandes mobiles",
    appTitle: "Rogue Go Arena",
    newGameTitle: "Nouvelle partie",
    backendReady: "{backend} prêt",
    modeRogue: "Rogue vs IA",
    modeChallenge: "Défi 5 étapes",
    modeNormal: "Go classique",
    modeStudy: "IA vs IA",
    modeTwoPlayer: "2 Joueurs",
    boardSizeLabel: "Taille",
    playAsLabel: "Couleur",
    playBlack: "Noir (1er)",
    playWhite: "Blanc",
    difficultyLabel: "Difficulté",
    diffEasy: "Facile · 14k",
    diffNormal: "Normal · 10k",
    diffHard: "Difficile · 6k",
    diffMaster: "Maître · 3k",
    aiMirrorLabel: "IA Miroir Rogue",
    aiMirrorToggle: "L'IA tire aussi",
    twoPlayerRogueLabel: "Rogue 2J",
    twoPlayerRogueToggle: "Tirage d'ouverture",
    advancedSettings: "Avancé",
    rulesLabel: "Règles",
    rulesChinese: "Chinoise",
    rulesJapanese: "Japonaise",
    komiLabel: "Komi",
    handicapLabel: "Handicap",
    evenGame: "Égal",
    handicapStones: "{h} pierres",
    aiStyleLabel: "Style IA",
    styleBalanced: "Équilibré",
    styleTerritory: "Territoire",
    styleInfluence: "Influence",
    styleAttack: "Agressif",
    styleDefense: "Solide",
    aiRankLabel: "Niveau IA",
    standardAi: "IA standard",
    offlineTwoPlayerOnly: "2J local uniquement",
    startMatch: "Lancer",
    searchCardsPlaceholder: "Rechercher...",
    allCategories: "Tout",
    catOther: "Autre",
    challengeDraftTitle: "Étape {s} · Tirage",
    blackWins: "Noir gagne",
    whiteWins: "Blanc gagne",
    drawResult: "Nulle",
    reasonResign: "Abandon",
    reasonTimeout: "Temps écoulé",
    nextStageBtn: "Étape {s} →",
    reviewGameBtn: "Analyser",
    playAgainBtn: "Rejouer",
    eventAiCard: "Carte IA : {name}",
    errPickEnemyStone: "Choisissez une pierre adverse",
    errPickEmptyPoint: "Choisissez une intersection libre",
    errSgfNoMoves: "Aucun coup valide dans le SGF",
    eventSgfLoaded: "SGF chargé ({size}×{size}, {n} coups)",
    aiThinking: "KataGo réfléchit",
    coachThinking: "Coach réfléchit",
    scoringInProgress: "Calcul du score",
    thinkingBadge: "Réflexion",
    yourTurnShort: "À vous",
    gameoverVictory: "Victoire !",
    gameoverDefeat: "Défaite",
    gameoverVictorySub: "Superbe partie, la victoire est à vous.",
    gameoverChallengeStageSub: "Étape {s} franchie ! Prêt pour la suite.",
    gameoverChallengeClearSub: "Les 5 étapes conquises ! Vous dominez l'arène.",
    gameoverDefeatSub: "Belle résistance — analysez le tournant et prenez votre revanche.",
    gameoverDrawSub: "Un duel équilibré jusqu'à la dernière pierre.",
    gameoverMatchEndSub: "Partie terminée — analysez les séquences clés à tout moment.",
    scoreBlackWinPts: "Noir gagne de {n} pts",
    scoreWhiteWinPts: "Blanc gagne de {n} pts",
    scoreBlackWinResign: "Noir gagne par abandon",
    scoreWhiteWinResign: "Blanc gagne par abandon",
    scoreBlackWinTime: "Noir gagne au temps",
    scoreWhiteWinTime: "Blanc gagne au temps",
    scoreDrawLabel: "Match nul",
    reasonDoublePass: "Double passe",
    reasonScore: "Décompte final",
    reasonAiResign: "Abandon de l'IA",
    gameoverStatMoves: "Coups",
    gameoverStatCaptures: "Captures",
    gameoverStatKomi: "Komi final",
    gameoverStatCard: "Carte",
    tierBronze: "Bronze",
    tierSilver: "Argent",
    tierGold: "Or",
    tierPlatinum: "Platine",
    tierEmerald: "Émeraude",
    tierDiamond: "Diamant",
    tierMaster: "Maître",
    tierChallenger: "Challenger",
    rankedModeLabel: "Mode classé",
    rankedToggleOn: "Classé",
    rankedToggleOff: "Libre",
    rankedPhase1: "Phase 1 · Niveau IA pur",
    rankedPhase2: "Phase 2 · Niveau IA + Komi",
    rankedPhase3: "Phase 3 · Niveau + Komi + Carte IA",
    rankedRecord: "{w}V {l}D",
    rankedStreak: "{n} série",
    rankedExtraKomi: "Komi +{k}",
    rankedAiCardOn: "Carte IA",
    rankedCurrentOpponent: "Adversaire : {rank}",
    rankedPromoted: "Promotion !",
    rankedDemoted: "Rétrogradé",
    rankedLpLabel: "PL",
    rankedMaxTier: "Rang ultime",
    rankedUnranked: "Non classé",
    cardLevelBadge: "Niv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "NIVEAU +1 !",
    profileHeading: "Sauvegarde et rang",
    profileResetBtn: "Réinitialiser rang et cartes",
    profileResetConfirm: "Confirmer ?",
    profileResetDone: "Réinitialisé",
    profileCardsUpgraded: "Cartes améliorées : {n}"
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
    trapHint: "💀 Tödliche Falle: wähle 1 Hinterhaltspunkt",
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
    themeKingdom: "Königreich",
    themeKaya: "Kaya",
    themeHinoki: "Hinoki",
    themeWalnut: "Nussbaum",
    themeSlate: "Schiefer",
    ownershipStyleLabel: "Gebietsstil",
    styleKingdom: "Königreichskarte",
    styleTraditional: "Klassisch",
    soundLabel: "Stein-Ton",
    coordsLabel: "Koordinaten",
    moveNumsLabel: "Zugnummern",
    ownershipLabel: "Gebiet",
    hintsLabel: "KI-Tipps",
    noCard: "Normales Spiel",
    engineReady: "KataGo bereit",
    engineOffline: "Offline",
    engineBusy: "Startet...",
    desktopExit: "Beenden",
    blackTurn: "Schwarz",
    whiteTurn: "Weiß",
    blackWinShort: "Schwarz siegt",
    whiteWinShort: "Weiß siegt",
    drawShort: "Remis",
    moveCount: "Zug {n}",
    capturesPair: "Gef. {b}/{w}",
    playerBlack: "Schwarz",
    playerWhite: "Weiß",
    youBlack: "Du (S)",
    youWhite: "Du (W)",
    aiBlack: "KataGo (S)",
    aiWhite: "KataGo (W)",
    capShort: "Gef. {n}",
    komiShort: "Komi {komi}",
    quickthinkTitle: "⚡ Blitz-Zug",
    useSkillNamed: "„{name}“ nutzen ({n})",
    useSkill: "Fähigkeit nutzen ({n})",
    lastTrigger: "Letzter: +{g} / -{l}",
    winrateDelta: "Sieg {d}%",
    challengeProgress: "Stufe {s}/5 · {c} Karten",
    challengeTarget: "Vorgabe {n} · Komi {k}",
    challengeLineup: "Deck: {names}",
    challengeStageLineup: "Stufe {s}/5: {names}",
    erosionShiftLine: "Erosion: Komi {komi} ({delta} gesamt)",
    aiCardLine: "KI-Karte: {name}",
    blackWinrate: "Schwarz {n}%",
    evalEven: "Ausgeglichen",
    evalBlackLead: "S +{n}",
    evalWhiteLead: "W +{n}",
    aiAnalyzePos: "KI-Analyse",
    standardPlay: "Standard",
    readyToStart: "Bereit",
    menuToggle: "Menü ▾",
    matchMenu: "Spielmenü",
    languageLabel: "Sprache",
    engineHeading: "KataGo-Engine",
    engineStopped: "Gestoppt",
    idle60: "Nach 60s freigeben",
    idle300: "Nach 5m freigeben",
    idle900: "Nach 15m freigeben",
    idleNever: "Nie freigeben",
    restartEngine: "Neu starten",
    stopEngine: "Stoppen",
    gpuCpuMode: "CPU-Modus",
    gpuUnknown: "Unbekannt",
    gpuTierHigh: "High-End",
    gpuTierMid: "Mittelklasse",
    gpuTierEntry: "Einstieg",
    gpuTierLow: "Basis",
    idleTimeoutLabel: "Leerlauf-Freigabe",
    mobileControlsLabel: "Mobile Steuerung",
    appTitle: "Rogue Go Arena",
    newGameTitle: "Neues Spiel",
    backendReady: "{backend} bereit",
    modeRogue: "Rogue vs KI",
    modeChallenge: "5-Stufen-Lauf",
    modeNormal: "Klassisch",
    modeStudy: "KI vs KI",
    modeTwoPlayer: "2 Spieler",
    boardSizeLabel: "Brettgröße",
    playAsLabel: "Farbe",
    playBlack: "Schwarz",
    playWhite: "Weiß",
    difficultyLabel: "Stufe",
    diffEasy: "Leicht · 14k",
    diffNormal: "Normal · 10k",
    diffHard: "Schwer · 6k",
    diffMaster: "Meister · 3k",
    aiMirrorLabel: "KI-Spiegel-Rogue",
    aiMirrorToggle: "KI zieht auch",
    twoPlayerRogueLabel: "2S Rogue",
    twoPlayerRogueToggle: "Start-Kartenwahl",
    advancedSettings: "Erweitert",
    rulesLabel: "Regeln",
    rulesChinese: "Chinesisch",
    rulesJapanese: "Japanisch",
    komiLabel: "Komi",
    handicapLabel: "Vorgabe",
    evenGame: "Gleichauf",
    handicapStones: "{h} Steine",
    aiStyleLabel: "KI-Stil",
    styleBalanced: "Ausgewogen",
    styleTerritory: "Gebiet",
    styleInfluence: "Einfluss",
    styleAttack: "Aggressiv",
    styleDefense: "Solide",
    aiRankLabel: "KI-Rang",
    standardAi: "Standard-KI",
    offlineTwoPlayerOnly: "Nur 2-Spieler",
    startMatch: "Starten",
    searchCardsPlaceholder: "Karten suchen...",
    allCategories: "Alle",
    catOther: "Sonstige",
    challengeDraftTitle: "Stufe {s} · Kartenwahl",
    blackWins: "Schwarz gewinnt",
    whiteWins: "Weiß gewinnt",
    drawResult: "Remis",
    reasonResign: "Aufgabe",
    reasonTimeout: "Zeitablauf",
    nextStageBtn: "Stufe {s} →",
    reviewGameBtn: "Analyse",
    playAgainBtn: "Nochmal",
    eventAiCard: "KI erhält: {name}",
    errPickEnemyStone: "Gegnerischen Stein wählen",
    errPickEmptyPoint: "Leeres Feld wählen",
    errSgfNoMoves: "Keine gültigen Züge im SGF",
    eventSgfLoaded: "SGF geladen ({size}×{size}, {n} Züge)",
    aiThinking: "KataGo denkt nach",
    coachThinking: "Coach denkt nach",
    scoringInProgress: "Punkte werden gezählt",
    thinkingBadge: "Denkt...",
    yourTurnShort: "Dein Zug",
    gameoverVictory: "Sieg!",
    gameoverDefeat: "Niederlage",
    gameoverVictorySub: "Stark gespielt — die Partie gehört dir.",
    gameoverChallengeStageSub: "Stufe {s} geschafft! Bereit für die nächste Runde.",
    gameoverChallengeClearSub: "Alle 5 Stufen gemeistert! Du hast die Arena erobert.",
    gameoverDefeatSub: "Ein harter Kampf — analysiere den Wendepunkt und fordere Revanche.",
    gameoverDrawSub: "Ein ausgeglichenes Duell bis zum letzten Stein.",
    gameoverMatchEndSub: "Partie beendet — analysiere jederzeit die Schlüsselzüge.",
    scoreBlackWinPts: "Schwarz gewinnt mit {n} Pkt.",
    scoreWhiteWinPts: "Weiß gewinnt mit {n} Pkt.",
    scoreBlackWinResign: "Schwarz gewinnt durch Aufgabe",
    scoreWhiteWinResign: "Weiß gewinnt durch Aufgabe",
    scoreBlackWinTime: "Schwarz gewinnt auf Zeit",
    scoreWhiteWinTime: "Weiß gewinnt auf Zeit",
    scoreDrawLabel: "Unentschieden",
    reasonDoublePass: "Beide gepasst",
    reasonScore: "Endauszählung",
    reasonAiResign: "KI gab auf",
    gameoverStatMoves: "Züge",
    gameoverStatCaptures: "Gefangene",
    gameoverStatKomi: "End-Komi",
    gameoverStatCard: "Karte",
    tierBronze: "Bronze",
    tierSilver: "Silber",
    tierGold: "Gold",
    tierPlatinum: "Platin",
    tierEmerald: "Smaragd",
    tierDiamond: "Diamant",
    tierMaster: "Meister",
    tierChallenger: "Challenger",
    rankedModeLabel: "Ranglistenmodus",
    rankedToggleOn: "Rangliste",
    rankedToggleOff: "Freies Spiel",
    rankedPhase1: "Phase 1 · Nur KI-Stärke",
    rankedPhase2: "Phase 2 · KI-Stärke + Komi",
    rankedPhase3: "Phase 3 · Stärke + Komi + KI-Karte",
    rankedRecord: "{w}S {l}N",
    rankedStreak: "{n} Serie",
    rankedExtraKomi: "Komi +{k}",
    rankedAiCardOn: "KI-Karte",
    rankedCurrentOpponent: "Gegner: {rank}",
    rankedPromoted: "Aufstieg!",
    rankedDemoted: "Abstieg",
    rankedLpLabel: "LP",
    rankedMaxTier: "Spitzenrang",
    rankedUnranked: "Ohne Rang",
    cardLevelBadge: "Lv.{n}",
    cardXpMax: "MAX",
    cardXpProgress: "{xp}/{next}",
    cardMatchXp: "+{n} XP",
    cardLeveledUp: "LEVEL UP!",
    profileHeading: "Spielstand & Rang",
    profileResetBtn: "Rang & Karten zurücksetzen",
    profileResetConfirm: "Wirklich löschen?",
    profileResetDone: "Zurückgesetzt",
    profileCardsUpgraded: "Aufgewertete Karten: {n}"
  }
};

export function uiLabel(locale: LocaleCode, key: string, vars?: Record<string, string | number>): string {
  const dict = UI_LABELS[locale] ?? UI_LABELS["zh-CN"];
  let text = dict[key] ?? UI_LABELS["zh-CN"][key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function formatSkillButtonText(
  locale: LocaleCode,
  skill: UsableSkill,
  totalSkills: number,
  activeCardId: string | null
): string {
  if (totalSkills > 1 || skill.id !== activeCardId) {
    return uiLabel(locale, "useSkillNamed", { name: skill.name, n: skill.uses });
  }
  return uiLabel(locale, "useSkill", { n: skill.uses });
}

export function localizeEngineMessage(
  locale: LocaleCode,
  pack: LocalePack | null,
  status: {
    no_katago?: boolean;
    katago_ready?: boolean;
    engine_phase?: string;
    engine_initializing?: boolean;
    engine_backend?: string | null;
    engine_message?: string;
  } | null | undefined,
  fallbackKey: string = "engineStopped"
): string {
  if (!status) return uiLabel(locale, fallbackKey);
  if (status.no_katago) return uiLabel(locale, "engineOffline");
  if (status.katago_ready) {
    return uiLabel(locale, "backendReady", { backend: status.engine_backend || "KataGo" });
  }
  if (
    status.engine_initializing ||
    status.engine_phase === "initializing" ||
    status.engine_phase === "starting"
  ) {
    return uiLabel(locale, "engineBusy");
  }
  if (status.engine_phase === "stopped" || status.engine_phase === "disabled") {
    return uiLabel(locale, "engineStopped");
  }
  const raw = status.engine_message ?? "";
  if (raw && pack?.phrases?.[raw]) return pack.phrases[raw];
  if (status.engine_phase === "error" && raw) return raw;
  return uiLabel(locale, fallbackKey);
}

export function localizeGpuTier(locale: LocaleCode, tierLabel?: string | null): string {
  if (!tierLabel) return "";
  if (tierLabel === "CPU模式") return uiLabel(locale, "gpuCpuMode");
  if (tierLabel === "未知") return uiLabel(locale, "gpuUnknown");
  if (tierLabel === "高端") return uiLabel(locale, "gpuTierHigh");
  if (tierLabel === "中端") return uiLabel(locale, "gpuTierMid");
  if (tierLabel === "入门") return uiLabel(locale, "gpuTierEntry");
  if (tierLabel === "低端") return uiLabel(locale, "gpuTierLow");
  return tierLabel;
}

export function formatGameOverScore(
  locale: LocaleCode,
  score: string | null | undefined,
  winner: StoneColor | "draw",
  reason?: string
): string {
  const raw = (score ?? "").trim();
  const ptsMatch = /^([BW])\+(\d+(?:\.\d+)?)$/i.exec(raw);
  if (ptsMatch) {
    const side = ptsMatch[1].toUpperCase() as StoneColor;
    const val = Number(ptsMatch[2]);
    if (!Number.isNaN(val) && val === 0) {
      return uiLabel(locale, "scoreDrawLabel");
    }
    const formatted = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
    return uiLabel(locale, side === "B" ? "scoreBlackWinPts" : "scoreWhiteWinPts", { n: formatted });
  }

  const resignMatch = /^([BW])\+(?:R|Resign)$/i.exec(raw);
  if (resignMatch || reason === "resign" || reason === "ai_resign") {
    const side = resignMatch
      ? (resignMatch[1].toUpperCase() as StoneColor)
      : winner === "B" || winner === "W"
        ? winner
        : null;
    if (side) {
      return uiLabel(locale, side === "B" ? "scoreBlackWinResign" : "scoreWhiteWinResign");
    }
  }

  const timeMatch = /^([BW])\+(?:T|Time)$/i.exec(raw);
  if (timeMatch || reason === "timeout") {
    const side = timeMatch
      ? (timeMatch[1].toUpperCase() as StoneColor)
      : winner === "B" || winner === "W"
        ? winner
        : null;
    if (side) {
      return uiLabel(locale, side === "B" ? "scoreBlackWinTime" : "scoreWhiteWinTime");
    }
  }

  if (winner === "draw" || /^(?:0(?:\.0+)?|draw|jigo)$/i.test(raw)) {
    return uiLabel(locale, "scoreDrawLabel");
  }
  if (winner === "B") return uiLabel(locale, "blackWins");
  if (winner === "W") return uiLabel(locale, "whiteWins");
  return uiLabel(locale, "scoreDrawLabel");
}

export function formatGameOverReason(locale: LocaleCode, reason?: string): string {
  if (reason === "double_pass") return uiLabel(locale, "reasonDoublePass");
  if (reason === "score") return uiLabel(locale, "reasonScore");
  if (reason === "resign") return uiLabel(locale, "reasonResign");
  if (reason === "ai_resign") return uiLabel(locale, "reasonAiResign");
  if (reason === "timeout") return uiLabel(locale, "reasonTimeout");
  return "";
}

const TIER_KEY_MAP: Record<RankTierId, string> = {
  bronze: "tierBronze",
  silver: "tierSilver",
  gold: "tierGold",
  platinum: "tierPlatinum",
  emerald: "tierEmerald",
  diamond: "tierDiamond",
  master: "tierMaster",
  challenger: "tierChallenger"
};

export const TIER_IDS_BY_INDEX: RankTierId[] = [
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "challenger"
];

export function divisionRoman(division: number): string {
  if (division === 4) return "IV";
  if (division === 3) return "III";
  if (division === 2) return "II";
  return "I";
}

export function formatTierName(locale: LocaleCode, tierId: RankTierId, roman?: string): string {
  const base = uiLabel(locale, TIER_KEY_MAP[tierId] ?? "tierBronze");
  return roman ? `${base} ${roman}` : base;
}

export function formatRankedPhaseHint(locale: LocaleCode, rank: RankedState): string {
  if (rank.phase === 3) return uiLabel(locale, "rankedPhase3");
  if (rank.phase === 2) return uiLabel(locale, "rankedPhase2");
  return uiLabel(locale, "rankedPhase1");
}

function clampCardLv(level: number): number {
  return Math.max(1, Math.min(5, Math.round(level || 1)));
}

function pickLv<T>(arr: [T, T, T, T, T], level: number): T {
  return arr[clampCardLv(level) - 1];
}

export function formatCardLevelBonus(locale: LocaleCode, cardId: string, level: number): string {
  const lv = clampCardLv(level);
  const zh = locale === "zh-CN" || locale === "zh-TW";
  const ja = locale === "ja-JP";
  const ko = locale === "ko-KR";
  const stonesUnit = zh ? "子" : ja ? "子" : ko ? "개" : "";
  const ptsUnit = zh ? "点" : ja ? "点" : ko ? "곳" : " pts";
  const usesUnit = zh ? "次" : ja ? "回" : ko ? "회" : "x";
  const turnsUnit = zh ? "手" : ja ? "手" : ko ? "수" : "t";

  switch (cardId) {
    case "opening_vanguard": {
      const o = pickLv([1, 1, 2, 2, 3], lv);
      const m = pickLv([0, 1, 0, 1, 0], lv);
      return m > 0
        ? zh ? `5手+${o} · 24手+${m}` : ja ? `5手+${o}・24手+${m}` : ko ? `5수+${o}·24수+${m}` : `M5 +${o} · M24 +${m}`
        : zh ? `5手 +${o}子` : ja ? `5手 +${o}子` : ko ? `5수 +${o}개` : `M5 +${o}`;
    }
    case "grand_opening": {
      const o = pickLv([1, 1, 2, 2, 3], lv);
      const m = pickLv([0, 1, 0, 1, 0], lv);
      return m > 0
        ? zh ? `6手+${o} · 20手+${m}` : ja ? `6手+${o}・20手+${m}` : ko ? `6수+${o}·20수+${m}` : `M6 +${o} · M20 +${m}`
        : zh ? `6手 +${o}子` : ja ? `6手 +${o}子` : ko ? `6수 +${o}개` : `M6 +${o}`;
    }
    case "sanrensei": {
      const b = pickLv([1, 2, 2, 3, 3], lv);
      const d = pickLv([0, 0, 1, 0, 0], lv);
      return d > 0 ? `+${b}${stonesUnit} (+${d}@12)` : `+${b}${stonesUnit || " stn"}`;
    }
    case "corner_enclosure": {
      const c = pickLv([1, 1, 2, 2, 3], lv);
      const d = pickLv([4, 3, 3, 3, 2], lv);
      return zh ? `${c}角 · ${d}手` : ja ? `${c}隅・${d}手` : ko ? `${c}귀·${d}수` : `${c}c · ${d}t`;
    }
    case "joseki_ocd": {
      const t = pickLv([4, 5, 6, 6, 7], lv);
      const h = pickLv([3, 3, 4, 3, 4], lv);
      return `${h}/${t}`;
    }
    case "master_resonance": {
      const h = pickLv([4, 4, 3, 3, 3], lv);
      const m = pickLv([2, 3, 3, 4, 5], lv);
      return `${h}→+${m}${usesUnit}`;
    }
    case "territory_focus":
    case "influence_focus": {
      const mv = pickLv([20, 18, 16, 14, 12], lv);
      const s = pickLv([1, 2, 2, 3, 3], lv);
      return zh ? `${mv}手 +${s}子` : ja ? `${mv}手 +${s}子` : ko ? `${mv}수 +${s}개` : `M${mv} +${s}`;
    }
    case "corner_helper": {
      const req = pickLv([4, 4, 3, 3, 3], lv);
      const maxC = pickLv([2, 3, 3, 4, 4], lv);
      return `${req}→${maxC}c`;
    }
    case "sprout":
    case "foolish_wisdom":
    case "capture_chain":
    case "five_in_row":
      return `≤${pickLv([2, 3, 3, 4, 5], lv)}${usesUnit}`;
    case "iron_wall":
    case "momentum": {
      const st = pickLv([4, 4, 3, 3, 3], lv);
      const mx = pickLv([2, 3, 3, 4, 5], lv);
      return `${st}→${mx}${usesUnit}`;
    }
    case "erosion":
      return `≤${pickLv([2, 3, 4, 5, 6], lv)}${usesUnit}`;
    case "capture_foul":
      return `÷${pickLv([5, 4, 4, 3, 3], lv)}`;
    case "sansan_trap": {
      const mx = pickLv([2, 3, 4, 4, 4], lv);
      const s = pickLv([1, 1, 1, 1, 2], lv);
      return `+${s} · ≤${mx}${usesUnit}`;
    }
    case "lethal_trap": {
      const s = pickLv([1, 2, 2, 3, 3], lv);
      const area = lv >= 4 ? "3×3" : "1×1";
      return `${area} · +${s}${stonesUnit}`;
    }
    case "god_hand":
      return `+${pickLv([1, 2, 2, 3, 3], lv)}${stonesUnit || " stn"}`;
    case "last_stand": {
      const th = pickLv([24, 27, 30, 33, 36], lv);
      const sp = pickLv([1, 1, 2, 2, 3], lv);
      return `<${th}% · +${sp}`;
    }
    case "seal":
      return `🚫 ${pickLv([3, 4, 5, 6, 8], lv)}${ptsUnit}`;
    case "blackhole":
      return `🚫 ${pickLv([9, 13, 17, 21, 25], lv)}${ptsUnit}`;
    case "golden_corner":
      return `🚫 ${pickLv([9, 16, 20, 25, 30], lv)}${ptsUnit}`;
    case "fog": {
      const mv = pickLv([8, 11, 14, 16, 20], lv);
      const p = pickLv([1, 2, 3, 4, 5], lv);
      const side = lv >= 4 ? "5×5" : "3×3";
      return `${side}/${mv}${turnsUnit} · ${p}${ptsUnit}`;
    }
    case "mirror":
      return `${pickLv([12, 18, 24, 30, 38], lv)}%`;
    case "slip":
      return `${pickLv([10, 15, 20, 26, 32], lv)}%`;
    case "dice":
      return `${pickLv([5, 8, 11, 15, 20], lv)}%`;
    case "shadow":
      return `${pickLv([14, 20, 26, 34, 42], lv)}%`;
    case "no_regret":
      return `${pickLv([6, 9, 12, 16, 22], lv)}%`;
    case "twin":
      return `${pickLv([1, 1, 2, 2, 3], lv)}${usesUnit}`;
    case "puppet":
    case "exchange":
      return `${pickLv([1, 2, 2, 3, 3], lv)}${usesUnit}`;
    case "coach_mode":
      return `${pickLv([6, 8, 10, 12, 14], lv)}+${pickLv([3, 4, 4, 5, 6], lv)}${turnsUnit}`;
    default:
      return `Lv.${lv}`;
  }
}
