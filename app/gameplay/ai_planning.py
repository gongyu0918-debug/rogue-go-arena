"""Pure AI planning, search budgeting, and board restriction helpers (engine-agnostic)."""

from __future__ import annotations

import math
import random
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import app.config.gameplay as gameplay_config
from app.domain.coordinates import gtp_to_coord
from app.domain.event_text import event_text
from app.gameplay.effect_utils import (
    adjacent_points,
    diamond_points,
    get_blackhole_points,
    get_star_points,
    is_lowline,
)

RANK_ORDER = tuple(gameplay_config.RANK_VISITS.keys())


@dataclass(frozen=True)
class AiMovePlan:
    mode: str
    effective_level: str
    visits: int
    time_limit: float
    move_count: int
    ai_move_count: int


@dataclass(frozen=True)
class AiTargetPlan:
    coord: tuple[int, int]
    message: str


@dataclass(frozen=True)
class AiPointRestriction:
    kind: str  # "allow_only" | "avoid"
    points: list[tuple[int, int]]
    message: str


def compute_game_visits(
    level: str,
    move_count: int = -1,
    mode: str = "normal",
    *,
    cpu_mode: bool = False,
) -> int:
    if level == gameplay_config.STANDARD_AI_LEVEL:
        raw = gameplay_config.STANDARD_AI_VISITS
    else:
        raw = gameplay_config.RANK_VISITS.get(level, 800)
    visits = gameplay_config.MAX_GAME_VISITS if raw == 0 else min(raw, gameplay_config.MAX_GAME_VISITS)
    if mode == "rogue":
        visits = min(visits, gameplay_config.ROGUE_MAX_VISITS)
    if cpu_mode:
        visits = min(visits, gameplay_config.CPU_MAX_VISITS)
    if (
        0 <= move_count < gameplay_config.OPENING_MOVE_THRESHOLD
        and visits > gameplay_config.OPENING_MAX_VISITS
    ):
        visits = gameplay_config.OPENING_MAX_VISITS
    return visits


def standard_rank_equivalent() -> str:
    weaker = [
        rank for rank in RANK_ORDER
        if 0 < gameplay_config.RANK_VISITS[rank] < gameplay_config.STANDARD_AI_VISITS
    ]
    return weaker[-1] if weaker else RANK_ORDER[0]


def weaken_rank(level: str, steps: int = 1) -> str:
    if level == gameplay_config.STANDARD_AI_LEVEL:
        if steps <= 0:
            return level
        level, steps = standard_rank_equivalent(), steps - 1
    try:
        idx = RANK_ORDER.index(level)
    except ValueError:
        return level
    return RANK_ORDER[max(0, idx - steps)]


def strengthen_rank(level: str, steps: int = 1) -> str:
    if steps <= 0:
        return level
    if level == gameplay_config.STANDARD_AI_LEVEL:
        level, steps = standard_rank_equivalent(), steps - 1
    try:
        idx = RANK_ORDER.index(level)
    except ValueError:
        return level
    return RANK_ORDER[min(len(RANK_ORDER) - 1, idx + steps)]


_RANK_SAMPLING_BANDS: tuple[tuple[set[str], float, float, int], ...] = (
    ({"18k", "17k", "16k", "15k"}, 5.5, 2.6, 10),
    ({"14k", "13k", "12k"}, 3.2, 1.6, 8),
    ({"11k", "10k", "9k", "8k"}, 1.5, 0.85, 5),
    ({"7k", "6k", "5k", "4k"}, 0.45, 0.35, 3),
)


def rank_sampling_profile(level: str | None) -> tuple[float, float, int] | None:
    """Return ``(max_score_loss, temperature, top_k)`` for sampled kyu ranks, or ``None`` for top-1."""
    if not level:
        return None
    for ranks, max_loss, temp, top_k in _RANK_SAMPLING_BANDS:
        if level in ranks:
            return max_loss, temp, top_k
    return None


