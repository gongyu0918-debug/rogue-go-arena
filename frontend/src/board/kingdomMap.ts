import type { LocaleCode } from "../contracts/protocol";
import type { BoardMetrics } from "./metrics";

export interface Point {
  x: number;
  y: number;
}

export interface RiverPath {
  points: Point[]; // grid coordinates, strictly center -> outward ocean
  widths: number[]; // grid cell units, strictly widening downstream
  isTributary: boolean;
}

export interface KingdomRegion {
  side: 1 | -1; // 1 = Black, -1 = White
  cells: Point[];
  cellSet: Set<string>;
  seed: number;
  meanAge: number;
}

export interface Settlement {
  id: string;
  x: number;
  y: number;
  kind: "city" | "port_city" | "port";
  tier: 1 | 2 | 3;
  side: 1 | -1;
  name: string;
  suburbCells: Point[];
}

interface RoadSpline {
  screenPts: Point[];
  tier: 1 | 2 | 3;
  side: 1 | -1;
}

interface PersistedSettlement {
  id: string;
  x: number;
  y: number;
  kind: "city" | "port_city" | "port";
  tier: 1 | 2 | 3;
  side: 1 | -1;
  names: Record<LocaleCode, string>;
  suburbCells: Point[];
}

type DirCode = "" | "N" | "S" | "E" | "W" | "NE" | "NW" | "SE" | "SW";

interface RegionGeoSignature {
  dirCode: DirCode;
  touchesCoast: boolean;
  hasRiver: boolean;
  isGrand: boolean;
}

interface PersistedRegionLabel {
  id: string;
  seq: number;
  side: 1 | -1;
  anchorX: number;
  anchorY: number;
  geo: RegionGeoSignature;
  names: Record<LocaleCode, string>;
}

interface KingdomWorldState {
  settlements: Map<string, PersistedSettlement>;
  regionLabels: Map<string, PersistedRegionLabel>;
  usedCityNames: Record<LocaleCode, Set<string>>;
  usedPortNames: Record<LocaleCode, Set<string>>;
  usedRegionNames: Record<LocaleCode, Set<string>>;
  nextSeq: number;
}

interface RiverBridge {
  x: number;
  y: number;
  angle: number;
  span: number;
  tier: 1 | 2 | 3;
}

interface CartoLabel {
  text: string;
  x: number;
  y: number;
  kind: "city" | "port" | "region";
  side: 1 | -1;
  fontSize: number;
  priority: number;
  boundsPx?: { minX: number; maxX: number; minY: number; maxY: number };
}

export interface KingdomScene {
  field: number[][];
  regions: KingdomRegion[];
  rivers: RiverPath[];
  settlements: Settlement[];
  roads: RoadSpline[];
  bridges: RiverBridge[];
  labels: CartoLabel[];
}

const ALL_LOCALES: LocaleCode[] = ["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR", "fr-FR", "de-DE"];

const CARTO_SERIF_FONT =
  '"Songti SC", "STSong", "Noto Serif SC", "Noto Serif TC", "Hiragino Mincho ProN", "Yu Mincho", "AppleMyungjo", "Noto Serif KR", Georgia, "Times New Roman", serif';

const BLACK_CITY_POOLS: Record<LocaleCode, string[]> = {
  "zh-CN": [
    "墨渊城", "玄石城", "镇岳城", "曜金城", "黑曜堡", "铁壁城", "星沉城",
    "青铜堡", "古烽城", "苍崖镇", "松烟镇", "玄关城", "断锋堡", "赤铜城"
  ],
  "zh-TW": [
    "墨淵城", "玄石城", "鎮岳城", "曜金城", "黑曜堡", "鐵壁城", "星沉城",
    "青銅堡", "古烽城", "蒼崖鎮", "松煙鎮", "玄關城", "斷鋒堡", "赤銅城"
  ],
  "en-US": [
    "Obsidian Keep", "Ironhold", "Goldspire", "Duskwatch", "Ravenstone",
    "Cragfort", "Bastion Vale", "Ashenford", "Coppergate", "Pinecrest",
    "Blackrock", "Stormwatch", "Forgehold", "Emberwall"
  ],
  "ja-JP": [
    "黒曜城", "鉄壁城", "玄武城", "墨染城", "松風城", "岩倉城", "古峰城",
    "蒼崖砦", "星落城", "赤銅城", "霧隠城", "龍門城", "高嶺城", "深山砦"
  ],
  "ko-KR": [
    "흑요성", "철벽성", "현무성", "진악성", "요금성", "성침성", "청동보",
    "고봉성", "창애진", "송연진", "현관성", "단봉보", "적동성", "암석성"
  ],
  "fr-FR": [
    "Fort-Obsidienne", "Rochefer", "Tour-d'Or", "Val-Sombre", "Corbepierre",
    "Crête-Noire", "Bastion-Gris", "Gué-Cendre", "Porte-Cuivre", "Val-des-Pins",
    "Mont-Faucon", "Garde-Nuit", "Forge-Haute", "Braise-Fort"
  ],
  "de-DE": [
    "Obsidianfeste", "Eisenwacht", "Goldspitze", "Dämmerburg", "Rabenstein",
    "Felsenfeste", "Graubastion", "Aschenfurt", "Kupfertor", "Kiefernhöh",
    "Schwarzfels", "Sturmwacht", "Schmiedeburg", "Glutwall"
  ]
};

const WHITE_CITY_POOLS: Record<LocaleCode, string[]> = {
  "zh-CN": [
    "圣辉城", "霜月城", "白塔城", "银冠城", "玉京城", "云岫城", "天光城",
    "清岚镇", "雪霁城", "晨露镇", "鹤鸣城", "素影堡", "明镜城", "琼台城"
  ],
  "zh-TW": [
    "聖輝城", "霜月城", "白塔城", "銀冠城", "玉京城", "雲岫城", "天光城",
    "清嵐鎮", "雪霽城", "晨露鎮", "鶴鳴城", "素影堡", "明鏡城", "瓊台城"
  ],
  "en-US": [
    "Silvercrest", "Moonspire", "Whitehaven", "Sunspire", "Ivorybrook",
    "Cloudwatch", "Dawnreach", "Frostford", "Mirrorvale", "Brightwall",
    "Starfall", "Pearlkeep", "Mistvale", "Highspire"
  ],
  "ja-JP": [
    "白鷺城", "月影城", "銀嶺城", "玉京城", "朝霧城", "天光城", "雪見城",
    "鶴見城", "明鏡城", "雲海城", "清流城", "桜台城", "瑞雲城", "氷室城"
  ],
  "ko-KR": [
    "성휘성", "상월성", "백탑성", "은관성", "옥경성", "운수성", "천광성",
    "청람진", "설제성", "신로진", "학명성", "소영보", "명경성", "경대성"
  ],
  "fr-FR": [
    "Clairval", "Flèche-Lune", "Havre-Blanc", "Aube-Claire", "Rive-Ivoire",
    "Mont-Nuage", "Givregué", "Val-Miroir", "Mur-d'Argent", "Tour-Étoile",
    "Perle-Fort", "Brume-Douce", "Haute-Flèche", "Lys-d'Or"
  ],
  "de-DE": [
    "Silberkamm", "Mondturm", "Weißhafen", "Sonnenspitze", "Elfenbach",
    "Wolkenwacht", "Morgenreich", "Frostfurt", "Spiegeltal", "Lichtwall",
    "Sternenfall", "Perlenfeste", "Nebeltal", "Hochspitze"
  ]
};

const PORT_CITY_POOLS: Record<LocaleCode, string[]> = {
  "zh-CN": [
    "听涛港", "沧澜港", "潮音港", "白帆港", "望海港", "金锚港",
    "星湾港", "月汐港", "雾灯港", "翡翠港"
  ],
  "zh-TW": [
    "聽濤港", "滄瀾港", "潮音港", "白帆港", "望海港", "金錨港",
    "星灣港", "月汐港", "霧燈港", "翡翠港"
  ],
  "en-US": [
    "Tidewatch Port", "Saltwind Harbor", "White Sail Bay", "Golden Anchor",
    "Starlight Quay", "Mistlight Port", "Seafoam Haven", "Coralcrest",
    "Gullhaven", "Deepwater Quay"
  ],
  "ja-JP": [
    "潮騒港", "白帆港", "望海港", "金錨港", "星湾港",
    "月見港", "霧灯港", "翡翠港", "荒波港", "松島港"
  ],
  "ko-KR": [
    "청도항", "창랑항", "조음항", "백범항", "망해항",
    "금묘항", "성만항", "월석항", "무등항", "비취항"
  ],
  "fr-FR": [
    "Port-Marée", "Havre-Sel", "Baie-Voile", "Ancre-d'Or", "Quai-Étoile",
    "Port-Brume", "Havre-Écume", "Cap-Corail", "Port-Mouette", "Quai-Profond"
  ],
  "de-DE": [
    "Gezeitenhafen", "Salzwindhafen", "Weißsegelbucht", "Goldanker", "Sternenkai",
    "Nebellichthafen", "Gischthafen", "Korallenkap", "Möwenhafen", "Tiefwasserkai"
  ]
};

function createLocaleNameSets(): Record<LocaleCode, Set<string>> {
  return {
    "zh-CN": new Set(),
    "zh-TW": new Set(),
    "en-US": new Set(),
    "ja-JP": new Set(),
    "ko-KR": new Set(),
    "fr-FR": new Set(),
    "de-DE": new Set()
  };
}

const _riverCache = new Map<string, RiverPath[]>();
const _worldCache = new Map<string, KingdomWorldState>();

export function clearKingdomWorldCache(): void {
  _worldCache.clear();
}

/**
 * Light Schmitt-trigger hysteresis: keeps existing settlements and region labels
 * stable against mild (+/-0.08) ownership estimation wobble near 0.34, while allowing any cell
 * that drops toward neutral (< 0.24) or flips to the opponent (< 0) to cleanly drop & evict.
 */
export function stabilizeTerritoryField(
  field: number[][],
  boardSize: number,
  mapSeed: number
): number[][] {
  const world = _worldCache.get(`${mapSeed}:${boardSize}`);
  if (!world || (world.settlements.size === 0 && world.regionLabels.size === 0)) {
    return field;
  }
  let cloned: number[][] | null = null;
  const boostCell = (x: number, y: number, side: 1 | -1) => {
    const val = (cloned ?? field)[y]?.[x] ?? 0;
    if (val * side >= 0.24 && Math.abs(val) < 0.34) {
      if (!cloned) cloned = field.map((row) => row.slice());
      cloned[y][x] = side * 0.36;
    }
  };
  for (const s of world.settlements.values()) {
    boostCell(s.x, s.y, s.side);
    for (const sc of s.suburbCells) boostCell(sc.x, sc.y, s.side);
  }
  for (const rl of world.regionLabels.values()) {
    boostCell(rl.anchorX, rl.anchorY, rl.side);
  }
  return cloned ?? field;
}

function createEmptyWorldState(): KingdomWorldState {
  return {
    settlements: new Map(),
    regionLabels: new Map(),
    usedCityNames: createLocaleNameSets(),
    usedPortNames: createLocaleNameSets(),
    usedRegionNames: createLocaleNameSets(),
    nextSeq: 1
  };
}

function getOrResetWorldState(mapSeed: number, boardSize: number, board: number[][]): KingdomWorldState {
  let totalStones = 0;
  for (let y = 0; y < boardSize && totalStones === 0; y += 1) {
    const row = board[y];
    if (!row) continue;
    for (let x = 0; x < boardSize; x += 1) {
      if ((row[x] ?? 0) !== 0) {
        totalStones = 1;
        break;
      }
    }
  }
  const cacheKey = `${mapSeed}:${boardSize}`;
  if (totalStones === 0) {
    const fresh = createEmptyWorldState();
    _worldCache.set(cacheKey, fresh);
    return fresh;
  }
  let world = _worldCache.get(cacheKey);
  if (!world) {
    if (_worldCache.size >= 8) {
      const oldest = _worldCache.keys().next().value;
      if (oldest !== undefined) _worldCache.delete(oldest);
    }
    world = createEmptyWorldState();
    _worldCache.set(cacheKey, world);
  }
  return world;
}

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

function hash2d(x: number, y: number, salt = 0): number {
  let h =
    Math.imul(x + 374761393, 668265263) ^
    Math.imul(y + 1274126177, 2246822519) ^
    Math.imul(salt + 1, 3266489917);
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function distPointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = wx * vx + wy * vy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function segmentIntersection(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): Point | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, y: ay + t * rY };
  }
  return null;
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
        field[y][x] = Math.sign(diff) * Math.min(0.86, dominance * Math.min(1, total * 0.62));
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

export type KingdomStoneRole = "dead" | "interior" | "frontier";

export function classifyKingdomStone(
  board: number[][],
  field: number[][],
  x: number,
  y: number,
  boardSize: number
): KingdomStoneRole {
  const self = board[y]?.[x] ?? 0;
  if (self !== 1 && self !== 2) return "interior";
  const selfSign = self === 1 ? 1 : -1;
  const opp = self === 1 ? 2 : 1;
  const selfVal = field[y]?.[x] ?? 0;

  if (selfVal * selfSign <= -0.34) {
    return "dead";
  }

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= boardSize || ny >= boardSize) continue;
      const nv = board[ny]?.[nx] ?? 0;
      const nf = field[ny]?.[nx] ?? 0;
      if (nv === opp) {
        // Ignore dead opponent stones sitting firmly inside our own territory
        if (nf * selfSign >= 0.34) continue;
        return "frontier";
      }
      if (nf * selfSign < 0.34) return "frontier";
    }
  }
  return "interior";
}

export function isFrontierStone(
  board: number[][],
  field: number[][],
  x: number,
  y: number,
  boardSize: number
): boolean {
  return classifyKingdomStone(board, field, x, y, boardSize) === "frontier";
}

