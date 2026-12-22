from __future__ import annotations

import random
import time
from collections.abc import Callable
from typing import Any

import app.config.gameplay as gameplay_config
from app.domain.coordinates import gtp_to_coord
from app.gameplay.effect_utils import diamond_points, get_square_points
from app.gameplay.quickthink_window import arm_quickthink_window


def pick_fog_mask(size: int, rng: random.Random, radius: int | None = None) -> list[tuple[int, int]]:
    cx = rng.randint(0, size - 1)
    cy = rng.randint(0, size - 1)
    eff_radius = gameplay_config.ROGUE_FOG_MASK_RADIUS if radius is None else max(1, int(radius))
    return get_square_points(cx, cy, eff_radius, size)


def pick_fog_point(game: Any, rng: random.Random) -> list[tuple[int, int]]:
    last_ai_coord = None
    for move_color, move in reversed(game.moves):
        if move_color != game.ai_color or move.upper() == "PASS":
            continue
        last_ai_coord = gtp_to_coord(move, game.size)
        break
    if last_ai_coord:
        candidates = [
            (x, y)
            for x, y in diamond_points(last_ai_coord[0], last_ai_coord[1], 1, game.size)
            if game.board[y][x] == 0
        ]
        if candidates:
            return [rng.choice(candidates)]
        return []

    candidates = [
        (x, y)
        for y in range(game.size)
        for x in range(game.size)
        if game.board[y][x] == 0
    ]
    return [rng.choice(candidates)] if candidates else []


def get_ai_rogue_forbidden_points(game: Any) -> list[tuple[int, int]]:
    card = game.ai_rogue_card
    if card in {"blackhole", "golden_corner", "fog"}:
        return list(game.ai_rogue_seal_points)
    return []


def get_player_bonus_forbidden_points(game: Any, color: str) -> set[tuple[int, int]]:
    if game.two_player or color != game.player_color:
        return set()
    return set(get_ai_rogue_forbidden_points(game))


def has_methodical_card(game: Any) -> bool:
    return bool(
        game.rogue_card == "methodical"
        or "methodical" in getattr(game, "challenge_cards", [])
    )


def prepare_methodical_turn(game: Any) -> None:
    if game.two_player or not has_methodical_card(game):
        return
    if game.current_player != game.player_color or game.rogue_methodical_remaining > 0:
        return
    game.rogue_methodical_turns[game.player_color] += 1
    turn_count = game.rogue_methodical_turns[game.player_color]
    game.rogue_methodical_remaining = (
        gameplay_config.ROGUE_METHODICAL_BONUS_PLAYS
        if turn_count % gameplay_config.ROGUE_METHODICAL_BONUS_INTERVAL == 0
        else gameplay_config.ROGUE_METHODICAL_BASE_PLAYS
    )


def refresh_ai_rogue_player_turn(
    game: Any,
    *,
    rng_factory: Callable[[], random.Random] | None = None,
) -> None:
    if game.two_player or not game.ai_rogue_enabled or game.ai_rogue_card != "fog":
        return
    if game.current_player != game.player_color:
        game.ai_rogue_seal_points = []
        return

    rng = rng_factory() if rng_factory else random.Random(time.time_ns())
    player_move_count = sum(
        1
        for color, move in game.moves
        if color == game.player_color and move.upper() != "PASS"
    )
    if player_move_count < gameplay_config.ROGUE_FOG_AI_MOVES:
        game.ai_rogue_seal_points = pick_fog_mask(game.size, rng)
        return

    fog_pts: list[tuple[int, int]] = []
    for _ in range(gameplay_config.ROGUE_FOG_POST_MASK_POINTS):
        fog_pts.extend(pick_fog_point(game, rng))
    seen: set[tuple[int, int]] = set()
    game.ai_rogue_seal_points = [point for point in fog_pts if not (point in seen or seen.add(point))]


def prepare_player_turn_modifiers(game: Any) -> None:
    if game.two_player or game.current_player != game.player_color:
        return
    refresh_ai_rogue_player_turn(game)
    if game.rogue_card == "quickthink" or "quickthink" in getattr(game, "challenge_cards", []):
        arm_quickthink_window(game)
    prepare_methodical_turn(game)


def clear_player_turn_modifiers(game: Any) -> None:
    game.rogue_quickthink_stage = 0