def choose_ranked_move(
    top_moves: list[dict[str, Any]],
    level: str | None,
    color: str,
    *,
    allow_set: set[tuple[int, int]] | None = None,
    avoid_set: set[tuple[int, int]] | None = None,
    forbid_pass_early: bool = False,
    board_checker: Callable[[int, int], bool] | None = None,
    rng: random.Random | None = None,
) -> str | None:
    """Sample a human-like move within a rank-appropriate scoreLead window."""
    profile = rank_sampling_profile(level)
    if profile is None or not top_moves:
        return None

    max_loss, temp, top_k = profile
    legal_non_pass: list[tuple[str, float]] = []
    has_pass = False

    for cand in top_moves:
        mv = str(cand.get("move") or "")
        if not mv:
            continue
        if mv.lower() == "pass":
            has_pass = True
            continue
        coord_x = cand.get("x")
        coord_y = cand.get("y")
        if coord_x is None or coord_y is None:
            continue
        pt = (int(coord_x), int(coord_y))
        if avoid_set and pt in avoid_set:
            continue
        if allow_set is not None and pt not in allow_set:
            continue
        if board_checker is not None and not board_checker(pt[0], pt[1]):
            continue
        raw_score = float(cand.get("score", 0.0))
        side_score = raw_score if color == "B" else -raw_score
        legal_non_pass.append((mv, side_score))

    if not legal_non_pass:
        if has_pass and not forbid_pass_early and allow_set is None:
            return "pass"
        return None

    best_score = max(score for _mv, score in legal_non_pass)
    window = [
        (mv, score)
        for mv, score in legal_non_pass[:top_k]
        if (best_score - score) <= max_loss
    ]
    if not window:
        return legal_non_pass[0][0]
    if len(window) == 1:
        return window[0][0]

    sampler = rng or random
    weights = [math.exp(-max(0.0, best_score - score) / max(0.05, temp)) for _mv, score in window]
    return sampler.choices([mv for mv, _score in window], weights=weights, k=1)[0]


def is_suspicious_ai_pass(game: Any, gtp_move: str, color: str) -> bool:
    if gtp_move.upper() != "PASS":
        return False
    non_pass_moves = sum(
        1 for move_color, move in game.moves
        if move_color == color and move.upper() != "PASS"
    )
    empty_points = sum(1 for row in game.board for cell in row if cell == 0)
    return non_pass_moves < 3 and empty_points > max(20, game.size * 2)


def plan_rogue_ai_search(
    game: Any,
    rogue_cards: set[str],
    *,
    move_count: int,
    ai_move_count: int,
    cpu_mode: bool = False,
) -> AiMovePlan:
    mode = "rogue" if rogue_cards else "normal"
    effective_level = game.level
    if "nerf" in rogue_cards:
        effective_level = weaken_rank(effective_level, 8)
    if "time_press" in rogue_cards:
        effective_level = weaken_rank(effective_level, 5)
    visits = compute_game_visits(effective_level, move_count, mode, cpu_mode=cpu_mode)

    if "nerf" in rogue_cards:
        visits = max(30, int(visits * gameplay_config.ROGUE_NERF_FACTOR))

    if move_count < gameplay_config.OPENING_MOVE_THRESHOLD:
        time_limit = min(3.0, gameplay_config.MAX_MOVE_TIME)
    elif visits > 5000:
        time_limit = gameplay_config.MAX_MOVE_TIME
    else:
        time_limit = 8.0

    if "time_press" in rogue_cards:
        time_limit = min(gameplay_config.ROGUE_TIME_PRESS_MAX_TIME, time_limit)
        visits = min(visits, gameplay_config.ROGUE_TIME_PRESS_MAX_VISITS)

    return AiMovePlan(
        mode=mode,
        effective_level=effective_level,
        visits=visits,
        time_limit=time_limit,
        move_count=move_count,
        ai_move_count=ai_move_count,
    )


def choose_tengen_target(game: Any, ai_move_count: int) -> AiTargetPlan | None:
    if ai_move_count >= gameplay_config.ROGUE_TENGEN_AI_MOVES:
        return None
    if ai_move_count == 0:
        c = game.size // 2
        return AiTargetPlan((c, c), event_text("card.tengen.first", "天元触发，AI 优先抢下天元", card="tengen"))
    return None


def tengen_followup_points(game: Any, ai_move_count: int) -> AiPointRestriction | None:
    if not (0 < ai_move_count < gameplay_config.ROGUE_TENGEN_AI_MOVES):
        return None
    c = game.size // 2
    available = [
        (x, y)
        for x, y in diamond_points(c, c, 2, game.size)
        if game.board[y][x] == 0
    ]
    if not available:
        return None
    return AiPointRestriction(
        "allow_only",
        available,
        event_text("card.tengen.pull", "天元牵引：AI 被限制在天元 5x5 菱形区域内落子", card="tengen"),
    )


def gravity_allowed_points(game: Any, ai_move_count: int) -> AiPointRestriction | None:
    if ai_move_count >= gameplay_config.ROGUE_GRAVITY_AI_MOVES:
        return None
    available = [(x, y) for x, y in get_star_points(game.size) if game.board[y][x] == 0]
    if not available:
        return None
    return AiPointRestriction(
        "allow_only",
        available,
        event_text("card.gravity.pull", "引力触发，AI 被限制在星位附近落子", card="gravity"),
    )