export function buildIslandPolygon(metrics: BoardMetrics): Point[] {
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

  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    pts.push({
      x: left + corners + (right - left - corners * 2) * t,
      y: top + jitter(t, 0.8) * Math.sin(t * Math.PI)
    });
  }
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    pts.push({
      x: right + jitter(t, 2.3) * Math.sin(t * Math.PI),
      y: top + corners + (bottom - top - corners * 2) * t
    });
  }
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    pts.push({
      x: right - corners - (right - left - corners * 2) * t,
      y: bottom + jitter(t, 4.1) * Math.sin(t * Math.PI)
    });
  }
  for (let i = 0; i <= perSide; i += 1) {
    const t = i / perSide;
    pts.push({
      x: left + jitter(t, 5.7) * Math.sin(t * Math.PI),
      y: bottom - corners - (bottom - top - corners * 2) * t
    });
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
    ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
  }
  ctx.closePath();
}

export function drawKingdomOceanAndIsland(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics
): Point[] {
  const { size, pad } = metrics;
  const half = size * 0.5;

  const seaGrad = ctx.createRadialGradient(half, half, size * 0.24, half, half, size * 0.76);
  seaGrad.addColorStop(0, "#1f5a75");
  seaGrad.addColorStop(0.62, "#133a54");
  seaGrad.addColorStop(1, "#091d30");
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, size, size);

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

  ctx.save();
  traceClosedSmoothPath(ctx, islandPts);
  ctx.strokeStyle = "rgba(92, 198, 214, 0.18)";
  ctx.lineWidth = Math.max(8, pad * 0.44);
  ctx.stroke();

  ctx.strokeStyle = "rgba(130, 216, 224, 0.26)";
  ctx.lineWidth = Math.max(4, pad * 0.2);
  ctx.stroke();

  ctx.shadowColor = "rgba(4, 14, 24, 0.55)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;

  const landGrad = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
  landGrad.addColorStop(0, "#dacaa0");
  landGrad.addColorStop(0.5, "#cdb889");
  landGrad.addColorStop(1, "#bda572");
  ctx.fillStyle = landGrad;
  traceClosedSmoothPath(ctx, islandPts);
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceClosedSmoothPath(ctx, islandPts);
  ctx.strokeStyle = "rgba(248, 232, 184, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  return islandPts;
}

function projectRayToCoastMargin(
  sx: number,
  sy: number,
  angle: number,
  boardSize: number,
  outwardOvershoot: number
): Point {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const minBound = -outwardOvershoot;
  const maxBound = boardSize - 1 + outwardOvershoot;
  let tMin = Infinity;
  if (Math.abs(dx) > 1e-5) {
    const tx = dx > 0 ? (maxBound - sx) / dx : (minBound - sx) / dx;
    if (tx > 0) tMin = Math.min(tMin, tx);
  }
  if (Math.abs(dy) > 1e-5) {
    const ty = dy > 0 ? (maxBound - sy) / dy : (minBound - sy) / dy;
    if (ty > 0) tMin = Math.min(tMin, ty);
  }
  if (!Number.isFinite(tMin)) tMin = boardSize * 0.6;
  return { x: sx + dx * tMin, y: sy + dy * tMin };
}

/**
 * Generates persistent decorative rivers per match seed.
 * INVARIANT: Every river strictly flows FROM the central highlands OUTWARD TO the surrounding ocean!
 */
export function getOpeningRivers(boardSize: number, mapSeed: number): RiverPath[] {
  const key = `${boardSize}:${mapSeed}`;
  const cached = _riverCache.get(key);
  if (cached) return cached;

  if (_riverCache.size > 24) _riverCache.clear();

  const mid = (boardSize - 1) * 0.5;
  const halfSpan = mid;
  const mainCount = boardSize <= 9 ? 1 : 2;
  const rivers: RiverPath[] = [];

  const baseAngle = hash2d(boardSize, 17, mapSeed) * Math.PI * 2;
  const angles: number[] = [];
  for (let i = 0; i < mainCount; i += 1) {
    const spread = mainCount === 1 ? 0 : (Math.PI * 2) / mainCount;
    const jitter = (hash2d(i, 53, mapSeed) - 0.5) * 0.72;
    angles.push(baseAngle + i * spread + jitter);
  }

  for (let idx = 0; idx < angles.length; idx += 1) {
    const ang = angles[idx];
    const springOffsetR = (0.04 + hash2d(idx, 101, mapSeed) * 0.14) * halfSpan;
    const springAngle = ang + (hash2d(idx, 137, mapSeed) - 0.5) * 0.9;
    const sx = mid + Math.cos(springAngle) * springOffsetR;
    const sy = mid + Math.sin(springAngle) * springOffsetR;
    const exit = projectRayToCoastMargin(sx, sy, ang, boardSize, 0.7);

    const vx = exit.x - sx;
    const vy = exit.y - sy;
    const length = Math.hypot(vx, vy) || 1;
    const ux = vx / length;
    const uy = vy / length;
    const nx = -uy;
    const ny = ux;

    const steps = 28;
    const freq1 = 1.45 + hash2d(idx, 211, mapSeed) * 0.75;
    const phase1 = hash2d(idx, 251, mapSeed) * Math.PI * 2;
    const phase2 = hash2d(idx, 281, mapSeed) * Math.PI * 2;
    const amp = (0.55 + hash2d(idx, 307, mapSeed) * 0.48) * (boardSize / 13);

    const pts: Point[] = [];
    const widths: number[] = [];

    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const envelope = Math.sin(t * Math.PI) * (0.4 + 0.6 * Math.sin(t * Math.PI * 0.5));
      const wave =
        Math.sin(t * Math.PI * freq1 + phase1) * 0.68 +
        Math.sin(t * Math.PI * freq1 * 1.85 + phase2) * 0.32;
      const px = sx + vx * t + nx * wave * amp * envelope;
      const py = sy + vy * t + ny * wave * amp * envelope;

      pts.push({ x: px, y: py });
      // Delicate headwater spring (~0.032 cell) tapering out to slender estuary (~0.127 cell)
      widths.push(0.032 + 0.095 * Math.pow(t, 1.35));
    }

    // Two passes of gentle Laplacian smoothing so interior bends are silky smooth
    for (let pass = 0; pass < 2; pass += 1) {
      for (let s = 1; s < pts.length - 1; s += 1) {
        pts[s] = {
          x: pts[s - 1].x * 0.25 + pts[s].x * 0.5 + pts[s + 1].x * 0.25,
          y: pts[s - 1].y * 0.25 + pts[s].y * 0.5 + pts[s + 1].y * 0.25
        };
      }
    }

    rivers.push({ points: pts, widths, isTributary: false });
  }

  // On 13x13 / 19x19, add 1 outward-flowing slender tributary feeding into main river #0
  if (boardSize >= 13 && rivers.length > 0) {
    const host = rivers[0];
    const confIdx = Math.floor(host.points.length * 0.56);
    const conf = host.points[confIdx];
    const dirToConfX = conf.x - mid;
    const dirToConfY = conf.y - mid;
    const confAngle = Math.atan2(dirToConfY, dirToConfX);
    const confRadius = Math.hypot(dirToConfX, dirToConfY);
    const sideSign = hash2d(boardSize, 409, mapSeed) > 0.5 ? 1 : -1;
    const springAngle = confAngle + sideSign * (0.48 + hash2d(boardSize, 433, mapSeed) * 0.22);
    const springRadius = Math.max(0.8, confRadius * 0.54);
    const tx = mid + Math.cos(springAngle) * springRadius;
    const ty = mid + Math.sin(springAngle) * springRadius;

    const vx = conf.x - tx;
    const vy = conf.y - ty;
    const len = Math.hypot(vx, vy) || 1;
    const nx = -vy / len;
    const ny = vx / len;
    const tribPts: Point[] = [];
    const tribWidths: number[] = [];
    const tSteps = 16;
    const tAmp = 0.34 * (boardSize / 13);
    const tPhase = hash2d(boardSize, 461, mapSeed) * Math.PI * 2;
    const hostConfWidth = host.widths[confIdx] ?? 0.08;

    for (let s = 0; s <= tSteps; s += 1) {
      const t = s / tSteps;
      const env = Math.sin(t * Math.PI);
      const px = tx + vx * t + nx * Math.sin(t * Math.PI * 1.8 + tPhase) * tAmp * env;
      const py = ty + vy * t + ny * Math.sin(t * Math.PI * 1.8 + tPhase) * tAmp * env;
      tribPts.push({ x: px, y: py });
      tribWidths.push(0.024 + (hostConfWidth * 0.82 - 0.024) * Math.pow(t, 1.15));
    }
    rivers.push({ points: tribPts, widths: tribWidths, isTributary: true });
  }

  _riverCache.set(key, rivers);
  return rivers;
}