def lowline_allowed_points(game: Any, ai_move_count: int) -> AiPointRestriction | None:
    if ai_move_count >= gameplay_config.ROGUE_LOWLINE_AI_MOVES:
        return None
    allowed = [
        (x, y)
        for x in range(game.size)
        for y in range(game.size)
        if is_lowline(x, y, game.size) and game.board[y][x] == 0
    ]
    if not allowed:
        return None
    return AiPointRestriction(
        "allow_only",
        allowed,
        event_text("card.lowline.crawl", "低空飞行触发，AI 继续在低线路落子", card="lowline"),
    )


def sansan_opening_restriction(game: Any, ai_move_count: int) -> AiPointRestriction | None:
    if ai_move_count >= 3:
        return None
    points = [
        (base_x + dx, base_y + dy)
        for base_x in (0, game.size - 3)
        for base_y in (0, game.size - 3)
        for dy in range(3)
        for dx in range(3)
        if game.board[base_y + dy][base_x + dx] == 0
    ]
    if not points:
        return None
    return AiPointRestriction(
        "allow_only",
        points,
        event_text("card.sansan.rush", "三三开局触发，AI 前 3 手必须落在角部 3x3 区域", card="sansan", count=3),
    )


def shadow_followup_points(game: Any, color: str) -> AiPointRestriction | None:
    prev_ai_gtp = None
    for move_color, move_gtp in reversed(game.moves):
        if move_color == color and move_gtp.upper() != "PASS":
            prev_ai_gtp = move_gtp
            break
    if not prev_ai_gtp:
        return None
    coord = gtp_to_coord(prev_ai_gtp, game.size)
    if not coord:
        return None
    available = [
        (x, y) for x, y in adjacent_points(coord[0], coord[1], game.size) if game.board[y][x] == 0
    ]
    if not available:
        return None
    return AiPointRestriction(
        "allow_only",
        available,
        event_text("card.shadow.follow", "影子触发，AI 贴着自己的上一手继续下", card="shadow"),
    )


def rogue_forbidden_points(
    game: Any,
    rogue_cards: set[str],
    challenge_zone_points_fn: Any,
) -> list[tuple[int, int]]:
    if "seal" in rogue_cards and game.rogue_seal_points:
        return list(game.rogue_seal_points)
    if "fog" in rogue_cards and game.rogue_seal_points:
        return list(game.rogue_seal_points)
    if "blackhole" in rogue_cards:
        return challenge_zone_points_fn(game, get_blackhole_points(game.size))
    if "golden_corner" in rogue_cards and game.rogue_seal_points:
        return list(game.rogue_seal_points)
    return []


def choose_ai_style_move(
    game: Any,
    color: str,
    top_moves: list[dict[str, Any]],
    style: str,
) -> str | None:
    if style not in gameplay_config.AI_STYLE_OPTIONS or style == "balanced":
        return None
    best_move = None
    best_score = None
    for item in top_moves[:8]:
        gtp = (item.get("gtp") or item.get("move") or "").strip()
        coord = gtp_to_coord(gtp, game.size)
        if not coord:
            continue
        x, y = coord
        if game.board[y][x] != 0:
            continue
        score = _ai_style_target_score(game, color, coord, style)
        if best_score is None or score > best_score:
            best_score = score
            best_move = gtp
    return best_move


def _ai_style_target_score(game: Any, color: str, coord: tuple[int, int], style: str) -> float:
    x, y = coord
    center = (game.size - 1) / 2.0
    edge_dist = min(x, y, game.size - 1 - x, game.size - 1 - y)
    center_dist = abs(x - center) + abs(y - center)
    own = 1 if color == "B" else 2
    opp = 3 - own
    own_adj = sum(1 for nx, ny in game.neighbors(x, y) if game.board[ny][nx] == own)
    opp_adj = sum(1 for nx, ny in game.neighbors(x, y) if game.board[ny][nx] == opp)
    if style == "territory":
        return -edge_dist * 3 + own_adj - opp_adj * 0.25
    if style == "influence":
        return -center_dist * 2 + opp_adj * 0.4
    if style == "attack":
        return opp_adj * 4 + own_adj * 0.5 - edge_dist * 0.3
    if style == "defense":
        return own_adj * 4 + opp_adj * 0.2 - center_dist * 0.2
    return 0.0