export function riverDistanceAtGrid(gx: number, gy: number, rivers: RiverPath[]): number {
  let minDist = Infinity;
  for (const r of rivers) {
    for (let i = 0; i < r.points.length - 1; i += 1) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const d = distPointToSeg(gx, gy, a.x, a.y, b.x, b.y);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

function drawTaperedRiverRibbon(
  ctx: CanvasRenderingContext2D,
  screenPts: Point[],
  halfWidthsPx: number[],
  fillStyle: string
): void {
  const n = screenPts.length;
  if (n < 2) return;
  const leftEdge: Point[] = [];
  const rightEdge: Point[] = [];

  for (let i = 0; i < n; i += 1) {
    const prev = screenPts[Math.max(0, i - 1)];
    const next = screenPts[Math.min(n - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const hw = halfWidthsPx[i];
    leftEdge.push({ x: screenPts[i].x + nx * hw, y: screenPts[i].y + ny * hw });
    rightEdge.push({ x: screenPts[i].x - nx * hw, y: screenPts[i].y - ny * hw });
  }

  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 0; i < leftEdge.length - 1; i += 1) {
    const cur = leftEdge[i];
    const nxt = leftEdge[i + 1];
    ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
  }
  const lastLeft = leftEdge[leftEdge.length - 1];
  const tipEnd = screenPts[n - 1];
  ctx.lineTo(lastLeft.x, lastLeft.y);
  ctx.quadraticCurveTo(tipEnd.x, tipEnd.y, rightEdge[rightEdge.length - 1].x, rightEdge[rightEdge.length - 1].y);

  for (let i = rightEdge.length - 1; i > 0; i -= 1) {
    const cur = rightEdge[i];
    const nxt = rightEdge[i - 1];
    ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
  }
  ctx.lineTo(rightEdge[0].x, rightEdge[0].y);
  ctx.closePath();

  ctx.fillStyle = fillStyle;
  ctx.fill();
}

export function drawOpeningRivers(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  rivers: RiverPath[],
  islandPts: Point[] | null
): void {
  if (rivers.length === 0) return;
  const { size, pad, cell } = metrics;

  ctx.save();
  if (islandPts && islandPts.length >= 3) {
    traceClosedSmoothPath(ctx, islandPts);
  } else {
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
  }
  ctx.clip();

  const renderPass = (widthScale: number, fillStyle: string) => {
    for (const river of rivers) {
      const screenPts = river.points.map((p) => ({ x: pad + p.x * cell, y: pad + p.y * cell }));
      const halfWidths = river.widths.map((w) => Math.max(0.45, w * cell * 0.5 * widthScale));
      drawTaperedRiverRibbon(ctx, screenPts, halfWidths, fillStyle);
    }
  };

  // Gentle parchment-blended riverbank & muted sage-teal watercolor passes (no seam beads or crack glow)
  renderPass(1.85, "rgba(154, 146, 114, 0.24)");
  renderPass(1.0, "rgba(86, 130, 138, 0.52)");
  renderPass(0.46, "rgba(62, 102, 114, 0.32)");

  ctx.restore();
}

function extractRegions(
  field: number[][],
  territoryAge: number[][],
  boardSize: number
): KingdomRegion[] {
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
      let ageSum = 0;

      for (let i = 0; i < queue.length; i += 1) {
        const cur = queue[i];
        cells.push(cur);
        cellSet.add(keyOf(cur.x, cur.y));
        ageSum += territoryAge[cur.y]?.[cur.x] ?? 0;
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

      regions.push({
        side,
        cells,
        cellSet,
        seed,
        meanAge: cells.length > 0 ? ageSum / cells.length : 0
      });
    }
  }
  return regions;
}

type BoundaryEdgeKind = "coast" | "normal" | "standoff" | "clash";

interface PerturbedPoint extends Point {
  edgeKind: BoundaryEdgeKind;
}

/**
 * Traces territory grid boundary loops AND applies canonical winding perturbations
 * so adjacent territories share matching serpentine organic frontiers, tagged with
 * direct confrontation ("clash") or 1-cell standoff ("standoff") metadata.
 */
function traceWindingBoundaryLoops(
  cellSet: Set<string>,
  cells: Point[],
  side: 1 | -1,
  sideAt: (x: number, y: number) => 1 | -1 | 0,
  metrics: BoardMetrics,
  boardSize: number,
  mapSeed: number
): PerturbedPoint[][] {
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
  const loops: PerturbedPoint[][] = [];

  const classifyHalfEdge = (ax: number, ay: number, bx: number, by: number): BoundaryEdgeKind => {
    const isCoastEdge =
      (ax === 0 && bx === 0) ||
      (ax === boardSize && bx === boardSize) ||
      (ay === 0 && by === 0) ||
      (ay === boardSize && by === boardSize);
    if (isCoastEdge) return "coast";

    const dx = bx - ax;
    const dy = by - ay;
    let ox = ax;
    let oy = ay;
    if (dx === 1 && dy === 0) {
      ox = ax;
      oy = ay - 1;
    } else if (dx === 0 && dy === 1) {
      ox = ax;
      oy = ay;
    } else if (dx === -1 && dy === 0) {
      ox = bx;
      oy = by;
    } else {
      ox = bx - 1;
      oy = by;
    }

    const oppSide = side === 1 ? -1 : 1;
    const outSide = sideAt(ox, oy);
    if (outSide === oppSide) return "clash";

    for (let ddy = -1; ddy <= 1; ddy += 1) {
      for (let ddx = -1; ddx <= 1; ddx += 1) {
        if (sideAt(ox + ddx, oy + ddy) === oppSide) return "standoff";
      }
    }
    return "normal";
  };

  for (const startEdge of edges) {
    if (startEdge.used) continue;
    const gridVerts: Point[] = [];
    let cur: HalfEdge | undefined = startEdge;
    let safety = 0;

    while (cur && !cur.used && safety <= edges.length + 2) {
      cur.used = true;
      gridVerts.push({ x: cur.sx, y: cur.sy });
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

    if (gridVerts.length < 4) continue;

    // Canonical vertex offset + canonical edge mid-subdivision for interlocking organic curves
    const vertexScreenPos = (vx: number, vy: number): Point => {
      const onOuterCoast = vx <= 0 || vx >= boardSize || vy <= 0 || vy >= boardSize;
      const shiftX = onOuterCoast ? 0 : (hash2d(vx * 13, vy * 17, mapSeed + 71) - 0.5) * 0.28;
      const shiftY = onOuterCoast ? 0 : (hash2d(vx * 19, vy * 23, mapSeed + 109) - 0.5) * 0.28;
      return {
        x: pad + (vx - 0.5 + shiftX) * cell,
        y: pad + (vy - 0.5 + shiftY) * cell
      };
    };

    const perturbed: PerturbedPoint[] = [];
    for (let i = 0; i < gridVerts.length; i += 1) {
      const a = gridVerts[i];
      const b = gridVerts[(i + 1) % gridVerts.length];
      const edgeKind = classifyHalfEdge(a.x, a.y, b.x, b.y);
      const sa = vertexScreenPos(a.x, a.y);
      const sb = vertexScreenPos(b.x, b.y);
      perturbed.push({ x: sa.x, y: sa.y, edgeKind });

      if (edgeKind === "coast") continue;

      // Order endpoints canonically so neighbor loops share the exact same boundary wave
      const forward = a.x < b.x || (a.x === b.x && a.y <= b.y);
      const ca = forward ? a : b;
      const cb = forward ? b : a;
      const edgeDx = sb.x - sa.x;
      const edgeDy = sb.y - sa.y;
      const edgeLen = Math.hypot(edgeDx, edgeDy) || 1;
      const cNormalX = forward ? -edgeDy / edgeLen : edgeDy / edgeLen;
      const cNormalY = forward ? edgeDx / edgeLen : -edgeDx / edgeLen;

      for (const u of [0.33, 0.67]) {
        const cu = forward ? u : 1 - u;
        const hashIdx = Math.round(cu * 10);
        const wobble =
          (hash2d(ca.x * 7 + cb.x * 3, ca.y * 11 + cb.y * 5 + hashIdx, mapSeed + 503) - 0.5) *
          0.36 *
          cell;
        perturbed.push({
          x: sa.x + edgeDx * u + cNormalX * wobble,
          y: sa.y + edgeDy * u + cNormalY * wobble,
          edgeKind
        });
      }
    }

    loops.push(perturbed);
  }

  return loops;
}

function traceEdgeKindSegments(
  ctx: CanvasRenderingContext2D,
  loop: PerturbedPoint[],
  targetKind: BoundaryEdgeKind
): boolean {
  const m = loop.length;
  if (m < 3) return false;
  let any = false;
  ctx.beginPath();
  for (let i = 0; i < m; i += 1) {
    const cur = loop[i];
    if (cur.edgeKind !== targetKind) continue;
    const prev = loop[(i - 1 + m) % m];
    const next = loop[(i + 1) % m];
    ctx.moveTo((prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
    ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + next.x) * 0.5, (cur.y + next.y) * 0.5);
    any = true;
  }
  return any;
}

export function drawKingdomTerritoryLayer(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  field: number[][],
  territoryAge: number[][],
  boardSize: number,
  mapSeed: number,
  islandPts: Point[] | null
): KingdomRegion[] {
  const { size, pad, cell } = metrics;
  const regions = extractRegions(field, territoryAge, boardSize);
  const sideAt = (x: number, y: number): 1 | -1 | 0 => {
    if (x < 0 || y < 0 || x >= boardSize || y >= boardSize) return 0;
    const v = field[y]?.[x] ?? 0;
    return v >= 0.34 ? 1 : v <= -0.34 ? -1 : 0;
  };

  ctx.save();
  if (islandPts && islandPts.length >= 3) {
    traceClosedSmoothPath(ctx, islandPts);
  } else {
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
  }
  ctx.clip();

  const clashLoops: PerturbedPoint[][] = [];

  for (const reg of regions) {
    const isBlack = reg.side === 1;
    if (reg.cells.length === 1) {
      const pt = reg.cells[0];
      const cx = pad + pt.x * cell;
      const cy = pad + pt.y * cell;
      const auraR = cell * 0.52;
      const g = ctx.createRadialGradient(cx, cy, auraR * 0.14, cx, cy, auraR);
      g.addColorStop(0, isBlack ? "rgba(28, 60, 52, 0.32)" : "rgba(250, 244, 224, 0.4)");
      g.addColorStop(1, isBlack ? "rgba(28, 60, 52, 0)" : "rgba(250, 244, 224, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const loops = traceWindingBoundaryLoops(
      reg.cellSet,
      reg.cells,
      reg.side,
      sideAt,
      metrics,
      boardSize,
      mapSeed
    );
    for (const loop of loops) {
      traceClosedSmoothPath(ctx, loop);
      ctx.fillStyle = isBlack ? "rgba(28, 58, 50, 0.44)" : "rgba(252, 247, 232, 0.5)";
      ctx.fill();

      // Base crisp border: dark contrast ink casing + vivid gold / royal sapphire core
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = isBlack ? "rgba(12, 24, 20, 0.52)" : "rgba(18, 42, 86, 0.44)";
      ctx.lineWidth = Math.max(3.4, cell * 0.17);
      ctx.stroke();

      ctx.strokeStyle = isBlack ? "rgba(244, 198, 72, 0.96)" : "rgba(54, 136, 238, 0.96)";
      ctx.lineWidth = Math.max(2.0, cell * 0.105);
      ctx.stroke();

      // 1-cell Standoff border highlight: luminous gold / azure when facing rival territory across a gap
      if (traceEdgeKindSegments(ctx, loop, "standoff")) {
        ctx.strokeStyle = "rgba(10, 18, 26, 0.58)";
        ctx.lineWidth = Math.max(4.2, cell * 0.2);
        ctx.stroke();

        ctx.strokeStyle = isBlack ? "#ffd44d" : "#389bff";
        ctx.lineWidth = Math.max(2.4, cell * 0.12);
        ctx.stroke();
      }

      if (isBlack) {
        clashLoops.push(loop);
      }
    }
  }

  // Direct Black-vs-White contact battlefront border (drawn once in high-contrast crimson vermilion)
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const loop of clashLoops) {
    if (traceEdgeKindSegments(ctx, loop, "clash")) {
      ctx.strokeStyle = "rgba(32, 10, 10, 0.65)";
      ctx.lineWidth = Math.max(4.6, cell * 0.22);
      ctx.stroke();

      ctx.strokeStyle = "rgba(236, 78, 56, 0.98)";
      ctx.lineWidth = Math.max(2.5, cell * 0.125);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 226, 162, 0.72)";
      ctx.lineWidth = Math.max(1.0, cell * 0.045);
      ctx.stroke();
    }
  }

  ctx.restore();

  return regions;
}

function pickUniqueName(
  pool: string[],
  used: Set<string>,
  x: number,
  y: number,
  salt: number
): string {
  const start = Math.floor(hash2d(x, y, salt) * pool.length);
  for (let i = 0; i < pool.length; i += 1) {
    const candidate = pool[(start + i) % pool.length];
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  const base = pool[start % pool.length];
  let idx = 2;
  while (used.has(`${base}·${idx}`)) idx += 1;
  const fallback = `${base}·${idx}`;
  used.add(fallback);
  return fallback;
}

function pickUniqueLocalizedNames(
  pools: Record<LocaleCode, string[]>,
  used: Record<LocaleCode, Set<string>>,
  x: number,
  y: number,
  salt: number
): Record<LocaleCode, string> {
  const result = {} as Record<LocaleCode, string>;
  for (const loc of ALL_LOCALES) {
    result[loc] = pickUniqueName(pools[loc], used[loc], x, y, salt);
  }
  return result;
}

function classifyRegionGeography(
  reg: KingdomRegion,
  boardSize: number,
  rivers: RiverPath[],
  prev?: RegionGeoSignature
): RegionGeoSignature {
  let sumX = 0;
  let sumY = 0;
  for (const p of reg.cells) {
    sumX += p.x;
    sumY += p.y;
  }
  const area = Math.max(1, reg.cells.length);
  const meanX = sumX / area;
  const meanY = sumY / area;
  const mid = (boardSize - 1) * 0.5;
  const dx = (meanX - mid) / Math.max(1, mid);
  const dy = (meanY - mid) / Math.max(1, mid);
  const touchesCoast = reg.cells.some(
    (p) => p.x === 0 || p.y === 0 || p.x === boardSize - 1 || p.y === boardSize - 1
  );
  const hasRiver = reg.cells.some((p) => riverDistanceAtGrid(p.x, p.y, rivers) <= 1.5);
  const areaRatio = area / Math.max(1, boardSize * boardSize);
  const isGrand = prev?.isGrand ? areaRatio >= 0.11 : areaRatio >= 0.16;

  const ENTER_AXIS = 0.28;
  const LEAVE_AXIS = 0.2;
  const prevNs = prev?.dirCode.includes("N") ? "N" : prev?.dirCode.includes("S") ? "S" : "";
  const prevEw = prev?.dirCode.includes("E") ? "E" : prev?.dirCode.includes("W") ? "W" : "";

  let nsKey: "" | "N" | "S" = "";
  if (dy < -ENTER_AXIS) nsKey = "N";
  else if (dy > ENTER_AXIS) nsKey = "S";
  else if (prevNs === "N" && dy < -LEAVE_AXIS) nsKey = "N";
  else if (prevNs === "S" && dy > LEAVE_AXIS) nsKey = "S";

  let ewKey: "" | "E" | "W" = "";
  if (dx < -ENTER_AXIS) ewKey = "W";
  else if (dx > ENTER_AXIS) ewKey = "E";
  else if (prevEw === "W" && dx < -LEAVE_AXIS) ewKey = "W";
  else if (prevEw === "E" && dx > LEAVE_AXIS) ewKey = "E";

  const dirCode = `${nsKey}${ewKey}` as DirCode;
  return { dirCode, touchesCoast, hasRiver, isGrand };
}

function buildRegionLocalizedNames(
  anchor: Point,
  geo: RegionGeoSignature,
  mapSeed: number,
  used: Record<LocaleCode, Set<string>>
): Record<LocaleCode, string> {
  const { dirCode, touchesCoast, hasRiver, isGrand } = geo;

  const dirZhS =
    dirCode === "NE"
      ? "东北"
      : dirCode === "NW"
        ? "西北"
        : dirCode === "SE"
          ? "东南"
          : dirCode === "SW"
            ? "西南"
            : dirCode === "N"
              ? "北"
              : dirCode === "S"
                ? "南"
                : dirCode === "E"
                  ? "东"
                  : dirCode === "W"
                    ? "西"
                    : "";
  const dirZhT = dirZhS.replace("东", "東");
  const dirJa = dirZhT;
  const dirKo: Record<DirCode, string> = {
    "": "",
    N: "북부",
    S: "남부",
    E: "동부",
    W: "서부",
    NE: "북동",
    NW: "북서",
    SE: "남동",
    SW: "남서"
  };
  const dirEn: Record<DirCode, string> = {
    "": "",
    N: "Northern",
    S: "Southern",
    E: "Eastern",
    W: "Western",
    NE: "Northeast",
    NW: "Northwest",
    SE: "Southeast",
    SW: "Southwest"
  };
  const dirFr: Record<DirCode, string> = {
    "": "",
    N: "Nord",
    S: "Sud",
    E: "Est",
    W: "Ouest",
    NE: "Nord-Est",
    NW: "Nord-Ouest",
    SE: "Sud-Est",
    SW: "Sud-Ouest"
  };
  const dirDe: Record<DirCode, string> = {
    "": "",
    N: "Nord",
    S: "Süd",
    E: "Ost",
    W: "West",
    NE: "Nordost",
    NW: "Nordwest",
    SE: "Südost",
    SW: "Südwest"
  };

  const pools = {} as Record<LocaleCode, string[]>;
  if (!dirCode) {
    if (isGrand) {
      pools["zh-CN"] = ["中央帝国", "中州皇土", "中央大领地", "九州王畿"];
      pools["zh-TW"] = ["中央帝國", "中州皇土", "中央大領地", "九州王畿"];
      pools["en-US"] = ["Central Empire", "Grand Crownlands", "Imperial Heartland"];
      pools["ja-JP"] = ["中央帝国", "中州皇土", "中央大領"];
      pools["ko-KR"] = ["중앙 제국", "중원 황토", "중앙 대영지"];
      pools["fr-FR"] = ["Empire Central", "Grand Domaine"];
      pools["de-DE"] = ["Zentralreich", "Großkronland"];
    } else {
      pools["zh-CN"] = hasRiver
        ? ["中央河谷", "中央领地", "中州川原", "中腹王土"]
        : ["中央领地", "中腹王土", "中央高原", "中州腹地"];
      pools["zh-TW"] = hasRiver
        ? ["中央河谷", "中央領地", "中州川原", "中腹王土"]
        : ["中央領地", "中腹王土", "中央高原", "中州腹地"];
      pools["en-US"] = hasRiver
        ? ["Central Valley", "Heartland Basin", "Central Crownlands"]
        : ["Central Heartland", "High Crownlands", "Midland Reach"];
      pools["ja-JP"] = hasRiver
        ? ["中央渓谷", "中央領", "中州平原", "中津川原"]
        : ["中央領", "中央高地", "中州腹地", "本丸王土"];
      pools["ko-KR"] = hasRiver
        ? ["중앙 하곡", "중앙 영지", "중원 평야"]
        : ["중앙 영지", "중앙 고원", "중원 복판"];
      pools["fr-FR"] = hasRiver
        ? ["Val Central", "Cœur Fluvial"]
        : ["Terres Centrales", "Haut-Domaine"];
      pools["de-DE"] = hasRiver
        ? ["Zentraltal", "Kronbecken"]
        : ["Kronland", "Hochland"];
    }
  } else if (touchesCoast && hasRiver) {
    if (isGrand) {
      pools["zh-CN"] = [`${dirZhS}临海河国`, `${dirZhS}海疆大领`, `${dirZhS}沧溟王国`];
      pools["zh-TW"] = [`${dirZhT}臨海河國`, `${dirZhT}海疆大領`, `${dirZhT}滄溟王國`];
      pools["en-US"] = [`${dirEn[dirCode]} Maritime Realm`, `${dirEn[dirCode]} Grand Estuary`, `${dirEn[dirCode]} Sea Empire`];
      pools["ja-JP"] = [`${dirJa}臨海王国`, `${dirJa}海疆大領`, `${dirJa}河海帝国`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 임해 왕국`, `${dirKo[dirCode]} 해강 대영지`, `${dirKo[dirCode]} 하해 제국`];
      pools["fr-FR"] = [`Royaume Maritime ${dirFr[dirCode]}`, `Grand Estuaire ${dirFr[dirCode]}`];
      pools["de-DE"] = [`Seereich ${dirDe[dirCode]}`, `Großküste ${dirDe[dirCode]}`];
    } else {
      pools["zh-CN"] = [`${dirZhS}河口平原`, `${dirZhS}海岸河谷`, `${dirZhS}水泽领地`];
      pools["zh-TW"] = [`${dirZhT}河口平原`, `${dirZhT}海岸河谷`, `${dirZhT}水澤領地`];
      pools["en-US"] = [`${dirEn[dirCode]} Estuary`, `${dirEn[dirCode]} Coast`, `${dirEn[dirCode]} Basin`];
      pools["ja-JP"] = [`${dirJa}河口平野`, `${dirJa}沿岸河谷`, `${dirJa}水郷領`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 하구 평야`, `${dirKo[dirCode]} 해안 하곡`, `${dirKo[dirCode]} 수향 영지`];
      pools["fr-FR"] = [`Estuaire ${dirFr[dirCode]}`, `Côte ${dirFr[dirCode]}`];
      pools["de-DE"] = [`${dirDe[dirCode]}mündung`, `${dirDe[dirCode]}küste`];
    }
  } else if (touchesCoast) {
    if (isGrand) {
      pools["zh-CN"] = [`${dirZhS}临海王国`, `${dirZhS}海疆大领`, `${dirZhS}沧海霸域`];
      pools["zh-TW"] = [`${dirZhT}臨海王國`, `${dirZhT}海疆大領`, `${dirZhT}滄海霸域`];
      pools["en-US"] = [`${dirEn[dirCode]} Coastal Kingdom`, `${dirEn[dirCode]} Sea Domain`, `${dirEn[dirCode]} Grand Reach`];
      pools["ja-JP"] = [`${dirJa}臨海大国`, `${dirJa}海湾王国`, `${dirJa}岬の大領`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 해안 왕국`, `${dirKo[dirCode]} 해만 대영지`, `${dirKo[dirCode]} 해양 패역`];
      pools["fr-FR"] = [`Royaume Côtier ${dirFr[dirCode]}`, `Grand Golfe ${dirFr[dirCode]}`];
      pools["de-DE"] = [`Küstenreich ${dirDe[dirCode]}`, `Großbucht ${dirDe[dirCode]}`];
    } else {
      pools["zh-CN"] = [`${dirZhS}海岸低地`, `${dirZhS}海湾平原`, `${dirZhS}岬角领地`, `${dirZhS}临海高地`];
      pools["zh-TW"] = [`${dirZhT}海岸低地`, `${dirZhT}海灣平原`, `${dirZhT}岬角領地`, `${dirZhT}臨海高地`];
      pools["en-US"] = [`${dirEn[dirCode]} Coast`, `${dirEn[dirCode]} Bay`, `${dirEn[dirCode]} Reach`];
      pools["ja-JP"] = [`${dirJa}海岸低地`, `${dirJa}湾岸平地`, `${dirJa}岬の領地`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 해안 저지`, `${dirKo[dirCode]} 해만 평야`, `${dirKo[dirCode]} 곶 영지`];
      pools["fr-FR"] = [`Côte ${dirFr[dirCode]}`, `Baie ${dirFr[dirCode]}`, `Cap ${dirFr[dirCode]}`];
      pools["de-DE"] = [`${dirDe[dirCode]}küste`, `${dirDe[dirCode]}bucht`, `${dirDe[dirCode]}kap`];
    }
  } else if (hasRiver) {
    if (isGrand) {
      pools["zh-CN"] = [`${dirZhS}河谷王国`, `${dirZhS}川原大领`, `${dirZhS}大川王域`];
      pools["zh-TW"] = [`${dirZhT}河谷王國`, `${dirZhT}川原大領`, `${dirZhT}大川王域`];
      pools["en-US"] = [`${dirEn[dirCode]} River Kingdom`, `${dirEn[dirCode]} Grand Valley`, `${dirEn[dirCode]} Imperial Basin`];
      pools["ja-JP"] = [`${dirJa}河谷王国`, `${dirJa}大川領`, `${dirJa}水郷大国`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 하곡 왕국`, `${dirKo[dirCode]} 대천 대영지`, `${dirKo[dirCode]} 수향 대국`];
      pools["fr-FR"] = [`Royaume Fluvial ${dirFr[dirCode]}`, `Grand Val ${dirFr[dirCode]}`];
      pools["de-DE"] = [`Flussreich ${dirDe[dirCode]}`, `Großtal ${dirDe[dirCode]}`];
    } else {
      pools["zh-CN"] = [`${dirZhS}岸河谷`, `${dirZhS}川泽平原`, `${dirZhS}水乡领地`];
      pools["zh-TW"] = [`${dirZhT}岸河谷`, `${dirZhT}川澤平原`, `${dirZhT}水鄉領地`];
      pools["en-US"] = [`${dirEn[dirCode]} River Vale`, `${dirEn[dirCode]} Valley`, `${dirEn[dirCode]} Basin`];
      pools["ja-JP"] = [`${dirJa}岸河谷`, `${dirJa}水郷平地`, `${dirJa}川筋領`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 강변 평야`, `${dirKo[dirCode]} 하곡`, `${dirKo[dirCode]} 수향 영지`];
      pools["fr-FR"] = [`Val ${dirFr[dirCode]}`, `Plaine ${dirFr[dirCode]}`];
      pools["de-DE"] = [`${dirDe[dirCode]}tal`, `${dirDe[dirCode]}auenland`];
    }
  } else {
    if (isGrand) {
      pools["zh-CN"] = [`${dirZhS}境王国`, `${dirZhS}疆大领地`, `${dirZhS}原霸府`];
      pools["zh-TW"] = [`${dirZhT}境王國`, `${dirZhT}疆大領地`, `${dirZhT}原霸府`];
      pools["en-US"] = [`${dirEn[dirCode]} Grand Kingdom`, `${dirEn[dirCode]} Imperial March`, `${dirEn[dirCode]} Heartland`];
      pools["ja-JP"] = [`${dirJa}境王国`, `${dirJa}部大領`, `${dirJa}原皇土`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 대왕국`, `${dirKo[dirCode]} 광역 대영지`, `${dirKo[dirCode]} 내륙 제국`];
      pools["fr-FR"] = [`Grand Royaume ${dirFr[dirCode]}`, `Marche Impériale ${dirFr[dirCode]}`];
      pools["de-DE"] = [`Reich ${dirDe[dirCode]}`, `Großmark ${dirDe[dirCode]}`];
    } else {
      pools["zh-CN"] = [`${dirZhS}境高地`, `${dirZhS}域平原`, `${dirZhS}麓王土`, `${dirZhS}塞领地`];
      pools["zh-TW"] = [`${dirZhT}境高地`, `${dirZhT}域平原`, `${dirZhT}麓王土`, `${dirZhT}塞領地`];
      pools["en-US"] = [`${dirEn[dirCode]} Highlands`, `${dirEn[dirCode]} March`, `${dirEn[dirCode]} Plains`];
      pools["ja-JP"] = [`${dirJa}境高地`, `${dirJa}部平原`, `${dirJa}麓の領`];
      pools["ko-KR"] = [`${dirKo[dirCode]} 고지대`, `${dirKo[dirCode]} 평야`, `${dirKo[dirCode]} 내륙 영지`];
      pools["fr-FR"] = [`Hauts ${dirFr[dirCode]}`, `Marche ${dirFr[dirCode]}`, `Plaine ${dirFr[dirCode]}`];
      pools["de-DE"] = [`${dirDe[dirCode]}mark`, `${dirDe[dirCode]}ebene`, `${dirDe[dirCode]}höhe`];
    }
  }

  return pickUniqueLocalizedNames(pools, used, anchor.x, anchor.y, mapSeed + 881);
}

function computeRegionVisualCenter(
  region: KingdomRegion,
  boardSize: number
): { center: Point; bounds: { minX: number; maxX: number; minY: number; maxY: number } } {
  let sumX = 0;
  let sumY = 0;
  let minX = boardSize - 1;
  let maxX = 0;
  let minY = boardSize - 1;
  let maxY = 0;

  for (const c of region.cells) {
    sumX += c.x;
    sumY += c.y;
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }

  const area = region.cells.length;
  const meanX = sumX / area;
  const meanY = sumY / area;
  const boundaryCells = region.cells.filter((pt) => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const nx = pt.x + dx;
      const ny = pt.y + dy;
      if (nx >= 0 && ny >= 0 && nx < boardSize && ny < boardSize && !region.cellSet.has(keyOf(nx, ny))) {
        return true;
      }
    }
    return false;
  });

  let bestCell = region.cells[0];
  let bestScore = -Infinity;
  for (const c of region.cells) {
    let minBoundaryDist = 3.5;
    for (const b of boundaryCells) {
      const d = Math.hypot(c.x - b.x, c.y - b.y);
      if (d < minBoundaryDist) minBoundaryDist = d;
    }
    const distCentroid = Math.hypot(c.x - meanX, c.y - meanY);
    const sc = minBoundaryDist * 0.9 - distCentroid * 1.15;
    if (sc > bestScore) {
      bestScore = sc;
      bestCell = c;
    }
  }

  return {
    center: bestCell,
    bounds: { minX, maxX, minY, maxY }
  };
}

function isFirmRearCitySite(
  x: number,
  y: number,
  side: 1 | -1,
  board: number[][],
  field: number[][],
  region: KingdomRegion,
  boardSize: number
): boolean {
  if (x <= 0 || x >= boardSize - 1 || y <= 0 || y >= boardSize - 1) return false;
  if ((board[y]?.[x] ?? 0) !== 0) return false;
  if ((field[y]?.[x] ?? 0) * side < 0.58) return false;
  const opp = side === 1 ? 2 : 1;

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (!region.cellSet.has(keyOf(nx, ny))) return false;
      const nf = field[ny]?.[nx] ?? 0;
      if (nf * side < 0.48) return false;
      if ((board[ny]?.[nx] ?? 0) === opp && nf * side < 0.65) return false;
    }
  }
  return true;
}

function isFirmCoastalPortSite(
  x: number,
  y: number,
  side: 1 | -1,
  board: number[][],
  field: number[][],
  region: KingdomRegion,
  boardSize: number
): boolean {
  const onCoast = x === 0 || x === boardSize - 1 || y === 0 || y === boardSize - 1;
  if (!onCoast) return false;
  if ((board[y]?.[x] ?? 0) !== 0) return false;
  if ((field[y]?.[x] ?? 0) * side < 0.58) return false;
  const opp = side === 1 ? 2 : 1;

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= boardSize || ny >= boardSize) continue;
      if (!region.cellSet.has(keyOf(nx, ny))) return false;
      const nf = field[ny]?.[nx] ?? 0;
      if (nf * side < 0.48) return false;
      if ((board[ny]?.[nx] ?? 0) === opp && nf * side < 0.65) return false;
    }
  }
  return true;
}

function findRegionPath(
  region: KingdomRegion,
  board: number[][],
  field: number[][],
  start: Point,
  goal: Point,
  routedCells: Set<string>,
  adjacentToRoad: Set<string>
): Point[] {
  if (start.x === goal.x && start.y === goal.y) return [start];
  const prev = new Map<string, Point | null>();
  const dist = new Map<string, number>();
  const startKey = keyOf(start.x, start.y);
  const goalKey = keyOf(goal.x, goal.y);
  const boardSize = board.length;
  const queue: Point[] = [start];
  prev.set(startKey, null);
  dist.set(startKey, 0);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  // Dijkstra inside friendly region: merges converging paths onto trunks & avoids parallel clutter
  for (let i = 0; i < queue.length; i += 1) {
    let bestIdx = i;
    for (let j = i + 1; j < queue.length; j += 1) {
      const dk = dist.get(keyOf(queue[j].x, queue[j].y)) ?? Infinity;
      const bk = dist.get(keyOf(queue[bestIdx].x, queue[bestIdx].y)) ?? Infinity;
      if (dk < bk) bestIdx = j;
    }
    if (bestIdx !== i) {
      const tmp = queue[i];
      queue[i] = queue[bestIdx];
      queue[bestIdx] = tmp;
    }

    const cur = queue[i];
    const curK = keyOf(cur.x, cur.y);
    if (curK === goalKey) break;
    const curDist = dist.get(curK) ?? 0;

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = keyOf(nx, ny);
      if (!region.cellSet.has(nk)) continue;

      let stepCost = 1.0;
      const stoneVal = board[ny]?.[nx] ?? 0;
      if (nk === goalKey) {
        stepCost = 0.5;
      } else if (routedCells.has(nk)) {
        stepCost = stoneVal !== 0 ? 1.15 : 0.4;
      } else if (stoneVal !== 0) {
        const role = classifyKingdomStone(board, field, nx, ny, boardSize);
        stepCost = role === "frontier" ? 5.0 : 2.2;
      } else if (adjacentToRoad.has(nk)) {
        stepCost = 1.65;
      }

      const cand = curDist + stepCost;
      if (cand < (dist.get(nk) ?? Infinity)) {
        const seen = dist.has(nk);
        dist.set(nk, cand);
        prev.set(nk, cur);
        if (!seen) queue.push({ x: nx, y: ny });
      }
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

function buildWindingRoadScreenPoints(
  gridPath: Point[],
  metrics: BoardMetrics,
  seed: number,
  u: Point,
  v: Point
): Point[] {
  const { pad, cell } = metrics;
  const subGrid: Point[] = [];
  for (let i = 0; i < gridPath.length - 1; i += 1) {
    const a = gridPath[i];
    const b = gridPath[i + 1];
    subGrid.push(a);
    subGrid.push({ x: a.x + (b.x - a.x) * 0.33, y: a.y + (b.y - a.y) * 0.33 });
    subGrid.push({ x: a.x + (b.x - a.x) * 0.67, y: a.y + (b.y - a.y) * 0.67 });
  }
  subGrid.push(gridPath[gridPath.length - 1]);

  const total = Math.max(1, subGrid.length - 1);
  const phase1 = hash2d(u.x * 3 + v.x, u.y * 5 + v.y, seed + 613) * Math.PI * 2;
  const phase2 = hash2d(v.x * 7 + u.x, v.y * 2 + u.y, seed + 719) * Math.PI * 2;
  const amp = Math.min(cell * 0.25, cell * 0.21);

  return subGrid.map((pt, idx) => {
    const t = idx / total;
    const prev = subGrid[Math.max(0, idx - 1)];
    const next = subGrid[Math.min(subGrid.length - 1, idx + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const env = Math.sin(t * Math.PI);
    const wave =
      Math.sin(t * Math.PI * Math.max(2, gridPath.length * 0.65) + phase1) * 0.65 +
      Math.cos(t * Math.PI * Math.max(3, gridPath.length * 1.1) + phase2) * 0.35;
    const shift = wave * amp * env;
    return {
      x: pad + pt.x * cell + nx * shift,
      y: pad + pt.y * cell + ny * shift
    };
  });
}

export function planKingdomScene(
  metrics: BoardMetrics,
  board: number[][],
  field: number[][],
  territoryAge: number[][],
  boardSize: number,
  mapSeed: number,
  rivers: RiverPath[],
  locale: LocaleCode
): KingdomScene {
  const { pad, cell } = metrics;
  const regions = extractRegions(field, territoryAge, boardSize);
  const world = getOrResetWorldState(mapSeed, boardSize, board);
  const spacedRegionScript = locale === "zh-CN" || locale === "zh-TW" || locale === "ja-JP";
  const minCityArea = boardSize <= 9 ? 4 : 5;
  const minRegionLabelArea = boardSize <= 9 ? 7 : boardSize <= 13 ? 10 : 12;

  const regionByCell = new Map<string, number>();
  for (let rIdx = 0; rIdx < regions.length; rIdx += 1) {
    for (const c of regions[rIdx].cells) {
      regionByCell.set(keyOf(c.x, c.y), rIdx);
    }
  }

  // 1. Prune ONLY settlements whose territory changed hands or turned neutral
  const settlementsByRegion = new Map<number, PersistedSettlement[]>();
  for (const [id, s] of world.settlements) {
    const rIdx = regionByCell.get(keyOf(s.x, s.y));
    if (rIdx === undefined || regions[rIdx].side !== s.side) {
      world.settlements.delete(id);
      continue;
    }
    const bucket = settlementsByRegion.get(rIdx);
    if (bucket) bucket.push(s);
    else settlementsByRegion.set(rIdx, [s]);
  }

  // Rebuild used name sets cleanly from surviving settlements so evicted names become reusable
  for (const loc of ALL_LOCALES) {
    world.usedCityNames[loc].clear();
    world.usedPortNames[loc].clear();
  }
  for (const s of world.settlements.values()) {
    const targetUsed = s.kind === "city" ? world.usedCityNames : world.usedPortNames;
    for (const loc of ALL_LOCALES) {
      targetUsed[loc].add(s.names[loc]);
    }
  }

  // 2. Prune region labels whose anchor flipped/neutralized; deduplicate merged regions
  const regionLabelByRegion = new Map<number, PersistedRegionLabel>();
  const mergedRegions = new Set<number>();
  for (const [id, rl] of world.regionLabels) {
    const rIdx = regionByCell.get(keyOf(rl.anchorX, rl.anchorY));
    if (
      rIdx === undefined ||
      regions[rIdx].side !== rl.side ||
      regions[rIdx].cells.length < minRegionLabelArea - 2
    ) {
      world.regionLabels.delete(id);
      continue;
    }
    const existing = regionLabelByRegion.get(rIdx);
    if (existing) {
      mergedRegions.add(rIdx);
      if (rl.seq < existing.seq) {
        world.regionLabels.delete(existing.id);
        regionLabelByRegion.set(rIdx, rl);
      } else {
        world.regionLabels.delete(id);
      }
    } else {
      regionLabelByRegion.set(rIdx, rl);
    }
  }

  for (const loc of ALL_LOCALES) {
    world.usedRegionNames[loc].clear();
  }
  for (const rl of world.regionLabels.values()) {
    for (const loc of ALL_LOCALES) {
      world.usedRegionNames[loc].add(rl.names[loc]);
    }
  }

  const riverScreenSegs: { ax: number; ay: number; bx: number; by: number; widthPx: number }[] = [];
  for (const r of rivers) {
    for (let i = 0; i < r.points.length - 1; i += 1) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const avgW = ((r.widths[i] + r.widths[i + 1]) * 0.5) * cell;
      riverScreenSegs.push({
        ax: pad + a.x * cell,
        ay: pad + a.y * cell,
        bx: pad + b.x * cell,
        by: pad + b.y * cell,
        widthPx: avgW
      });
    }
  }

  const claimedSuburbs = new Set<string>();
  for (const s of world.settlements.values()) {
    claimedSuburbs.add(keyOf(s.x, s.y));
    const rIdx = regionByCell.get(keyOf(s.x, s.y));
    if (rIdx === undefined) continue;
    const regSet = regions[rIdx].cellSet;
    s.suburbCells = s.suburbCells.filter(
      (sc) =>
        regSet.has(keyOf(sc.x, sc.y)) &&
        (board[sc.y]?.[sc.x] ?? 0) === 0 &&
        riverDistanceAtGrid(sc.x, sc.y, rivers) >= 0.44
    );
    for (const sc of s.suburbCells) {
      claimedSuburbs.add(keyOf(sc.x, sc.y));
    }
  }

  const settlements: Settlement[] = [];
  const roads: RoadSpline[] = [];
  const bridges: RiverBridge[] = [];
  const labels: CartoLabel[] = [];

  for (let rIdx = 0; rIdx < regions.length; rIdx += 1) {
    const region = regions[rIdx];
    const area = region.cells.length;
    const regPersisted = settlementsByRegion.get(rIdx) ?? [];

    const farFromReg = (x: number, y: number, minDist: number) =>
      regPersisted.every((s) => Math.hypot(s.x - x, s.y - y) >= minDist);

    const emptyOpenCountAt = (cx: number, cy: number, radius = 2) => {
      let count = 0;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!region.cellSet.has(keyOf(nx, ny))) continue;
          if ((board[ny]?.[nx] ?? 0) !== 0) continue;
          if (riverDistanceAtGrid(nx, ny, rivers) < 0.42) continue;
          count += 1;
        }
      }
      return count;
    };

    const localAgeAt = (cx: number, cy: number) => {
      let sum = 0;
      let cnt = 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!region.cellSet.has(keyOf(nx, ny))) continue;
          sum += territoryAge[ny]?.[nx] ?? 0;
          cnt += 1;
        }
      }
      return cnt > 0 ? sum / cnt : 0;
    };

    // Monotonic upgrades for already-persisted settlements in this region (positions/names locked!)
    let existingPortsCount = 0;
    let existingCitiesCount = 0;
    for (const s of regPersisted) {
      if (s.kind === "port" || s.kind === "port_city") {
        existingPortsCount += 1;
        const openAround = emptyOpenCountAt(s.x, s.y, 1);
        const localAge = localAgeAt(s.x, s.y);
        const computedPortCity = (area >= 9 || localAge >= 5) && openAround >= 2;
        if (s.kind === "port" && computedPortCity) {
          s.kind = "port_city";
        }
        const computedTier: 1 | 2 | 3 =
          s.kind === "port_city" ? (area >= 22 && localAge >= 8 && openAround >= 3 ? 3 : 2) : 1;
        if (computedTier > s.tier) s.tier = computedTier;
      } else {
        existingCitiesCount += 1;
        const open = emptyOpenCountAt(s.x, s.y, 2);
        const age = localAgeAt(s.x, s.y);
        const growth = open * 1.15 + age * 0.85 + area * 0.16;
        const computedTier: 1 | 2 | 3 =
          open >= 5 && (age >= 9 || growth >= 19)
            ? 3
            : open >= 2 && (age >= 4 || growth >= 10)
              ? 2
              : 1;
        if (computedTier > s.tier) s.tier = computedTier;
      }
    }

    // 4a. Spawn NEW Coastal Ports & Port Cities only in firmly secured coastlines
    if (area >= 4) {
      const maxPorts = area >= 20 ? 2 : 1;
      if (existingPortsCount < maxPorts) {
        const coastal = region.cells
          .filter((pt) => isFirmCoastalPortSite(pt.x, pt.y, region.side, board, field, region, boardSize))
          .sort((a, b) => {
            const scorePort = (p: Point) => {
              const rDist = riverDistanceAtGrid(p.x, p.y, rivers);
              const estuary = rDist >= 0.4 && rDist <= 2.2 ? 2.4 : 0;
              return estuary + hash2d(p.x, p.y, mapSeed + 19);
            };
            return scorePort(b) - scorePort(a);
          });

        for (const pt of coastal) {
          if (existingPortsCount >= maxPorts) break;
          if (claimedSuburbs.has(keyOf(pt.x, pt.y))) continue;
          if (!farFromReg(pt.x, pt.y, 4)) continue;
          const openAround = emptyOpenCountAt(pt.x, pt.y, 1);
          const localAge = localAgeAt(pt.x, pt.y);
          const isPortCity = (area >= 9 || localAge >= 5) && openAround >= 2;
          const tier: 1 | 2 | 3 = isPortCity
            ? area >= 22 && localAge >= 8 && openAround >= 3
              ? 3
              : 2
            : 1;
          const names = pickUniqueLocalizedNames(
            PORT_CITY_POOLS,
            world.usedPortNames,
            pt.x,
            pt.y,
            mapSeed + 401
          );
          const spawned: PersistedSettlement = {
            id: `s-${world.nextSeq++}`,
            x: pt.x,
            y: pt.y,
            kind: isPortCity ? "port_city" : "port",
            tier,
            side: region.side,
            names,
            suburbCells: []
          };
          world.settlements.set(spawned.id, spawned);
          regPersisted.push(spawned);
          claimedSuburbs.add(keyOf(pt.x, pt.y));
          existingPortsCount += 1;
        }
      }
    }

    // 4b. Spawn NEW Inland Cities ONLY in firmly controlled rear territory (3x3 friendly neighborhood)
    if (area >= minCityArea) {
      const desiredCities = Math.min(4, 1 + Math.floor((area - minCityArea) / (boardSize <= 9 ? 7 : 11)));
      if (existingCitiesCount < desiredCities) {
        const candidates = region.cells
          .filter(
            (pt) =>
              !claimedSuburbs.has(keyOf(pt.x, pt.y)) &&
              isFirmRearCitySite(pt.x, pt.y, region.side, board, field, region, boardSize)
          )
          .sort((a, b) => {
            const scoreCity = (p: Point) => {
              const rDist = riverDistanceAtGrid(p.x, p.y, rivers);
              const riverScore =
                rDist < 0.42 ? -6 : rDist <= 1.9 ? 2.9 * (1 - (rDist - 0.42) / 1.55) : 0;
              const open = emptyOpenCountAt(p.x, p.y, 2);
              let orth = 0;
              for (const [dx, dy] of [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1]
              ]) {
                if (region.cellSet.has(keyOf(p.x + dx, p.y + dy))) orth += 1;
              }
              return open * 0.95 + riverScore + orth * 0.5 + hash2d(p.x, p.y, mapSeed + 71) * 0.45;
            };
            return scoreCity(b) - scoreCity(a);
          });

        for (const pt of candidates) {
          if (existingCitiesCount >= desiredCities) break;
          if (!farFromReg(pt.x, pt.y, boardSize <= 9 ? 2.5 : 3.2)) continue;
          const open = emptyOpenCountAt(pt.x, pt.y, 2);
          const age = localAgeAt(pt.x, pt.y);
          const growth = open * 1.15 + age * 0.85 + area * 0.16;
          const tier: 1 | 2 | 3 =
            open >= 5 && (age >= 9 || growth >= 19)
              ? 3
              : open >= 2 && (age >= 4 || growth >= 10)
                ? 2
                : 1;
          const names = pickUniqueLocalizedNames(
            region.side === 1 ? BLACK_CITY_POOLS : WHITE_CITY_POOLS,
            world.usedCityNames,
            pt.x,
            pt.y,
            mapSeed + 911
          );
          const spawned: PersistedSettlement = {
            id: `s-${world.nextSeq++}`,
            x: pt.x,
            y: pt.y,
            kind: "city",
            tier,
            side: region.side,
            names,
            suburbCells: []
          };
          world.settlements.set(spawned.id, spawned);
          regPersisted.push(spawned);
          claimedSuburbs.add(keyOf(pt.x, pt.y));
          existingCitiesCount += 1;
        }
      }
    }

    // 5. Monotonically expand suburb cottages in place without reshuffling already built cells
    for (const s of regPersisted) {
      const maxSuburbs =
        s.kind === "port_city" ? (s.tier >= 3 ? 3 : 2) : s.tier === 3 ? 6 : s.tier === 2 ? 3 : 0;
      if (s.suburbCells.length < maxSuburbs) {
        const needed = maxSuburbs - s.suburbCells.length;
        const maxRadius = s.tier === 3 ? 2.15 : 1.48;
        const additions = region.cells
          .filter((pt) => {
            const k = keyOf(pt.x, pt.y);
            if (claimedSuburbs.has(k)) return false;
            if ((board[pt.y]?.[pt.x] ?? 0) !== 0) return false;
            const d = Math.hypot(pt.x - s.x, pt.y - s.y);
            if (d <= 0.1 || d > maxRadius) return false;
            return riverDistanceAtGrid(pt.x, pt.y, rivers) >= 0.44;
          })
          .sort((a, b) => {
            const da = Math.hypot(a.x - s.x, a.y - s.y) + hash2d(a.x, a.y, mapSeed) * 0.25;
            const db = Math.hypot(b.x - s.x, b.y - s.y) + hash2d(b.x, b.y, mapSeed) * 0.25;
            return da - db;
          })
          .slice(0, needed);

        for (const sc of additions) {
          claimedSuburbs.add(keyOf(sc.x, sc.y));
          s.suburbCells.push(sc);
        }
      }

      settlements.push({
        id: s.id,
        x: s.x,
        y: s.y,
        kind: s.kind,
        tier: s.tier,
        side: s.side,
        name: s.names[locale] ?? s.names["en-US"],
        suburbCells: s.suburbCells.slice()
      });
    }

    // 6. Dynamic Auto-Pathfinding Roads with Shared Trunks & Near-Duplicate Deduplication
    if (regPersisted.length >= 2) {
      const parent = new Map<string, string>();
      for (const s of regPersisted) parent.set(s.id, s.id);
      const findRoot = (id: string): string => {
        let cur = id;
        while (parent.get(cur) !== cur) {
          cur = parent.get(cur) ?? cur;
        }
        return cur;
      };
      const unionRoot = (a: string, b: string) => {
        const ra = findRoot(a);
        const rb = findRoot(b);
        if (ra !== rb) parent.set(rb, ra);
      };

      interface PairCand {
        u: PersistedSettlement;
        v: PersistedSettlement;
        dist: number;
      }
      const pairs: PairCand[] = [];
      for (let i = 0; i < regPersisted.length; i += 1) {
        for (let j = i + 1; j < regPersisted.length; j += 1) {
          const a = regPersisted[i];
          const b = regPersisted[j];
          pairs.push({ u: a, v: b, dist: Math.hypot(a.x - b.x, a.y - b.y) });
        }
      }
      pairs.sort((p, q) => {
        if (Math.abs(p.dist - q.dist) > 1e-6) return p.dist - q.dist;
        const pa = Math.min(p.u.y * 100 + p.u.x, p.v.y * 100 + p.v.x);
        const qa = Math.min(q.u.y * 100 + q.u.x, q.v.y * 100 + q.v.x);
        return pa - qa;
      });

      const mstPairs: PairCand[] = [];
      const nonMstPairs: PairCand[] = [];
      for (const cand of pairs) {
        if (findRoot(cand.u.id) !== findRoot(cand.v.id)) {
          unionRoot(cand.u.id, cand.v.id);
          mstPairs.push(cand);
        } else {
          nonMstPairs.push(cand);
        }
      }

      const routedCells = new Set<string>();
      const adjacentToRoad = new Set<string>();
      const recordRoutedPath = (gpList: Point[]) => {
        for (const gp of gpList) {
          routedCells.add(keyOf(gp.x, gp.y));
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1]
          ]) {
            adjacentToRoad.add(keyOf(gp.x + dx, gp.y + dy));
          }
        }
      };

      const routedSegments: { path: Point[]; tier: 1 | 2 | 3 }[] = [];
      const treeAdj = new Map<string, { to: Point; cost: number }[]>();

      const addPairRoute = (pair: PairCand, isChord: boolean): boolean => {
        const gridPath = findRegionPath(
          region,
          board,
          field,
          pair.u,
          pair.v,
          routedCells,
          adjacentToRoad
        );
        if (gridPath.length < 2) return false;

        if (isChord) {
          const interior = gridPath.slice(1, -1);
          if (interior.length < 3) return false;
          let closeCount = 0;
          for (const gp of interior) {
            const k = keyOf(gp.x, gp.y);
            if (routedCells.has(k) || adjacentToRoad.has(k)) closeCount += 1;
          }
          if (closeCount / interior.length > 0.35) return false;
        }

        let ageSum = 0;
        for (const gp of gridPath) {
          ageSum += territoryAge[gp.y]?.[gp.x] ?? 0;
        }
        const pathAge = ageSum / gridPath.length;
        const maxEndpointTier = Math.max(pair.u.tier, pair.v.tier) as 1 | 2 | 3;
        const roadTier: 1 | 2 | 3 =
          pair.u.tier >= 2 && pair.v.tier >= 2 && pathAge >= 10
            ? 3
            : maxEndpointTier === 1 && pathAge >= 5
              ? 2
              : maxEndpointTier;

        routedSegments.push({ path: gridPath, tier: roadTier });
        recordRoutedPath(gridPath);

        if (!isChord) {
          const kU = keyOf(pair.u.x, pair.u.y);
          const kV = keyOf(pair.v.x, pair.v.y);
          const listU = treeAdj.get(kU) ?? [];
          listU.push({ to: pair.v, cost: gridPath.length - 1 });
          treeAdj.set(kU, listU);
          const listV = treeAdj.get(kV) ?? [];
          listV.push({ to: pair.u, cost: gridPath.length - 1 });
          treeAdj.set(kV, listV);
        }
        return true;
      };

      for (const pair of mstPairs) {
        addPairRoute(pair, false);
      }

      // Allow at most 1 distinct scenic loop edge if MST detour is long (>= 2.2x) and non-parallel
      if (regPersisted.length >= 4 && nonMstPairs.length > 0) {
        const mstDistance = (start: Point, goal: Point): number => {
          const sK = keyOf(start.x, start.y);
          const gK = keyOf(goal.x, goal.y);
          const q: { key: string; d: number }[] = [{ key: sK, d: 0 }];
          const seen = new Set<string>([sK]);
          for (let qi = 0; qi < q.length; qi += 1) {
            const cur = q[qi];
            if (cur.key === gK) return cur.d;
            for (const nxt of treeAdj.get(cur.key) ?? []) {
              const nk = keyOf(nxt.to.x, nxt.to.y);
              if (seen.has(nk)) continue;
              seen.add(nk);
              q.push({ key: nk, d: cur.d + nxt.cost });
            }
          }
          return Infinity;
        };

        for (const cand of nonMstPairs) {
          if (cand.dist > 8) break;
          if (mstDistance(cand.u, cand.v) < cand.dist * 2.2) continue;
          if (addPairRoute(cand, true)) break;
        }
      }

      // Canonical undirected edge map so converging routes merge cleanly into single trunk splines
      interface GridEdge {
        key: string;
        kA: string;
        kB: string;
        tier: 1 | 2 | 3;
      }
      const edgeMap = new Map<string, GridEdge>();
      const ptByKey = new Map<string, Point>();
      const adj = new Map<string, { neighborKey: string; edgeKey: string }[]>();

      for (const seg of routedSegments) {
        for (let i = 0; i < seg.path.length - 1; i += 1) {
          const pa = seg.path[i];
          const pb = seg.path[i + 1];
          const ka = keyOf(pa.x, pa.y);
          const kb = keyOf(pb.x, pb.y);
          if (ka === kb) continue;
          ptByKey.set(ka, { x: pa.x, y: pa.y });
          ptByKey.set(kb, { x: pb.x, y: pb.y });
          const [k1, k2] = ka < kb ? [ka, kb] : [kb, ka];
          const ek = `${k1}|${k2}`;
          const existing = edgeMap.get(ek);
          if (existing) {
            if (seg.tier > existing.tier) existing.tier = seg.tier;
          } else {
            edgeMap.set(ek, { key: ek, kA: k1, kB: k2, tier: seg.tier });
            const adj1 = adj.get(k1) ?? [];
            adj1.push({ neighborKey: k2, edgeKey: ek });
            adj.set(k1, adj1);
            const adj2 = adj.get(k2) ?? [];
            adj2.push({ neighborKey: k1, edgeKey: ek });
            adj.set(k2, adj2);
          }
        }
      }

      // Decompose undirected road graph into unique maximal non-branching chains (stopping at settlements/junctions)
      const settlementKeySet = new Set(regPersisted.map((s) => keyOf(s.x, s.y)));
      const isStopNode = (nk: string) =>
        (adj.get(nk)?.length ?? 0) !== 2 || settlementKeySet.has(nk);

      const visitedEdges = new Set<string>();
      const chains: { pts: Point[]; tier: 1 | 2 | 3 }[] = [];

      const traceChainFrom = (startKey: string, nextNeighborKey: string, firstEdgeKey: string) => {
        visitedEdges.add(firstEdgeKey);
        const pts: Point[] = [];
        const pStart = ptByKey.get(startKey);
        if (pStart) pts.push(pStart);
        let tier = edgeMap.get(firstEdgeKey)?.tier ?? 1;
        let curKey = nextNeighborKey;

        while (true) {
          const pCur = ptByKey.get(curKey);
          if (pCur) pts.push(pCur);
          if (isStopNode(curKey) || curKey === startKey) break;
          const inc = adj.get(curKey) ?? [];
          const nextInc = inc.find((e) => !visitedEdges.has(e.edgeKey));
          if (!nextInc) break;
          visitedEdges.add(nextInc.edgeKey);
          const nt = edgeMap.get(nextInc.edgeKey)?.tier ?? 1;
          if (nt > tier) tier = nt;
          curKey = nextInc.neighborKey;
        }
        if (pts.length >= 2) {
          chains.push({ pts, tier });
        }
      };

      const sortedStopKeys = Array.from(adj.keys())
        .filter((k) => isStopNode(k))
        .sort();
      for (const sk of sortedStopKeys) {
        const inc = (adj.get(sk) ?? []).slice().sort((a, b) => a.edgeKey.localeCompare(b.edgeKey));
        for (const e of inc) {
          if (!visitedEdges.has(e.edgeKey)) {
            traceChainFrom(sk, e.neighborKey, e.edgeKey);
          }
        }
      }
      // Handle any rare pure cycle left with degree 2 everywhere
      for (const edge of edgeMap.values()) {
        if (!visitedEdges.has(edge.key)) {
          traceChainFrom(edge.kA, edge.kB, edge.key);
        }
      }

      for (const chain of chains) {
        const pFirst = chain.pts[0];
        const pLast = chain.pts[chain.pts.length - 1];
        const orderedPts =
          keyOf(pFirst.x, pFirst.y) <= keyOf(pLast.x, pLast.y)
            ? chain.pts
            : chain.pts.slice().reverse();
        const f = orderedPts[0];
        const l = orderedPts[orderedPts.length - 1];
        const chainSeed =
          (mapSeed ^ Math.imul(f.x * 131 + f.y, 2654435761) ^ Math.imul(l.x * 197 + l.y, 2246822519)) | 0;

        const screenPts = buildWindingRoadScreenPoints(orderedPts, metrics, chainSeed, f, l);
        roads.push({ screenPts, tier: chain.tier, side: region.side });

        for (let i = 0; i < screenPts.length - 1; i += 1) {
          const rA = screenPts[i];
          const rB = screenPts[i + 1];
          const angle = Math.atan2(rB.y - rA.y, rB.x - rA.x);
          for (const seg of riverScreenSegs) {
            const hit = segmentIntersection(rA.x, rA.y, rB.x, rB.y, seg.ax, seg.ay, seg.bx, seg.by);
            if (!hit) continue;
            const minSep = Math.max(8, cell * 0.65);
            const existing = bridges.find((br) => Math.hypot(br.x - hit.x, br.y - hit.y) < minSep);
            if (existing) {
              if (chain.tier > existing.tier) existing.tier = chain.tier;
              continue;
            }
            bridges.push({
              x: hit.x,
              y: hit.y,
              angle,
              span: Math.max(seg.widthPx * 2.5, cell * 0.48),
              tier: chain.tier
            });
          }
        }
      }
    }

    // 7. Settlement Labels & Block-Centered Persistent Region Labels
    for (const s of regPersisted) {
      const sizePx = Math.max(9.5, Math.min(12.2, cell * (s.tier >= 3 ? 0.34 : 0.31)));
      let lx = pad + s.x * cell;
      let ly = pad + s.y * cell + cell * 0.62;
      if (s.kind === "port" || s.kind === "port_city") {
        if (s.y === boardSize - 1) ly = pad + s.y * cell - cell * 0.56;
        else if (s.y === 0) ly = pad + s.y * cell + cell * 0.6;
        if (s.x === 0) lx += cell * 0.44;
        else if (s.x === boardSize - 1) lx -= cell * 0.44;
      }
      labels.push({
        text: s.names[locale] ?? s.names["en-US"],
        x: lx,
        y: ly,
        kind: s.kind === "city" ? "city" : "port",
        side: s.side,
        fontSize: sizePx,
        priority: s.kind === "city" ? 10 + s.tier : 8
      });
    }

    let persistedLabel = regionLabelByRegion.get(rIdx);
    const visualCenter =
      persistedLabel || area >= minRegionLabelArea ? computeRegionVisualCenter(region, boardSize) : null;

    if (!persistedLabel && area >= minRegionLabelArea && visualCenter) {
      const geo = classifyRegionGeography(region, boardSize, rivers);
      const names = buildRegionLocalizedNames(
        visualCenter.center,
        geo,
        mapSeed,
        world.usedRegionNames
      );
      const seq = world.nextSeq++;
      persistedLabel = {
        id: `rl-${seq}`,
        seq,
        side: region.side,
        anchorX: visualCenter.center.x,
        anchorY: visualCenter.center.y,
        geo,
        names
      };
      world.regionLabels.set(persistedLabel.id, persistedLabel);
      regionLabelByRegion.set(rIdx, persistedLabel);
    }

    if (persistedLabel && visualCenter) {
      const nextGeo = classifyRegionGeography(
        region,
        boardSize,
        rivers,
        persistedLabel.geo
      );
      const movedFarOnMerge =
        mergedRegions.has(rIdx) &&
        Math.hypot(
          visualCenter.center.x - persistedLabel.anchorX,
          visualCenter.center.y - persistedLabel.anchorY
        ) >= 2.5;
      const geoChanged =
        nextGeo.dirCode !== persistedLabel.geo.dirCode ||
        nextGeo.touchesCoast !== persistedLabel.geo.touchesCoast ||
        nextGeo.hasRiver !== persistedLabel.geo.hasRiver ||
        nextGeo.isGrand !== persistedLabel.geo.isGrand ||
        movedFarOnMerge;
      if (geoChanged) {
        const prevNames = persistedLabel.names;
        persistedLabel.names = buildRegionLocalizedNames(
          visualCenter.center,
          nextGeo,
          mapSeed,
          world.usedRegionNames
        );
        for (const loc of ALL_LOCALES) {
          if (persistedLabel.names[loc] !== prevNames[loc]) {
            world.usedRegionNames[loc].delete(prevNames[loc]);
          }
        }
        persistedLabel.geo = nextGeo;
      }
      // Track current block center while smoothly re-anchoring inside the block
      persistedLabel.anchorX = visualCenter.center.x;
      persistedLabel.anchorY = visualCenter.center.y;
      const rawName = persistedLabel.names[locale] ?? persistedLabel.names["en-US"];
      const spacedName = spacedRegionScript
        ? rawName.split("").join(" ")
        : locale === "ko-KR"
          ? rawName
          : rawName.toUpperCase();
      const regionFontSize = spacedRegionScript
        ? Math.max(11.5, Math.min(16, cell * 0.42))
        : locale === "ko-KR"
          ? Math.max(10.5, Math.min(14.5, cell * 0.39))
          : Math.max(9.5, Math.min(13, cell * 0.34));
      labels.push({
        text: spacedName,
        x: pad + visualCenter.center.x * cell,
        y: pad + visualCenter.center.y * cell,
        kind: "region",
        side: region.side,
        fontSize: regionFontSize,
        priority: 2,
        boundsPx: {
          minX: pad + visualCenter.bounds.minX * cell,
          maxX: pad + visualCenter.bounds.maxX * cell,
          minY: pad + visualCenter.bounds.minY * cell,
          maxY: pad + visualCenter.bounds.maxY * cell
        }
      });
    }
  }

  return { field, regions, rivers, settlements, roads, bridges, labels };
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
    const h = cell * 0.24;
    const w = cell * 0.14;
    ctx.fillStyle = "rgba(22, 48, 40, 0.34)";
    for (const ox of [-w * 0.65, w * 0.65]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy - h * 0.55);
      ctx.lineTo(cx + ox - w * 0.72, cy + h * 0.45);
      ctx.lineTo(cx + ox + w * 0.72, cy + h * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = "rgba(138, 114, 72, 0.3)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy + cell * 0.14, cell * 0.22, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTieredWindingRoad(
  ctx: CanvasRenderingContext2D,
  road: RoadSpline,
  cell: number
): void {
  const { screenPts, tier, side } = road;
  if (screenPts.length < 2) return;

  const traceSmooth = () => {
    ctx.beginPath();
    ctx.moveTo(screenPts[0].x, screenPts[0].y);
    for (let i = 1; i < screenPts.length - 1; i += 1) {
      const mx = (screenPts[i].x + screenPts[i + 1].x) * 0.5;
      const my = (screenPts[i].y + screenPts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(screenPts[i].x, screenPts[i].y, mx, my);
    }
    const last = screenPts[screenPts.length - 1];
    ctx.lineTo(last.x, last.y);
  };

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (tier === 1) {
    traceSmooth();
    ctx.setLineDash([Math.max(2.2, cell * 0.12), Math.max(2, cell * 0.11)]);
    ctx.strokeStyle = "rgba(116, 82, 42, 0.64)";
    ctx.lineWidth = Math.max(1.4, cell * 0.075);
    ctx.stroke();
  } else if (tier === 2) {
    traceSmooth();
    ctx.strokeStyle = "rgba(92, 68, 42, 0.44)";
    ctx.lineWidth = Math.max(3.2, cell * 0.16);
    ctx.stroke();

    traceSmooth();
    ctx.strokeStyle = "rgba(232, 210, 162, 0.82)";
    ctx.lineWidth = Math.max(2, cell * 0.105);
    ctx.stroke();

    traceSmooth();
    ctx.setLineDash([Math.max(1.6, cell * 0.09), Math.max(2.4, cell * 0.14)]);
    ctx.strokeStyle = "rgba(128, 96, 54, 0.55)";
    ctx.lineWidth = Math.max(1.0, cell * 0.045);
    ctx.stroke();
  } else {
    traceSmooth();
    ctx.strokeStyle = side === 1 ? "rgba(196, 152, 58, 0.65)" : "rgba(62, 108, 178, 0.62)";
    ctx.lineWidth = Math.max(4.4, cell * 0.22);
    ctx.stroke();

    traceSmooth();
    ctx.strokeStyle = "rgba(246, 232, 194, 0.9)";
    ctx.lineWidth = Math.max(2.6, cell * 0.135);
    ctx.stroke();

    traceSmooth();
    ctx.setLineDash([Math.max(2.2, cell * 0.11), Math.max(2.2, cell * 0.11)]);
    ctx.strokeStyle = side === 1 ? "rgba(92, 58, 22, 0.55)" : "rgba(46, 74, 122, 0.52)";
    ctx.lineWidth = Math.max(1.1, cell * 0.05);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBridgeIcon(ctx: CanvasRenderingContext2D, br: RiverBridge, cell: number): void {
  const halfLen = Math.max(br.span * 0.62, cell * 0.28);
  const halfWid = Math.max(2.6, cell * (br.tier === 3 ? 0.16 : br.tier === 2 ? 0.13 : 0.11));

  ctx.save();
  ctx.translate(br.x, br.y);
  ctx.rotate(br.angle);

  // Drop shadow on water
  ctx.fillStyle = "rgba(6, 18, 28, 0.36)";
  ctx.fillRect(-halfLen, -halfWid + 1.5, halfLen * 2, halfWid * 2);

  // Bridge stone abutments at both banks
  ctx.fillStyle = "#5c4c3a";
  ctx.fillRect(-halfLen - 1.2, -halfWid * 1.15, 2.4, halfWid * 2.3);
  ctx.fillRect(halfLen - 1.2, -halfWid * 1.15, 2.4, halfWid * 2.3);

  // Bridge deck (warm timber for Lv.1, cut stone for Lv.2/3)
  ctx.fillStyle = br.tier === 1 ? "#c28c54" : "#ece0be";
  ctx.strokeStyle = br.tier === 1 ? "#5a3717" : "#56432e";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-halfLen, -halfWid, halfLen * 2, halfWid * 2, 2);
  ctx.fill();
  ctx.stroke();

  // Plank / stone joints across deck
  ctx.strokeStyle = br.tier === 1 ? "rgba(74, 42, 16, 0.55)" : "rgba(116, 98, 72, 0.45)";
  ctx.lineWidth = 0.85;
  for (const offset of [-0.55, -0.18, 0.18, 0.55]) {
    const px = offset * halfLen;
    ctx.beginPath();
    ctx.moveTo(px, -halfWid * 0.85);
    ctx.lineTo(px, halfWid * 0.85);
    ctx.stroke();
  }

  // Twin side parapet railings
  ctx.strokeStyle = br.tier === 3 ? "#d4af37" : "#4b3822";
  ctx.lineWidth = Math.max(1.2, cell * 0.04);
  ctx.beginPath();
  ctx.moveTo(-halfLen * 0.95, -halfWid);
  ctx.lineTo(halfLen * 0.95, -halfWid);
  ctx.moveTo(-halfLen * 0.95, halfWid);
  ctx.lineTo(halfLen * 0.95, halfWid);
  ctx.stroke();

  ctx.restore();
}

function drawSuburbCluster(
  ctx: CanvasRenderingContext2D,
  sc: Point,
  anchor: Point,
  metrics: BoardMetrics,
  side: 1 | -1,
  tier: 1 | 2 | 3,
  mapSeed: number
): void {
  const { pad, cell } = metrics;
  const cx = pad + sc.x * cell;
  const cy = pad + sc.y * cell;
  const ax = pad + anchor.x * cell;
  const ay = pad + anchor.y * cell;
  const isBlack = side === 1;

  ctx.save();
  // Short stone street linking suburb district back to the city center
  ctx.strokeStyle = tier >= 3 ? "rgba(232, 206, 152, 0.65)" : "rgba(196, 168, 118, 0.52)";
  ctx.lineWidth = Math.max(1.4, cell * 0.075);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(cx, cy);
  ctx.stroke();

  const houseCount = tier >= 3 ? 2 : 1;
  for (let i = 0; i < houseCount; i += 1) {
    const jx = (hash2d(sc.x + i * 7, sc.y, mapSeed + 13) - 0.5) * cell * 0.34;
    const jy = (hash2d(sc.x, sc.y + i * 11, mapSeed + 29) - 0.5) * cell * 0.28;
    const hx = cx + (houseCount === 2 ? (i === 0 ? -cell * 0.16 : cell * 0.16) : 0) + jx * 0.4;
    const hy = cy + jy * 0.4;
    const hw = Math.max(2.6, cell * 0.22);
    const hh = Math.max(2.2, cell * 0.16);

    ctx.fillStyle = isBlack ? "#2e3946" : "#f6f0e2";
    ctx.strokeStyle = isBlack ? "#c8a448" : "#4b74aa";
    ctx.lineWidth = 0.85;
    ctx.fillRect(hx - hw * 0.5, hy - hh * 0.3, hw, hh);
    ctx.strokeRect(hx - hw * 0.5, hy - hh * 0.3, hw, hh);

    ctx.fillStyle = isBlack ? "#9c382c" : "#5682ba";
    ctx.beginPath();
    ctx.moveTo(hx, hy - hh * 0.88);
    ctx.lineTo(hx - hw * 0.64, hy - hh * 0.28);
    ctx.lineTo(hx + hw * 0.64, hy - hh * 0.28);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPortOrPortCity(
  ctx: CanvasRenderingContext2D,
  s: Settlement,
  metrics: BoardMetrics,
  boardSize: number,
  mapSeed: number
): void {
  const { pad, cell } = metrics;
  const cx = pad + s.x * cell;
  const cy = pad + s.y * cell;
  const isPortCity = s.kind === "port_city";
  const isBlack = s.side === 1;

  for (const sc of s.suburbCells) {
    drawSuburbCluster(ctx, sc, s, metrics, s.side, s.tier, mapSeed);
  }

  let dx = 0;
  let dy = 0;
  if (s.x === 0) dx = -1;
  else if (s.x === boardSize - 1) dx = 1;
  if (s.y === 0) dy = -1;
  else if (s.y === boardSize - 1) dy = 1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const pierLen = Math.min(pad * 0.58, cell * (isPortCity ? 1.0 : 0.82));
  const tipX = cx + ux * pierLen;
  const tipY = cy + uy * pierLen;

  ctx.save();
  // Stone breakwater wall for Port Cities
  if (isPortCity) {
    ctx.strokeStyle = isBlack ? "#68737f" : "#d9d1c2";
    ctx.lineWidth = Math.max(3.6, cell * 0.18);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + px * cell * 0.34, cy + py * cell * 0.34);
    ctx.quadraticCurveTo(
      cx + ux * pierLen * 0.72 + px * cell * 0.42,
      cy + uy * pierLen * 0.72 + py * cell * 0.42,
      tipX + px * cell * 0.16,
      tipY + py * cell * 0.16
    );
    ctx.stroke();
  }

  // Timber pier jutting into ocean
  ctx.strokeStyle = "#6e4724";
  ctx.lineWidth = Math.max(2.8, cell * 0.14);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx + ux * cell * 0.1, cy + uy * cell * 0.1);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.strokeStyle = "#d9b478";
  ctx.lineWidth = 1.0;
  for (const t of [0.4, 0.7, 0.95]) {
    const bx = cx + ux * pierLen * t;
    const by = cy + uy * pierLen * t;
    const hw = Math.max(2.0, cell * 0.1);
    ctx.beginPath();
    ctx.moveTo(bx - px * hw, by - py * hw);
    ctx.lineTo(bx + px * hw, by + py * hw);
    ctx.stroke();
  }

  // Moored sailboat(s)
  const boatOffsets = isPortCity ? [0.28, -0.32] : [0.24];
  for (const sideMul of boatOffsets) {
    const boatX = tipX + px * cell * sideMul + ux * cell * 0.14;
    const boatY = tipY + py * cell * sideMul + uy * cell * 0.14;
    const bs = Math.max(3.0, cell * 0.17);
    ctx.fillStyle = "#5c3b1e";
    ctx.beginPath();
    ctx.moveTo(boatX - bs * 0.8, boatY);
    ctx.lineTo(boatX + bs * 0.8, boatY);
    ctx.lineTo(boatX + bs * 0.45, boatY + bs * 0.42);
    ctx.lineTo(boatX - bs * 0.45, boatY + bs * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isBlack ? "#f3d488" : "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(boatX, boatY - bs * 1.15);
    ctx.lineTo(boatX + bs * 0.72, boatY - bs * 0.08);
    ctx.lineTo(boatX, boatY - bs * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  // Harbor Guildhall / Lighthouse for Port City or small shore house for Port
  const r = Math.max(3.2, cell * (isPortCity ? 0.24 : 0.15));
  ctx.fillStyle = isBlack ? "#27313d" : "#efe9d9";
  ctx.strokeStyle = isBlack ? "#e4be62" : "#3f6ca8";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.rect(cx - r * 0.7, cy - r * 0.45, r * 1.4, r * 0.9);
  ctx.fill();
  ctx.stroke();

  if (isPortCity) {
    // Lighthouse tower + warm beacon
    const lx = cx + px * r * 0.85;
    const ly = cy + py * r * 0.85;
    ctx.fillStyle = isBlack ? "#1e2631" : "#fffcf4";
    ctx.fillRect(lx - r * 0.22, ly - r * 0.95, r * 0.44, r * 0.95);
    ctx.strokeRect(lx - r * 0.22, ly - r * 0.95, r * 0.44, r * 0.95);
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(lx, ly - r * 1.0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawExpandingCity(
  ctx: CanvasRenderingContext2D,
  s: Settlement,
  metrics: BoardMetrics,
  mapSeed: number
): void {
  const { pad, cell } = metrics;
  const cx = pad + s.x * cell;
  const cy = pad + s.y * cell;
  const isBlack = s.side === 1;
  const accent = isBlack ? "#e4be62" : "#3f6ca8";
  const roof = isBlack ? "#b9382c" : "#4474ba";

  // 1. Suburb expansion districts spread across surrounding empty territory cells
  for (const sc of s.suburbCells) {
    drawSuburbCluster(ctx, sc, s, metrics, s.side, s.tier, mapSeed);
  }

  ctx.save();

  // 2. Irregular organic city wall ring for Lv.2 and Lv.3 cities
  if (s.tier >= 2) {
    const wallR = cell * (s.tier === 3 ? 0.64 : 0.48);
    const segs = s.tier === 3 ? 10 : 8;
    const wallPts: Point[] = [];
    for (let i = 0; i < segs; i += 1) {
      const ang = (i / segs) * Math.PI * 2;
      const wMod = 0.88 + hash2d(s.x * 13 + i, s.y * 17, mapSeed + 31) * 0.24;
      wallPts.push({ x: cx + Math.cos(ang) * wallR * wMod, y: cy + Math.sin(ang) * wallR * wMod });
    }
    traceClosedSmoothPath(ctx, wallPts);
    ctx.fillStyle = isBlack ? "rgba(22, 30, 38, 0.32)" : "rgba(248, 243, 228, 0.44)";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = s.tier === 3 ? Math.max(1.8, cell * 0.085) : Math.max(1.3, cell * 0.065);
    ctx.stroke();

    if (s.tier === 3) {
      // Corner watchtowers on sprawling Lv.3 citadel perimeter
      for (let i = 0; i < segs; i += 2) {
        const pt = wallPts[i];
        ctx.fillStyle = isBlack ? "#242e3a" : "#f4eee0";
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(2, cell * 0.085), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // 3. Central Keep / Citadel
  const r = Math.max(4.4, cell * (s.tier === 3 ? 0.36 : s.tier === 2 ? 0.29 : 0.23));
  ctx.fillStyle = "rgba(10, 14, 18, 0.28)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.55, r * 0.95, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  if (s.tier >= 2) {
    ctx.fillStyle = isBlack ? "#27313d" : "#f5efe0";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.rect(cx - r * 0.68, cy - r * 0.2, r * 1.36, r * 0.74);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isBlack ? "#1e2631" : "#fffcf2";
    ctx.beginPath();
    ctx.rect(cx - r * 0.33, cy - r * 0.76, r * 0.66, r * 0.74);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * (s.tier === 3 ? 1.24 : 1.08));
    ctx.lineTo(cx - r * 0.44, cy - r * 0.72);
    ctx.lineTo(cx + r * 0.44, cy - r * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fde68a";
    ctx.fillRect(cx - r * 0.14, cy - r * 0.44, r * 0.28, r * 0.2);
    ctx.fillRect(cx - r * 0.48, cy + r * 0.08, r * 0.2, r * 0.2);
    ctx.fillRect(cx + r * 0.28, cy + r * 0.08, r * 0.2, r * 0.2);
  } else {
    // Lv.1 cozy hamlet gable house
    ctx.fillStyle = isBlack ? "#323c48" : "#f5efe2";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(cx - r * 0.56, cy - r * 0.12, r * 1.12, r * 0.64);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.66);
    ctx.lineTo(cx - r * 0.7, cy - r * 0.1);
    ctx.lineTo(cx + r * 0.7, cy - r * 0.1);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function drawKingdomFeaturesUnderStones(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  board: number[][],
  scene: KingdomScene,
  mapSeed: number
): void {
  const { pad, cell } = metrics;
  const occupiedKeys = new Set<string>();
  for (const s of scene.settlements) {
    occupiedKeys.add(keyOf(s.x, s.y));
    for (const sc of s.suburbCells) {
      occupiedKeys.add(keyOf(sc.x, sc.y));
    }
  }

  // Micro pines / sunlit hills in quiet empty clearings
  for (const region of scene.regions) {
    if (region.cells.length < 7) continue;
    for (const pt of region.cells) {
      if ((board[pt.y]?.[pt.x] ?? 0) !== 0) continue;
      if (occupiedKeys.has(keyOf(pt.x, pt.y))) continue;
      if (riverDistanceAtGrid(pt.x, pt.y, scene.rivers) < 0.55) continue;
      if (hash2d(pt.x, pt.y, mapSeed + 311) < 0.15) {
        drawMicroTerrain(ctx, pad + pt.x * cell, pad + pt.y * cell, cell, region.side);
      }
    }
  }

  // Winding tiered roads
  for (const road of scene.roads) {
    drawTieredWindingRoad(ctx, road, cell);
  }

  // Bridges spanning roads over rivers
  for (const br of scene.bridges) {
    drawBridgeIcon(ctx, br, cell);
  }

  // Settlements: Expanding Cities, Port Cities & Ports
  for (const s of scene.settlements) {
    if (s.kind === "port" || s.kind === "port_city") {
      drawPortOrPortCity(ctx, s, metrics, board.length, mapSeed);
    } else {
      drawExpandingCity(ctx, s, metrics, mapSeed);
    }
  }
}

export function drawKingdomCartographyLabels(
  ctx: CanvasRenderingContext2D,
  metrics: BoardMetrics,
  scene: KingdomScene
): void {
  if (scene.labels.length === 0) return;
  const { size, pad, cell } = metrics;
  interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  const placedCityBoxes: Box[] = [];
  const placedRegionBoxes: Box[] = [];
  const reservedIconBoxes: Box[] = scene.settlements.map((s) => {
    const cx = pad + s.x * cell;
    const cy = pad + s.y * cell;
    const rad = cell * (s.tier >= 3 ? 0.56 : 0.45);
    return { x1: cx - rad, y1: cy - rad, x2: cx + rad, y2: cy + rad };
  });

  const sorted = scene.labels.slice().sort((a, b) => b.priority - a.priority);

  const hitsAny = (box: Box, list: Box[]) =>
    list.some((p) => !(box.x2 < p.x1 || box.x1 > p.x2 || box.y2 < p.y1 || box.y1 > p.y2));

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  for (const lb of sorted) {
    const weight = lb.kind === "region" ? 600 : 700;
    ctx.font = `${weight} ${lb.fontSize.toFixed(1)}px ${CARTO_SERIF_FONT}`;
    const width = ctx.measureText(lb.text).width;
    const padX = lb.kind === "region" ? 4 : 4;
    const padY = lb.kind === "region" ? 3 : 2.5;
    const halfW = width * 0.5 + padX;
    const halfH = lb.fontSize * 0.56 + padY;

    const minX = Math.max(halfW + 4, pad * 0.4 + halfW);
    const maxX = Math.min(size - halfW - 4, size - pad * 0.4 - halfW);
    const minY = Math.max(halfH + 4, pad * 0.4 + halfH);
    const maxY = Math.min(size - halfH - 4, size - pad * 0.4 - halfH);

    if (lb.kind !== "region") {
      const cityOffsets: [number, number][] = [
        [0, 0],
        [0, -cell * 1.18],
        [cell * 0.65, -cell * 0.42],
        [-cell * 0.65, -cell * 0.42]
      ];
      let chosenX = Math.max(minX, Math.min(maxX, lb.x));
      let chosenY = Math.max(minY, Math.min(maxY, lb.y));
      let placedBox: Box | null = null;

      for (const [ox, oy] of cityOffsets) {
        const tx = Math.max(minX, Math.min(maxX, lb.x + ox));
        const ty = Math.max(minY, Math.min(maxY, lb.y + oy));
        const box = { x1: tx - halfW, y1: ty - halfH, x2: tx + halfW, y2: ty + halfH };
        if (!hitsAny(box, placedCityBoxes)) {
          chosenX = tx;
          chosenY = ty;
          placedBox = box;
          break;
        }
      }
      if (!placedBox) {
        placedBox = {
          x1: chosenX - halfW,
          y1: chosenY - halfH,
          x2: chosenX + halfW,
          y2: chosenY + halfH
        };
      }
      placedCityBoxes.push(placedBox);

      ctx.strokeStyle = "rgba(246, 236, 208, 0.9)";
      ctx.lineWidth = 2.8;
      ctx.strokeText(lb.text, chosenX, chosenY);
      ctx.fillStyle = lb.side === 1 ? "#1b262c" : "#1f3d6e";
      ctx.fillText(lb.text, chosenX, chosenY);
      continue;
    }

    // Center-first spiral for region labels, keeping inside region bounds and strictly clear of city labels
    const regionOffsets: [number, number][] = [
      [0, 0],
      [0, -cell * 0.72],
      [0, cell * 0.72],
      [-cell * 0.85, 0],
      [cell * 0.85, 0],
      [0, -cell * 1.28],
      [0, cell * 1.28],
      [-cell * 0.95, -cell * 0.78],
      [cell * 0.95, -cell * 0.78],
      [-cell * 0.95, cell * 0.78],
      [cell * 0.95, cell * 0.78],
      [0, -cell * 1.8],
      [0, cell * 1.8],
      [-cell * 1.5, 0],
      [cell * 1.5, 0]
    ];

    let chosenX = 0;
    let chosenY = 0;
    let chosenBox: Box | null = null;
    const bnd = lb.boundsPx;
    const clampRegionPos = (rx: number, ry: number): [number, number] => {
      const rMinX = bnd ? Math.max(minX, bnd.minX - cell * 0.35) : minX;
      const rMaxX = bnd ? Math.min(maxX, bnd.maxX + cell * 0.35) : maxX;
      const rMinY = bnd ? Math.max(minY, bnd.minY - cell * 0.35) : minY;
      const rMaxY = bnd ? Math.min(maxY, bnd.maxY + cell * 0.35) : maxY;
      const loX = Math.min(rMinX, rMaxX);
      const hiX = Math.max(rMinX, rMaxX);
      const loY = Math.min(rMinY, rMaxY);
      const hiY = Math.max(rMinY, rMaxY);
      return [Math.max(loX, Math.min(hiX, rx)), Math.max(loY, Math.min(hiY, ry))];
    };

    // Pass 1: zero overlap with cities, other regions, AND settlement icons
    for (const [ox, oy] of regionOffsets) {
      const [tx, ty] = clampRegionPos(lb.x + ox, lb.y + oy);
      const box = { x1: tx - halfW, y1: ty - halfH, x2: tx + halfW, y2: ty + halfH };
      if (!hitsAny(box, placedCityBoxes) && !hitsAny(box, placedRegionBoxes) && !hitsAny(box, reservedIconBoxes)) {
        chosenX = tx;
        chosenY = ty;
        chosenBox = box;
        break;
      }
    }

    // Pass 2: strictly zero overlap with city/port labels and other region labels
    if (!chosenBox) {
      for (const [ox, oy] of regionOffsets) {
        const [tx, ty] = clampRegionPos(lb.x + ox, lb.y + oy);
        const box = { x1: tx - halfW, y1: ty - halfH, x2: tx + halfW, y2: ty + halfH };
        if (!hitsAny(box, placedCityBoxes) && !hitsAny(box, placedRegionBoxes)) {
          chosenX = tx;
          chosenY = ty;
          chosenBox = box;
          break;
        }
      }
    }

    if (!chosenBox) continue; // Skip rather than obscuring a city name in an ultra-tight block
    placedRegionBoxes.push(chosenBox);

    ctx.strokeStyle = lb.side === 1 ? "rgba(18, 28, 24, 0.72)" : "rgba(248, 240, 218, 0.86)";
    ctx.lineWidth = 3.2;
    ctx.strokeText(lb.text, chosenX, chosenY);
    ctx.fillStyle = lb.side === 1 ? "rgba(244, 218, 148, 0.92)" : "rgba(44, 66, 108, 0.88)";
    ctx.fillText(lb.text, chosenX, chosenY);
  }

  ctx.restore();
}
