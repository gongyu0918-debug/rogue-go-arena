from __future__ import annotations

import random
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import app.config.gameplay as gameplay_config
from app.data.cards import challenge_card_category, challenge_category_counts
from app.domain.event_text import CORNER_IDS, event_text
from app.gameplay.card_upgrades import card_level_stats
from app.gameplay.effect_utils import (
    adjacent8_points,
    adjacent_points,
    apply_magic_points,
    clear_random_enemy_stones,
    diamond_points,
    find_five_or_more_lines,
    find_new_fool_shapes,
    get_blackhole_points,
    get_box_4x4_points,
    get_golden_corner_points,
    get_sansan_points,
    get_square_points,
    get_star_points,
    is_safe_bonus_point,
    komoku_shimari_candidates,
    line_five_windows,
    pick_joseki_targets,
    player_non_pass_coords,
    random_hidden_center,
    set_points_to_color,
    shape_center,
    spawn_bonus_points,
    spawn_random_owned_stones,
)
from app.gameplay.turn_modifiers import get_player_bonus_forbidden_points

ShufflePointsFn = Callable[[list[tuple[int, int]]], None]
CoordFormatter = Callable[[int, int, int], str | None]
ChooseCornerFn = Callable[[], int]
RngFactory = Callable[[], random.Random]
PointListFn = Callable[[int], list[tuple[int, int]]]
GoldenCornerFn = Callable[[int, int, int], list[tuple[int, int]]]
JosekiTargetsFn = Callable[[int, int], list[tuple[int, int]]]
HiddenCenterFn = Callable[[int, int, random.Random], tuple[int, int]]
DiamondPointsFn = Callable[[int, int, int, int], list[tuple[int, int]]]
RefreshAiRogueTurnFn = Callable[[Any], None]
CardIdsFn = Callable[[list[str]], list[str]]
GetCardFn = Callable[[str], dict[str, Any]]
ActiveUseBonusFn = Callable[[Any, str], int]
ZonePointsFn = Callable[[Any, list[tuple[int, int]]], list[tuple[int, int]]]


@dataclass
class RogueBoardEffectResult:
    modified: bool
    messages: list[str]
    trap_bonus_sources: list[str]
    pending_rec_spawns: list[dict[str, Any]] = field(default_factory=list)
    triggered_cards: list[str] = field(default_factory=list)


def _card_level(game: Any, card_id: str) -> int:
    levels = getattr(game, "rogue_card_levels", None) or {}
    return max(1, int(levels.get(card_id, 1) or 1))


@dataclass
class RogueCardActivationResult:
    messages: list[str]
    sync_komi: bool = False


@dataclass
class ChallengeRogueLoadoutResult:
    cards: list[str]


def reset_rogue_effect_state(
    game: Any,
    *,
    reset_uses: bool = False,
    reset_handicap: bool = False,
) -> None:
    if reset_uses:
        game.rogue_uses = {}
    game.rogue_waiting_seal = False
    game.rogue_waiting_trap = False
    game.rogue_trap_point = None
    game.rogue_trap_sprung = False
    game.rogue_skip_ai = False
    game.rogue_joseki_targets = []
    game.rogue_joseki_hits = 0
    game.rogue_joseki_done = False
    game.rogue_godhand_center = None
    game.rogue_godhand_trigger = []
    game.rogue_godhand_done = False
    game.rogue_sansan_trap_done = False
    game.rogue_corner_helper_done = set()
    game.rogue_sanrensei_done = False
    game.rogue_puppet_target = None
    game.rogue_five_in_row_seen = set()
    game.rogue_five_in_row_triggers = {"B": 0, "W": 0}
    game.rogue_erosion_triggers = {"B": 0, "W": 0}
    game.rogue_foolish_triggers = {"B": 0, "W": 0}
    game.rogue_opening_balance_checked = False
    game.rogue_opening_vanguard_done = False
    game.rogue_opening_vanguard_mid_done = False
    game.rogue_grand_opening_done = False
    game.rogue_grand_opening_mid_done = False
    game.rogue_sanrensei_delayed_done = False
    game.rogue_master_resonance_hits = {"B": 0, "W": 0}
    game.rogue_master_resonance_triggers = {"B": 0, "W": 0}
    game.rogue_sprout_triggers = {"B": 0, "W": 0}
    game.rogue_sansan_trap_triggers = 0
    game.rogue_fog_xp_granted = 0
    game.rogue_zone_xp_granted = False
    game.rogue_pre_move_top_moves = []
    game.rogue_komoku_opening = {"B": None, "W": None}
    game.rogue_komoku_openings = {"B": [], "W": []}
    game.rogue_komoku_done = {"B": False, "W": False}
    game.rogue_last_stand_done = {"B": False, "W": False}
    game.rogue_capture_foul_progress = {"B": 0, "W": 0}
    game.rogue_defense_first_triggers = {"B": 0, "W": 0}
    game.rogue_attack_first_triggers = {"B": 0, "W": 0}
    game.rogue_defense_first_last_index = {"B": 0, "W": 0}
    game.rogue_attack_first_last_index = {"B": 0, "W": 0}
    game.rogue_methodical_turns = {"B": 0, "W": 0}
    game.rogue_methodical_remaining = 0
    game.rogue_coach_moves_left = 0
    game.rogue_coach_bonus_checked = False
    game.rogue_quickthink_stage = 0
    game.rogue_quickthink_windows = 0
    game.rogue_quickthink_wait = 0
    game.rogue_fool_shapes = set()
    game.rogue_constellations = set()
    game.rogue_constellation_triggers = 0
    game.rogue_constellation_last_move = None
    game.rogue_streaks = {}
    game.rogue_streak_triggers = {}
    game.rogue_evolution_charge = 0
    game.rogue_evolution_level = 1
    game.rogue_seal_points = []
    game.rogue_seal_required = gameplay_config.ROGUE_SEAL_POINT_COUNT
    if reset_handicap:
        game.rogue_handicap_passes = 0
        game.rogue_handicap_active = False
        game.rogue_handicap_bonuses = 0


def apply_rogue_card_uses(game: Any, card_id: str, card_def: dict[str, Any], *, bonus: int = 0) -> None:
    if card_id in {"twin", "puppet", "exchange"}:
        stats = card_level_stats(card_id, _card_level(game, card_id))
        game.rogue_uses[card_id] = int(stats["uses"]) + bonus
    elif "uses" in card_def:
        game.rogue_uses[card_id] = card_def["uses"] + bonus


def apply_rogue_card_activation(
    game: Any,
    card_id: str,
    card_def: dict[str, Any],
    *,
    coord_to_gtp: CoordFormatter,
    choose_corner: ChooseCornerFn = lambda: random.randint(0, 3),
    make_rng: RngFactory = random.Random,
    get_blackhole_points_fn: PointListFn = get_blackhole_points,
    get_golden_corner_points_fn: GoldenCornerFn = get_golden_corner_points,
    pick_joseki_targets_fn: JosekiTargetsFn = pick_joseki_targets,
    random_hidden_center_fn: HiddenCenterFn = random_hidden_center,
    diamond_points_fn: DiamondPointsFn = diamond_points,
) -> RogueCardActivationResult:
    game.rogue_card = card_id
    reset_rogue_effect_state(game)
    apply_rogue_card_uses(game, card_id, card_def)

    messages: list[str] = []
    sync_komi = False
    stats = card_level_stats(card_id, _card_level(game, card_id))
    if card_id == "seal":
        game.rogue_waiting_seal = True
        game.rogue_seal_required = int(stats["point_count"])
    elif card_id == "lethal_trap":
        game.rogue_waiting_trap = True
        game.rogue_trap_point = None
        game.rogue_trap_sprung = False
    elif card_id == "blackhole":
        pt_count = int(stats["point_count"])
        if get_blackhole_points_fn is get_blackhole_points:
            game.rogue_seal_points = get_blackhole_points(game.size, count=pt_count)
        else:
            game.rogue_seal_points = get_blackhole_points_fn(game.size)
        messages.append(event_text("card.blackhole.sealed", "黑洞已锁定中央区域，整局都会限制 AI 进入", card="blackhole", count=len(game.rogue_seal_points)))
    elif card_id == "golden_corner":
        corner = choose_corner()
        pt_count = int(stats["point_count"])
        if get_golden_corner_points_fn is get_golden_corner_points:
            game.rogue_seal_points = get_golden_corner_points(
                game.size,
                corner,
                gameplay_config.ROGUE_GOLDEN_CORNER_SPAN,
                count=pt_count,
            )
        else:
            game.rogue_seal_points = get_golden_corner_points_fn(
                game.size,
                corner,
                gameplay_config.ROGUE_GOLDEN_CORNER_SPAN,
            )
        corner_names = ["左上角", "右上角", "左下角", "右下角"]
        span = gameplay_config.ROGUE_GOLDEN_CORNER_SPAN
        messages.append(event_text(
            "card.golden_corner.sealed",
            f"黄金角已封锁 {corner_names[corner]} 的 {len(game.rogue_seal_points)} 个点位，整局都会限制 AI 进入",
            card="golden_corner",
            corner=CORNER_IDS[corner],
            size=span,
            count=len(game.rogue_seal_points),
        ))
    elif card_id == "joseki_ocd":
        count = int(stats["target_count"])
        hits = int(stats["required_hits"])
        game.rogue_joseki_targets = pick_joseki_targets_fn(
            game.size,
            count,
        )
        points = [coord_to_gtp(px, py, game.size) for px, py in game.rogue_joseki_targets]
        messages.append(event_text(
            "card.joseki_ocd.targets",
            f"定式强迫症已点亮 {count} 个目标点：{', '.join(points)}。命中其中 {hits} 个后会自动补上剩余 {count - hits} 个点位",
            card="joseki_ocd",
            count=count,
            points=points,
            hits=hits,
            rest=count - hits,
        ))
    elif card_id == "handicap_quest":
        passes = gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES
        interval = gameplay_config.ROGUE_HANDICAP_BONUS_INTERVAL
        messages.append(event_text(
            "card.handicap_quest.started",
            f"让子任务开始：你需要先虚手 {passes} 次，之后每下满 {interval} 手可再让 AI 虚手一次",
            card="handicap_quest",
            passes=passes,
            interval=interval,
        ))
    elif card_id == "god_hand":
        rng = make_rng()
        game.rogue_godhand_center = random_hidden_center_fn(game.size, 2, rng)
        game.rogue_godhand_trigger = diamond_points_fn(
            game.rogue_godhand_center[0],
            game.rogue_godhand_center[1],
            int(stats["radius"]),
            game.size,
        )
    elif card_id == "coach_mode":
        game.rogue_uses.setdefault("coach_mode", 1)

    return RogueCardActivationResult(messages=messages, sync_komi=sync_komi)


def apply_ai_rogue_card_activation(
    game: Any,
    card_id: str,
    *,
    choose_corner: ChooseCornerFn = lambda: random.randint(0, 3),
    get_blackhole_points_fn: PointListFn = get_blackhole_points,
    get_golden_corner_points_fn: GoldenCornerFn = get_golden_corner_points,
    refresh_ai_rogue_player_turn_fn: RefreshAiRogueTurnFn,
    golden_corner_span: int | None = None,
) -> None:
    span = gameplay_config.ROGUE_GOLDEN_CORNER_SPAN if golden_corner_span is None else golden_corner_span
    game.ai_rogue_enabled = True
    game.ai_rogue_card = card_id
    game.ai_rogue_seal_points = []
    game.ai_rogue_sansan_trap_done = False

    if card_id == "blackhole":
        game.ai_rogue_seal_points = get_blackhole_points_fn(game.size)
    elif card_id == "golden_corner":
        corner = choose_corner()
        game.ai_rogue_seal_points = get_golden_corner_points_fn(
            game.size,
            corner,
            span,
        )
    elif card_id == "fog":
        refresh_ai_rogue_player_turn_fn(game)


def apply_challenge_rogue_loadout(
    game: Any,
    *,
    card_ids_fn: CardIdsFn,
    get_rogue_card_fn: GetCardFn,
    active_use_bonus_fn: ActiveUseBonusFn | None = None,
    challenge_zone_points_fn: ZonePointsFn | None = None,
    choose_corner: ChooseCornerFn = lambda: random.randint(0, 3),
    make_rng: RngFactory = random.Random,
    get_blackhole_points_fn: PointListFn = get_blackhole_points,
    get_golden_corner_points_fn: GoldenCornerFn = get_golden_corner_points,
    pick_joseki_targets_fn: JosekiTargetsFn = pick_joseki_targets,
    random_hidden_center_fn: HiddenCenterFn = random_hidden_center,
    diamond_points_fn: DiamondPointsFn = diamond_points,
    golden_corner_span: int | None = None,
    joseki_target_count: int | None = None,
    godhand_radius: int | None = None,
) -> ChallengeRogueLoadoutResult:
    span = gameplay_config.ROGUE_GOLDEN_CORNER_SPAN if golden_corner_span is None else golden_corner_span
    target_count = gameplay_config.ROGUE_JOSEKI_TARGET_COUNT if joseki_target_count is None else joseki_target_count
    gh_radius = gameplay_config.ROGUE_GODHAND_RADIUS if godhand_radius is None else godhand_radius
    if active_use_bonus_fn is None:
        active_use_bonus_fn = challenge_active_use_bonus
    if challenge_zone_points_fn is None:
        challenge_zone_points_fn = challenge_zone_points

    cards = [
        card_id
        for card_id in card_ids_fn(game.challenge_cards)
        if card_id != "methodical"
    ]
    game.challenge_cards = cards
    game.rogue_card = cards[-1] if cards else None
    reset_rogue_effect_state(game, reset_uses=True, reset_handicap=True)
    game.rogue_enabled = bool(cards)

    for card_id in cards:
        card_def = get_rogue_card_fn(card_id)
        use_bonus = active_use_bonus_fn(game, card_id)
        apply_rogue_card_uses(game, card_id, card_def, bonus=use_bonus)

        if card_id == "seal":
            game.rogue_waiting_seal = True
        elif card_id == "lethal_trap":
            game.rogue_waiting_trap = True
            game.rogue_trap_point = None
            game.rogue_trap_sprung = False
        elif card_id == "blackhole":
            game.rogue_seal_points.extend(
                challenge_zone_points_fn(game, get_blackhole_points_fn(game.size))
            )
        elif card_id == "golden_corner":
            corner = choose_corner()
            game.rogue_seal_points.extend(
                challenge_zone_points_fn(
                    game,
                    get_golden_corner_points_fn(game.size, corner, span),
                )
            )
        elif card_id == "joseki_ocd" and not game.rogue_joseki_targets:
            game.rogue_joseki_targets = pick_joseki_targets_fn(game.size, target_count)
        elif card_id == "god_hand" and not game.rogue_godhand_trigger:
            rng = make_rng()
            game.rogue_godhand_center = random_hidden_center_fn(game.size, 2, rng)
            game.rogue_godhand_trigger = diamond_points_fn(
                game.rogue_godhand_center[0],
                game.rogue_godhand_center[1],
                gh_radius,
                game.size,
            )
        elif card_id == "coach_mode":
            game.rogue_uses.setdefault("coach_mode", 1 + use_bonus)

    return ChallengeRogueLoadoutResult(cards=cards)


def rogue_card_ids(game: Any) -> list[str]:
    cards: list[str] = []
    for card_id in list(getattr(game, "challenge_cards", [])) + [game.rogue_card]:
        if card_id and card_id not in cards:
            cards.append(card_id)
    return cards


def rogue_has(game: Any, card_id: str) -> bool:
    return card_id in rogue_card_ids(game)


def _color_value(color: str) -> int:
    return 1 if color == "B" else 2


def _enemy_value(color: str) -> int:
    return 2 if color == "B" else 1


def _recent_non_pass_move_entries(
    game: Any,
    color: str,
    gtp_to_coord: CoordFormatter,
    count: int,
) -> list[tuple[int, tuple[int, int]]]:
    entries: list[tuple[int, tuple[int, int]]] = []
    color_move_index = sum(
        1
        for move_color, gtp in game.moves
        if move_color == color and gtp.upper() != "PASS"
    )
    for move_color, gtp in reversed(game.moves):
        if move_color != color or gtp.upper() == "PASS":
            continue
        coord = gtp_to_coord(gtp, game.size)
        if coord:
            entries.append((color_move_index, coord))
        color_move_index -= 1
        if len(entries) >= count:
            break
    return list(reversed(entries))


def _has_stone_in_square(
    game: Any,
    center: tuple[int, int],
    color_value: int,
    radius: int,
) -> bool:
    return any(
        game.board[py][px] == color_value
        for px, py in get_square_points(center[0], center[1], radius, game.size)
    )


def _empty_points_around_stones(
    game: Any,
    anchor_value: int,
    radius: int,
) -> list[tuple[int, int]]:
    candidates: list[tuple[int, int]] = []
    seen: set[tuple[int, int]] = set()
    for sy in range(game.size):
        for sx in range(game.size):
            if game.board[sy][sx] != anchor_value:
                continue
            for point in get_square_points(sx, sy, radius, game.size):
                if point in seen:
                    continue
                seen.add(point)
                px, py = point
                if game.board[py][px] == 0:
                    candidates.append(point)
    random.shuffle(candidates)
    return candidates


def _supremacy_window_reuses_trigger_moves(
    window_entries: list[tuple[int, tuple[int, int]]],
    last_trigger_index: int,
) -> bool:
    return any(index <= last_trigger_index for index, _coord in window_entries)


def _apply_supremacy_card(
    game: Any,
    color: str,
    *,
    card_id: str,
    recent_entries: list[tuple[int, tuple[int, int]]],
    spawn_anchor_value: int,
    spawn_radius: int,
    trigger_counts: dict[str, int],
    last_trigger_indices: dict[str, int],
    message_name: str,
    coord_to_gtp: CoordFormatter,
    preferred: list[tuple[int, int]] | None = None,
) -> RogueBoardEffectResult:
    if trigger_counts.get(color, 0) >= gameplay_config.ROGUE_SUPREMACY_MAX_TRIGGERS:
        return RogueBoardEffectResult(False, [], [])
    if len(recent_entries) < gameplay_config.ROGUE_SUPREMACY_TRIGGER_WINDOW:
        return RogueBoardEffectResult(False, [], [])

    window_entries = recent_entries[-gameplay_config.ROGUE_SUPREMACY_TRIGGER_WINDOW:]
    last_trigger_index = last_trigger_indices.get(color, 0)
    if _supremacy_window_reuses_trigger_moves(window_entries, last_trigger_index):
        return RogueBoardEffectResult(False, [], [])

    candidates = list(preferred or []) + _empty_points_around_stones(game, spawn_anchor_value, spawn_radius)
    changed = spawn_bonus_points(game, candidates[:1], color)
    if not changed:
        return RogueBoardEffectResult(False, [], [])

    trigger_counts[color] = trigger_counts.get(color, 0) + 1
    last_trigger_indices[color] = window_entries[-1][0]
    bx, by = changed[0]
    point = coord_to_gtp(bx, by, game.size)
    remaining = gameplay_config.ROGUE_SUPREMACY_MAX_TRIGGERS - trigger_counts[color]
    return RogueBoardEffectResult(
        True,
        [event_text(
            f"card.{card_id}.gift",
            f"{message_name}触发：在 {point} 赠送 1 颗己棋，本局剩余 {remaining} 次",
            card=card_id,
            point=point,
            remaining=remaining,
        )],
        [],
    )


def _apply_defense_first(
    game: Any,
    color: str,
    *,
    gtp_to_coord: CoordFormatter,
    coord_to_gtp: CoordFormatter,
) -> RogueBoardEffectResult:
    recent = _recent_non_pass_move_entries(
        game,
        color,
        gtp_to_coord,
        gameplay_config.ROGUE_SUPREMACY_TRIGGER_WINDOW,
    )
    recent_coords = [coord for _index, coord in recent]
    enemy = _enemy_value(color)
    if any(
        _has_stone_in_square(game, coord, enemy, gameplay_config.ROGUE_DEFENSE_SAFE_RADIUS)
        for coord in recent_coords
    ):
        return RogueBoardEffectResult(False, [], [])
    return _apply_supremacy_card(
        game,
        color,
        card_id="defense_first",
        recent_entries=recent,
        spawn_anchor_value=_color_value(color),
        spawn_radius=gameplay_config.ROGUE_DEFENSE_SPAWN_RADIUS,
        trigger_counts=game.rogue_defense_first_triggers,
        last_trigger_indices=game.rogue_defense_first_last_index,
        message_name="🛡 防御至上",
        coord_to_gtp=coord_to_gtp,
    )


def _apply_attack_first(
    game: Any,
    color: str,
    *,
    gtp_to_coord: CoordFormatter,
    coord_to_gtp: CoordFormatter,
) -> RogueBoardEffectResult:
    recent = _recent_non_pass_move_entries(
        game,
        color,
        gtp_to_coord,
        gameplay_config.ROGUE_SUPREMACY_TRIGGER_WINDOW,
    )
    recent_coords = [coord for _index, coord in recent]
    enemy = _enemy_value(color)
    if not all(
        _has_stone_in_square(game, coord, enemy, gameplay_config.ROGUE_ATTACK_NEAR_RADIUS)
        for coord in recent_coords
    ):
        return RogueBoardEffectResult(False, [], [])
    # Gift the stone beside the enemy stones just attacked, where the player is looking.
    near_fight = []
    if recent_coords:
        mx, my = recent_coords[-1]
        near_fight = _safe_points(game, [
            (px, py)
            for px, py in get_square_points(mx, my, gameplay_config.ROGUE_ATTACK_SPAWN_RADIUS + 1, game.size)
            if game.board[py][px] == 0
            and _has_stone_in_square(game, (px, py), enemy, gameplay_config.ROGUE_ATTACK_SPAWN_RADIUS)
        ], color)
    return _apply_supremacy_card(
        game,
        color,
        card_id="attack_first",
        recent_entries=recent,
        spawn_anchor_value=enemy,
        spawn_radius=gameplay_config.ROGUE_ATTACK_SPAWN_RADIUS,
        trigger_counts=game.rogue_attack_first_triggers,
        last_trigger_indices=game.rogue_attack_first_last_index,
        message_name="⚔ 进攻至上",
        coord_to_gtp=coord_to_gtp,
        preferred=near_fight,
    )


def _constellations_through(game: Any, x: int, y: int, own: int) -> list[tuple[tuple[int, int], ...]]:
    """Evenly spaced lines of three own stones through (x, y) with empty gaps."""
    found: list[tuple[tuple[int, int], ...]] = []
    for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
        for spacing in range(gameplay_config.ROGUE_CONSTELLATION_MIN_SPACING, gameplay_config.ROGUE_CONSTELLATION_MAX_SPACING + 1):
            for offset in (0, 1, 2):
                stars = tuple(
                    (x + (k - offset) * spacing * dx, y + (k - offset) * spacing * dy)
                    for k in range(3)
                )
                if not all(0 <= sx < game.size and 0 <= sy < game.size and game.board[sy][sx] == own for sx, sy in stars):
                    continue
                gaps = [
                    (stars[0][0] + step * dx, stars[0][1] + step * dy)
                    for step in range(1, 2 * spacing)
                    if step % spacing
                ]
                if all(game.board[gy][gx] == 0 for gx, gy in gaps):
                    found.append(tuple(sorted(stars)))
    return found


def _apply_constellation(
    game: Any,
    *,
    x: int,
    y: int,
    color: str,
    gtp_to_coord: CoordFormatter,
    coord_to_gtp: CoordFormatter,
) -> RogueBoardEffectResult:
    """Three Stars beyond the opening: light up evenly spaced lines all game."""
    triggers = getattr(game, "rogue_constellation_triggers", 0)
    if triggers >= gameplay_config.ROGUE_CONSTELLATION_MAX_TRIGGERS:
        return RogueBoardEffectResult(False, [], [])
    move_index = len(player_non_pass_coords(game, color, gtp_to_coord))
    last = getattr(game, "rogue_constellation_last_move", None)
    if last is not None and move_index - last < gameplay_config.ROGUE_CONSTELLATION_COOLDOWN_MOVES:
        return RogueBoardEffectResult(False, [], [])
    seen = game.rogue_constellations
    forbidden = get_player_bonus_forbidden_points(game, color)
    for stars in _constellations_through(game, x, y, _color_value(color)):
        if stars in seen:
            continue
        (ax, ay), _mid, (bx, by) = stars
        steps = max(abs(bx - ax), abs(by - ay))
        sx, sy = (bx - ax) // steps, (by - ay) // steps
        line = [(ax + i * sx, ay + i * sy) for i in range(1, steps)]
        # Prefer the centre of each gap, then the rest of the line.
        centre = sorted(line, key=lambda p: min(abs(p[0] - s[0]) + abs(p[1] - s[1]) for s in stars), reverse=True)
        targets = [p for p in centre if is_safe_bonus_point(game, p[0], p[1], color, forbidden)]
        changed = spawn_bonus_points(game, targets[:1], color)
        seen.add(stars)
        if not changed:
            continue
        game.rogue_constellation_triggers = triggers + 1
        game.rogue_constellation_last_move = move_index
        star_points = [coord_to_gtp(px, py, game.size) for px, py in stars]
        where = coord_to_gtp(changed[0][0], changed[0][1], game.size)
        remaining = gameplay_config.ROGUE_CONSTELLATION_MAX_TRIGGERS - game.rogue_constellation_triggers
        return RogueBoardEffectResult(
            True,
            [event_text(
                "card.sanrensei.constellation",
                f"✦ 星座连线 {'-'.join(star_points)} 点亮：在 {where} 补出 1 颗己棋，本局剩余 {remaining} 次",
                card="sanrensei",
                stars=star_points,
                point=where,
                remaining=remaining,
            )],
            [],
        )
    return RogueBoardEffectResult(False, [], [])


STREAK_CARDS = ("momentum", "iron_wall", "capture_chain")


def _touches(game: Any, x: int, y: int, value: int) -> bool:
    return any(game.board[ny][nx] == value for nx, ny in game.neighbors(x, y))


def _streak_key(card_id: str, color: str) -> str:
    return f"{card_id}:{color}"


def player_streaks(game: Any, color: str) -> dict[str, int]:
    streaks = getattr(game, "rogue_streaks", {})
    return {card_id: streaks.get(_streak_key(card_id, color), 0) for card_id in STREAK_CARDS if rogue_has(game, card_id)}


def _safe_points(game: Any, points: list[tuple[int, int]], color: str) -> list[tuple[int, int]]:
    forbidden = get_player_bonus_forbidden_points(game, color)
    seen: set[tuple[int, int]] = set()
    safe: list[tuple[int, int]] = []
    for point in points:
        if point not in seen and is_safe_bonus_point(game, point[0], point[1], color, forbidden):
            safe.append(point)
        seen.add(point)
    random.shuffle(safe)
    return safe


def _momentum_points(game: Any, x: int, y: int, color: str) -> list[tuple[int, int]]:
    """Empty points touching enemy stones near the attacking move."""
    enemy = _enemy_value(color)
    return _safe_points(game, [
        (px, py)
        for px, py in get_square_points(x, y, 2, game.size)
        if game.board[py][px] == 0 and _touches(game, px, py, enemy)
    ], color)


def _iron_wall_points(game: Any, x: int, y: int, color: str) -> list[tuple[int, int]]:
    """Liberties of the player's weakest group, falling back to points beside the move."""
    own = _color_value(color)
    seen: set[tuple[int, int]] = set()
    groups: list[tuple[int, list[tuple[int, int]]]] = []
    for gy in range(game.size):
        for gx in range(game.size):
            if game.board[gy][gx] != own or (gx, gy) in seen:
                continue
            group = game.get_group(gx, gy)
            seen |= group
            liberties = sorted({
                (nx, ny)
                for sx, sy in group
                for nx, ny in game.neighbors(sx, sy)
                if game.board[ny][nx] == 0
            })
            groups.append((len(liberties), liberties))
    for _count, liberties in sorted(groups, key=lambda item: item[0]):
        safe = _safe_points(game, liberties, color)
        if safe:
            return safe
    return _safe_points(game, list(game.neighbors(x, y)), color)


def _capture_chain_points(game: Any, x: int, y: int, color: str) -> list[tuple[int, int]]:
    captured = list(getattr(game, "last_captured_points", [])) or [(x, y)]
    return _safe_points(game, [
        point
        for cx, cy in captured
        for point in get_square_points(cx, cy, 1, game.size)
        if game.board[point[1]][point[0]] == 0
    ], color)


def _apply_streak_cards(
    game: Any,
    *,
    x: int,
    y: int,
    color: str,
    captured: int,
    coord_to_gtp: CoordFormatter,
    defer_rec_spawns: bool = False,
) -> RogueBoardEffectResult:
    """Streak combo cards: reward consecutive attacks, defences or captures.

    Evaluated after the move is on the board. A move that does not continue a
    streak resets it; every payout is capped per game.
    """
    enemy = _enemy_value(color)
    own = _color_value(color)
    attacking = captured > 0 or _touches(game, x, y, enemy)
    qualifies = {
        "momentum": attacking,
        "iron_wall": not attacking and _touches(game, x, y, own),
        "capture_chain": captured > 0,
    }
    streaks = game.rogue_streaks
    triggers = game.rogue_streak_triggers
    messages: list[str] = []
    pending_rec_spawns: list[dict[str, Any]] = []
    triggered_cards: list[str] = []
    modified = False
    for card_id in STREAK_CARDS:
        if not rogue_has(game, card_id):
            continue
        key = _streak_key(card_id, color)
        if not qualifies[card_id]:
            streaks[key] = 0
            continue
        streak = streaks.get(key, 0) + 1
        streaks[key] = streak
        stats = card_level_stats(card_id, _card_level(game, card_id))
        max_triggers = int(stats.get("max_triggers", gameplay_config.ROGUE_STREAK_MAX_TRIGGERS))
        if triggers.get(key, 0) >= max_triggers:
            continue
        if card_id == "capture_chain":
            big_single_capture = captured >= 2
            if not big_single_capture and streak < 2:
                continue
            count = int(stats.get("stones_per_trigger", 1))
            points = _capture_chain_points(game, x, y, color)
            if not points:
                continue
        else:
            req_streak = int(stats.get("streak", gameplay_config.ROGUE_STREAK_LENGTH))
            if streak % req_streak != 0:
                continue
            count = 1
            points = (_momentum_points if card_id == "momentum" else _iron_wall_points)(game, x, y, color)
            if not points:
                continue

        if defer_rec_spawns:
            triggers[key] = triggers.get(key, 0) + 1
            remaining = max(0, max_triggers - triggers[key])
            triggered_cards.append(card_id)
            if card_id == "momentum":
                pending_rec_spawns.append({
                    "card_id": "momentum",
                    "color": color,
                    "candidates": points,
                    "count": count,
                    "global_fallback": False,
                    "event_key": "card.momentum.streak",
                    "fallback_msg": f"🔥 乘胜追击 {streak} 连击：在 {{point}} 追加 1 颗己棋，本局剩余 {remaining} 次",
                    "event_params": {"card": "momentum", "streak": streak, "remaining": remaining},
                })
            elif card_id == "iron_wall":
                pending_rec_spawns.append({
                    "card_id": "iron_wall",
                    "color": color,
                    "candidates": points,
                    "count": count,
                    "global_fallback": False,
                    "event_key": "card.iron_wall.streak",
                    "fallback_msg": f"🧱 铁壁 {streak} 连守：在 {{point}} 加固最弱棋块，本局剩余 {remaining} 次",
                    "event_params": {"card": "iron_wall", "streak": streak, "remaining": remaining},
                })
            else:
                pending_rec_spawns.append({
                    "card_id": "capture_chain",
                    "color": color,
                    "candidates": points,
                    "count": count,
                    "global_fallback": False,
                    "event_key": "card.capture_chain.streak",
                    "fallback_msg": f"⛓ 连提 {streak} 连：在 {{point}} 额外落下 {{count}} 颗己棋，本局剩余 {remaining} 次",
                    "event_params": {"card": "capture_chain", "streak": streak, "remaining": remaining},
                })
            continue

        changed = spawn_bonus_points(game, points[:count], color)
        if not changed:
            continue
        triggers[key] = triggers.get(key, 0) + 1
        remaining = max(0, max_triggers - triggers[key])
        modified = True
        triggered_cards.append(card_id)
        where = coord_to_gtp(changed[0][0], changed[0][1], game.size)
        if card_id == "momentum":
            messages.append(event_text(
                "card.momentum.streak",
                f"🔥 乘胜追击 {streak} 连击：在 {where} 追加 1 颗己棋，本局剩余 {remaining} 次",
                card="momentum", streak=streak, point=where, remaining=remaining,
            ))
        elif card_id == "iron_wall":
            messages.append(event_text(
                "card.iron_wall.streak",
                f"🧱 铁壁 {streak} 连守：在 {where} 加固最弱棋块，本局剩余 {remaining} 次",
                card="iron_wall", streak=streak, point=where, remaining=remaining,
            ))
        else:
            messages.append(event_text(
                "card.capture_chain.streak",
                f"⛓ 连提 {streak} 连：额外落下 {len(changed)} 颗己棋，本局剩余 {remaining} 次",
                card="capture_chain", streak=streak, count=len(changed), remaining=remaining,
            ))
    return RogueBoardEffectResult(modified, messages, [], pending_rec_spawns=pending_rec_spawns, triggered_cards=triggered_cards)


def challenge_remaining(game: Any, key: str) -> int:
    return max(0, game.challenge_limits.get(key, 0) - game.challenge_usage.get(key, 0))


def challenge_category_counts_for_game(game: Any) -> dict[str, int]:
    return challenge_category_counts(list(getattr(game, "challenge_cards", [])))


def challenge_has_set(
    game: Any,
    category: str,
    need: int | None = None,
) -> bool:
    if not getattr(game, "challenge_beta", False):
        return False
    if need is None:
        need = gameplay_config.CHALLENGE_SET_MIN_COUNT
    return challenge_category_counts_for_game(game).get(category, 0) >= need


def challenge_zone_points(game: Any, points: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not challenge_has_set(game, "zone"):
        return list(points)
    expanded: set[tuple[int, int]] = set()
    for px, py in points:
        radius = gameplay_config.CHALLENGE_ZONE_EXPAND_RADIUS
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                nx, ny = px + dx, py + dy
                if 0 <= nx < game.size and 0 <= ny < game.size:
                    expanded.add((nx, ny))
    return sorted(expanded)


def challenge_active_use_bonus(game: Any, card_id: str) -> int:
    if not challenge_has_set(game, "active"):
        return 0
    if challenge_card_category(card_id) != "active":
        return 0
    return gameplay_config.CHALLENGE_ACTIVE_USE_BONUS


def challenge_should_bonus_derivative(game: Any) -> bool:
    return (
        challenge_has_set(game, "derivative")
        and random.random() < gameplay_config.CHALLENGE_DERIVATIVE_BONUS_CHANCE
    )


def apply_player_rogue_board_effects(
    game: Any,
    *,
    x: int,
    y: int,
    color: str,
    captured: int,
    coord_to_gtp: Any,
    gtp_to_coord: Any,
    defer_rec_spawns: bool = False,
) -> RogueBoardEffectResult:
    messages: list[str] = []
    trap_bonus_sources: list[str] = []
    pending_rec_spawns: list[dict[str, Any]] = []
    triggered_cards: list[str] = []
    modified = False
    forbidden = get_player_bonus_forbidden_points(game, color)

    if rogue_has(game, "sprout") and captured > 0:
        sp_stats = card_level_stats("sprout", _card_level(game, "sprout"))
        max_sp = int(sp_stats["max_triggers"])
        done_sp = int(game.rogue_sprout_triggers.get(color, 0) or 0)
        if done_sp < max_sp:
            sprout_area: list[tuple[int, int]] = []
            seen_sprout_points: set[tuple[int, int]] = set()
            captured_points = list(getattr(game, "last_captured_points", [])) or [(x, y)]
            sp_radius = int(sp_stats["radius"])
            for cx, cy in captured_points:
                for point in get_square_points(cx, cy, sp_radius, game.size):
                    if point in seen_sprout_points:
                        continue
                    seen_sprout_points.add(point)
                    if is_safe_bonus_point(game, point[0], point[1], color, forbidden):
                        sprout_area.append(point)
            if sprout_area:
                if defer_rec_spawns:
                    game.rogue_sprout_triggers[color] = done_sp + 1
                    remaining = max(0, max_sp - game.rogue_sprout_triggers[color])
                    triggered_cards.append("sprout")
                    pending_rec_spawns.append({
                        "card_id": "sprout",
                        "color": color,
                        "candidates": sprout_area,
                        "count": 1,
                        "global_fallback": False,
                        "event_key": "card.sprout.gift",
                        "fallback_msg": f"萌芽触发：在推荐点 {{point}} 额外长出一颗己方棋子（剩余 {remaining} 次）",
                        "event_params": {"card": "sprout", "remaining": remaining},
                    })
                else:
                    random.shuffle(sprout_area)
                    changed = spawn_bonus_points(game, sprout_area[:1], color)
                    if changed:
                        game.rogue_sprout_triggers[color] = done_sp + 1
                        bx, by = changed[0]
                        modified = True
                        triggered_cards.append("sprout")
                        point = coord_to_gtp(bx, by, game.size)
                        messages.append(event_text(
                            "card.sprout.gift",
                            f"萌芽触发：在提子处 {point} 额外长出一颗己方棋子",
                            card="sprout",
                            point=point,
                        ))

    if rogue_has(game, "joseki_ocd") and not game.rogue_joseki_done:
        j_stats = card_level_stats("joseki_ocd", _card_level(game, "joseki_ocd"))
        req_hits = int(j_stats["required_hits"])
        if (x, y) in game.rogue_joseki_targets:
            game.rogue_joseki_hits += 1
            messages.append(event_text(
                "card.joseki_ocd.hit",
                f"定式命中 ({game.rogue_joseki_hits}/{req_hits})",
                card="joseki_ocd",
                hits=game.rogue_joseki_hits,
                required=req_hits,
            ))
        if game.rogue_joseki_hits >= req_hits:
            game.rogue_joseki_done = True
            color_val = 1 if color == "B" else 2
            remaining_targets = [
                (tx, ty)
                for tx, ty in game.rogue_joseki_targets
                if game.board[ty][tx] != color_val
            ]
            changed = set_points_to_color(game, remaining_targets, color)
            if changed:
                modified = True
                triggered_cards.append("joseki_ocd")
            messages.append(event_text(
                "card.joseki_ocd.complete",
                f"定式强迫症完成，自动补上 {len(changed)} 颗同色棋",
                card="joseki_ocd",
                count=len(changed),
            ))

    if (
        rogue_has(game, "god_hand")
        and not game.rogue_godhand_done
        and (x, y) in game.rogue_godhand_trigger
    ):
        game.rogue_godhand_done = True
        gh_stats = card_level_stats("god_hand", _card_level(game, "god_hand"))
        center = game.rogue_godhand_center or (x, y)
        area = [
            (px, py)
            for px, py in get_square_points(center[0], center[1], int(gh_stats["radius"]), game.size)
            if is_safe_bonus_point(game, px, py, color, forbidden)
        ]
        gh_count = int(gh_stats["stones"])
        if area:
            triggered_cards.append("god_hand")
            trap_bonus_sources.append("神之一手")
            if defer_rec_spawns:
                pending_rec_spawns.append({
                    "card_id": "god_hand",
                    "color": color,
                    "candidates": area,
                    "count": gh_count,
                    "global_fallback": False,
                    "event_key": "card.god_hand.burst",
                    "fallback_msg": "✨ 神之一手发动，在暗点周围推荐点爆发 {count} 颗同色棋",
                    "event_params": {"card": "god_hand"},
                })
            else:
                random.shuffle(area)
                changed = set_points_to_color(game, area[:gh_count], color)
                if changed:
                    modified = True
                messages.append(event_text(
                    "card.god_hand.burst",
                    f"✨ 神之一手发动，在暗点周围爆发 {len(changed)} 颗同色棋",
                    card="god_hand",
                    count=len(changed),
                ))

    if (
        game.two_player
        and rogue_has(game, "sansan_trap")
        and (x, y) in get_sansan_points(game.size)
    ):
        ss_stats = card_level_stats("sansan_trap", _card_level(game, "sansan_trap"))
        trigger_color = "W" if color == "B" else "B"
        nearby = [
            (nx, ny)
            for nx, ny in adjacent_points(x, y, game.size)
            if game.board[ny][nx] == 0
        ]
        if not nearby:
            nearby = [
                (nx, ny)
                for nx, ny in adjacent8_points(x, y, game.size)
                if game.board[ny][nx] == 0
            ]
        random.shuffle(nearby)
        changed = spawn_bonus_points(
            game,
            nearby[:int(ss_stats["stones"])],
            trigger_color,
        ) if nearby else []
        if changed:
            modified = True
            point = coord_to_gtp(x, y, game.size)
            messages.append(event_text(
                "card.sansan_trap.sprung",
                f"△ 三三陷阱发动，在 {point} 相邻点反打 {len(changed)} 子",
                card="sansan_trap",
                point=point,
                count=len(changed),
            ))

    if rogue_has(game, "erosion") and captured > 0:
        erosion_res = apply_rogue_erosion_capture(
            game,
            x=x,
            y=y,
            color=color,
            coord_to_gtp=coord_to_gtp,
        )
        if erosion_res.modified:
            modified = True
            triggered_cards.append("erosion")
        messages.extend(erosion_res.messages)

    if rogue_has(game, "corner_enclosure"):
        messages.extend(
            record_komoku_opening_if_needed(
                game,
                x=x,
                y=y,
                color=color,
                gtp_to_coord=gtp_to_coord,
                coord_to_gtp=coord_to_gtp,
            )
        )

    if rogue_has(game, "sanrensei") and not game.rogue_sanrensei_done:
        sr_stats = card_level_stats("sanrensei", _card_level(game, "sanrensei"))
        player_moves = player_non_pass_coords(
            game,
            color,
            gtp_to_coord,
            limit=gameplay_config.ROGUE_SANRENSEI_OPENING_MOVES,
        )
        star_set = set(get_star_points(game.size))
        first_moves = player_moves[:gameplay_config.ROGUE_SANRENSEI_REQUIRED_STARS]
        if (
            len(first_moves) >= gameplay_config.ROGUE_SANRENSEI_REQUIRED_STARS
            and all(pt in star_set for pt in first_moves)
        ):
            choices = [
                pt
                for pt in star_set
                if is_safe_bonus_point(game, pt[0], pt[1], color, forbidden)
            ]
            bonus_count = int(sr_stats["bonus_stones"])
            game.rogue_sanrensei_done = True
            if choices:
                triggered_cards.append("sanrensei")
                if defer_rec_spawns:
                    pending_rec_spawns.append({
                        "card_id": "sanrensei",
                        "color": color,
                        "candidates": choices,
                        "count": bonus_count,
                        "global_fallback": False,
                        "event_key": "card.sanrensei.opening",
                        "fallback_msg": "✦ 三连星发动，在推荐星位补出 {count} 颗棋（{points}）",
                        "event_params": {"card": "sanrensei"},
                    })
                else:
                    random.shuffle(choices)
                    changed = spawn_bonus_points(game, choices[:bonus_count], color)
                    if changed:
                        modified = True
                    messages.append(event_text(
                        "card.sanrensei.opening",
                        f"✦ 三连星发动，自动补出 {len(changed)} 颗星位棋",
                        card="sanrensei",
                        count=len(changed),
                    ))

    if rogue_has(game, "foolish_wisdom"):
        fw_stats = card_level_stats("foolish_wisdom", _card_level(game, "foolish_wisdom"))
        max_triggers = int(fw_stats["max_triggers"])
        fw_radius = int(fw_stats["radius"])
        triggers_done = game.rogue_foolish_triggers.get(color, 0)
        new_shapes = find_new_fool_shapes(game, color, game.rogue_fool_shapes)
        changed = []
        shapes_triggered = 0
        for shape in new_shapes:
            game.rogue_fool_shapes.add(shape)
            if triggers_done >= max_triggers:
                continue
            cx, cy = shape_center(shape)
            area = [
                (px, py)
                for px, py in get_square_points(cx, cy, fw_radius, game.size)
                if is_safe_bonus_point(game, px, py, color, forbidden)
            ]
            if not area:
                continue
            if defer_rec_spawns:
                triggers_done += 1
                game.rogue_foolish_triggers[color] = triggers_done
                remaining = max(0, max_triggers - triggers_done)
                triggered_cards.append("foolish_wisdom")
                pending_rec_spawns.append({
                    "card_id": "foolish_wisdom",
                    "color": color,
                    "candidates": area,
                    "count": 1,
                    "global_fallback": False,
                    "event_key": "card.foolish_wisdom.bloom",
                    "fallback_msg": f"🪤 大智若愚发动，在愚形周边推荐点 {{point}} 补出 1 子（本局剩余 {remaining} 次）",
                    "event_params": {"card": "foolish_wisdom", "shapes": 1, "remaining": remaining},
                })
                continue
            random.shuffle(area)
            spawned = spawn_bonus_points(game, area[:1], color)
            if spawned:
                changed.extend(spawned)
                shapes_triggered += 1
                triggers_done += 1
                game.rogue_foolish_triggers[color] = triggers_done
        if changed:
            modified = True
            triggered_cards.append("foolish_wisdom")
        if shapes_triggered:
            remaining = max(0, max_triggers - game.rogue_foolish_triggers.get(color, 0))
            messages.append(event_text(
                "card.foolish_wisdom.bloom",
                f"🪤 大智若愚发动，识别到 {shapes_triggered} 个愚形，额外长出 {len(changed)} 颗己方棋子（本局剩余 {remaining} 次）",
                card="foolish_wisdom",
                shapes=shapes_triggered,
                count=len(changed),
                remaining=remaining,
            ))

    if rogue_has(game, "defense_first"):
        result = _apply_defense_first(
            game,
            color,
            gtp_to_coord=gtp_to_coord,
            coord_to_gtp=coord_to_gtp,
        )
        if result.modified:
            modified = True
            triggered_cards.append("defense_first")
        messages.extend(result.messages)

    if rogue_has(game, "attack_first"):
        result = _apply_attack_first(
            game,
            color,
            gtp_to_coord=gtp_to_coord,
            coord_to_gtp=coord_to_gtp,
        )
        if result.modified:
            modified = True
            triggered_cards.append("attack_first")
        messages.extend(result.messages)

    if any(rogue_has(game, card_id) for card_id in STREAK_CARDS):
        result = _apply_streak_cards(
            game,
            x=x,
            y=y,
            color=color,
            captured=captured,
            coord_to_gtp=coord_to_gtp,
            defer_rec_spawns=defer_rec_spawns,
        )
        if result.modified:
            modified = True
        messages.extend(result.messages)
        pending_rec_spawns.extend(result.pending_rec_spawns)
        triggered_cards.extend(result.triggered_cards)

    if (
        rogue_has(game, "handicap_quest")
        and game.rogue_handicap_active
        and game.rogue_handicap_bonuses < gameplay_config.ROGUE_HANDICAP_MAX_BONUSES
        and not game.two_player
    ):
        player_moves = sum(
            1
            for move_color, gtp in game.moves
            if move_color == game.player_color and gtp.upper() != "PASS"
        )
        if (
            player_moves > 0
            and player_moves % gameplay_config.ROGUE_HANDICAP_BONUS_INTERVAL == 0
        ):
            game.rogue_skip_ai = True
            game.rogue_handicap_bonuses += 1
            triggered_cards.append("handicap_quest")
            interval = gameplay_config.ROGUE_HANDICAP_BONUS_INTERVAL
            done, most = game.rogue_handicap_bonuses, gameplay_config.ROGUE_HANDICAP_MAX_BONUSES
            messages.append(event_text(
                "card.handicap_quest.reward",
                f"让子任务奖励触发：每满 {interval} 手获得一次奖励，当前进度 {done}/{most}，AI 将虚手一次",
                card="handicap_quest",
                interval=interval,
                done=done,
                max=most,
            ))

    return RogueBoardEffectResult(
        modified=modified,
        messages=messages,
        trap_bonus_sources=trap_bonus_sources,
        pending_rec_spawns=pending_rec_spawns,
        triggered_cards=triggered_cards,
    )


def apply_rogue_erosion_capture(
    game: Any,
    *,
    x: int,
    y: int,
    color: str,
    coord_to_gtp: CoordFormatter,
) -> RogueBoardEffectResult:
    """Corrode 1 adjacent enemy stone near captured points (max triggers per game)."""
    er_stats = card_level_stats("erosion", _card_level(game, "erosion"))
    max_triggers = int(er_stats["max_triggers"])
    used = game.rogue_erosion_triggers.get(color, 0)
    if used >= max_triggers:
        return RogueBoardEffectResult(False, [], [])

    enemy_val = _enemy_value(color)
    own_val = _color_value(color)
    captured_points = list(getattr(game, "last_captured_points", [])) or [(x, y)]
    candidates: dict[tuple[int, int], tuple[int, int, float]] = {}
    for cx, cy in captured_points:
        for px, py in get_square_points(cx, cy, 1, game.size):
            if game.board[py][px] != enemy_val:
                continue
            ortho_rank = 0 if abs(px - cx) + abs(py - cy) == 1 else 1
            grp = game.get_group(px, py)
            libs = len({
                (lx, ly)
                for sx, sy in grp
                for lx, ly in game.neighbors(sx, sy)
                if game.board[ly][lx] == 0
            })
            score = (ortho_rank, libs, random.random())
            if (px, py) not in candidates or score < candidates[(px, py)]:
                candidates[(px, py)] = score

    if not candidates:
        return RogueBoardEffectResult(False, [], [])

    ex, ey = min(candidates.keys(), key=lambda pt: candidates[pt])
    forbidden = get_player_bonus_forbidden_points(game, color)
    converted = False
    if (ex, ey) not in forbidden:
        changed = apply_magic_points(game, [(ex, ey)], color, overwrite_enemy=True)
        converted = bool(changed and game.board[ey][ex] == own_val)

    if not converted:
        game.board[ey][ex] = 0
        game.ko_point = None

    game.rogue_erosion_triggers[color] = used + 1
    remaining = max(0, max_triggers - game.rogue_erosion_triggers[color])
    pt_gtp = coord_to_gtp(ex, ey, game.size) or f"({ex}, {ey})"
    if converted:
        msg = event_text(
            "card.erosion.corrode",
            f"🌑 蚕食发动：同化了 {pt_gtp} 的敌子（剩余 {remaining} 次）",
            card="erosion",
            point=pt_gtp,
            remaining=remaining,
        )
    else:
        msg = event_text(
            "card.erosion.dissolve",
            f"🌑 蚕食发动：拔除了 {pt_gtp} 的敌子（剩余 {remaining} 次）",
            card="erosion",
            point=pt_gtp,
            remaining=remaining,
        )
    return RogueBoardEffectResult(True, [msg], [])


def record_komoku_opening_if_needed(
    game: Any,
    *,
    x: int,
    y: int,
    color: str,
    gtp_to_coord: CoordFormatter,
    coord_to_gtp: CoordFormatter,
) -> list[str]:
    """Track 3-4 komoku openings within the player's first opening window."""
    ce_stats = card_level_stats("corner_enclosure", _card_level(game, "corner_enclosure"))
    window = int(ce_stats["opening_window_moves"])
    max_corners = int(ce_stats["max_corners"])
    delay = int(ce_stats["delay_moves"])
    own_coords = player_non_pass_coords(game, color, gtp_to_coord, limit=window + 1)
    if len(own_coords) > window:
        return []
    openings = game.rogue_komoku_openings.setdefault(color, [])
    if len(openings) >= max_corners:
        return []
    if (x, y) not in komoku_shimari_candidates(game.size):
        return []
    if any(entry.get("coord") == [x, y] for entry in openings):
        return []
    entry = {"coord": [x, y], "move_index": len(game.moves), "done": False}
    openings.append(entry)
    if game.rogue_komoku_opening.get(color) is None:
        game.rogue_komoku_opening[color] = entry
    point = coord_to_gtp(x, y, game.size) or f"({x}, {y})"
    return [
        event_text(
            "card.corner_enclosure.locked",
            f"🏯 无忧角锁定小目 {point}：将在 {delay} 手后自动守角",
            card="corner_enclosure",
            point=point,
            delay=delay,
        )
    ]


def check_corner_enclosure_trigger(
    game: Any,
    coord_to_gtp: CoordFormatter,
    *,
    defer_rec_spawns: bool = False,
) -> RogueBoardEffectResult:
    """After delay moves since a komoku opening, automatically form a knight's enclosure."""
    if not rogue_has(game, "corner_enclosure"):
        return RogueBoardEffectResult(False, [], [])
    shimari_map = komoku_shimari_candidates(game.size)
    if not shimari_map:
        return RogueBoardEffectResult(False, [], [])

    ce_stats = card_level_stats("corner_enclosure", _card_level(game, "corner_enclosure"))
    delay = int(ce_stats["delay_moves"])
    extra_local = int(ce_stats["extra_local_stones"])
    owners = ("B", "W") if game.two_player else (game.player_color,)
    messages: list[str] = []
    pending_rec_spawns: list[dict[str, Any]] = []
    triggered_cards: list[str] = []
    modified = False
    for owner in owners:
        openings = game.rogue_komoku_openings.get(owner) or []
        if not openings and game.rogue_komoku_opening.get(owner) is not None and not game.rogue_komoku_done.get(owner, False):
            openings = [game.rogue_komoku_opening[owner]]
        for opening in openings:
            if opening.get("done"):
                continue
            if len(game.moves) - int(opening.get("move_index", 0)) < delay:
                continue
            opening["done"] = True
            kx, ky = int(opening["coord"][0]), int(opening["coord"][1])
            if game.board[ky][kx] != _color_value(owner):
                continue
            forbidden = get_player_bonus_forbidden_points(game, owner)
            spawned: list[tuple[int, int]] = []
            for cx, cy in shimari_map.get((kx, ky), []):
                if is_safe_bonus_point(game, cx, cy, owner, forbidden):
                    spawned = spawn_bonus_points(game, [(cx, cy)], owner)
                    if spawned:
                        break
            if spawned:
                modified = True
                triggered_cards.append("corner_enclosure")
                pt = coord_to_gtp(spawned[0][0], spawned[0][1], game.size) or f"{spawned[0]}"
                messages.append(
                    event_text(
                        "card.corner_enclosure.formed",
                        f"🏯 无忧角成型：在 {pt} 自动小飞守角",
                        card="corner_enclosure",
                        point=pt,
                    )
                )
                if extra_local > 0:
                    local_area = [
                        (px, py)
                        for px, py in get_square_points(kx, ky, 2, game.size)
                        if is_safe_bonus_point(game, px, py, owner, forbidden)
                    ]
                    if local_area:
                        if defer_rec_spawns:
                            pending_rec_spawns.append({
                                "card_id": "corner_enclosure",
                                "color": owner,
                                "candidates": local_area,
                                "count": extra_local,
                                "global_fallback": False,
                                "event_key": "card.corner_enclosure.reinforced",
                                "fallback_msg": "🏯 无忧角进阶：在推荐点 {point} 额外加固角部",
                                "event_params": {"card": "corner_enclosure"},
                            })
                        else:
                            random.shuffle(local_area)
                            spawn_bonus_points(game, local_area[:extra_local], owner)
        if openings and all(o.get("done") for o in openings):
            game.rogue_komoku_done[owner] = True
    return RogueBoardEffectResult(modified, messages, [], pending_rec_spawns=pending_rec_spawns, triggered_cards=triggered_cards)


def check_lethal_trap_trigger(
    game: Any,
    *,
    x: int,
    y: int,
    coord_to_gtp: CoordFormatter,
    shuffle_points: ShufflePointsFn = random.shuffle,
    defer_rec_spawns: bool = False,
) -> RogueBoardEffectResult:
    """If opponent steps into the armed trap (radius scales at Lv.4+), spawn recommended friendly stones."""
    if game.two_player or not rogue_has(game, "lethal_trap") or game.rogue_trap_sprung:
        return RogueBoardEffectResult(False, [], [])
    if game.rogue_trap_point is None:
        return RogueBoardEffectResult(False, [], [])
    lt_stats = card_level_stats("lethal_trap", _card_level(game, "lethal_trap"))
    tx, ty = game.rogue_trap_point
    trig_radius = int(lt_stats["trigger_radius"])
    if max(abs(x - tx), abs(y - ty)) > trig_radius:
        return RogueBoardEffectResult(False, [], [])
    if game.board[y][x] != _enemy_value(game.player_color):
        return RogueBoardEffectResult(False, [], [])

    game.rogue_trap_sprung = True
    owner = game.player_color
    forbidden = get_player_bonus_forbidden_points(game, owner)
    target_count = int(lt_stats["stones"])
    spawn_radius = int(lt_stats["spawn_radius"])
    area = [
        (nx, ny)
        for nx, ny in get_square_points(x, y, spawn_radius, game.size)
        if is_safe_bonus_point(game, nx, ny, owner, forbidden)
    ]
    if not area:
        return RogueBoardEffectResult(False, [], [])
    trap_pt = coord_to_gtp(x, y, game.size) or f"({x}, {y})"
    if defer_rec_spawns:
        return RogueBoardEffectResult(
            False,
            [],
            ["致命陷阱"],
            pending_rec_spawns=[{
                "card_id": "lethal_trap",
                "color": owner,
                "candidates": area,
                "count": target_count,
                "global_fallback": False,
                "event_key": "card.lethal_trap.sprung",
                "fallback_msg": f"💀 致命陷阱触发！对方踏入 {trap_pt}，立刻在周围推荐点生出 {{count}} 颗己方棋子",
                "event_params": {"card": "lethal_trap", "point": trap_pt},
            }],
            triggered_cards=["lethal_trap"],
        )

    ortho = [
        (nx, ny)
        for nx, ny in adjacent_points(x, y, game.size)
        if is_safe_bonus_point(game, nx, ny, owner, forbidden)
    ]
    diag = [
        (nx, ny)
        for nx, ny in adjacent8_points(x, y, game.size)
        if (nx, ny) not in ortho and is_safe_bonus_point(game, nx, ny, owner, forbidden)
    ]
    shuffle_points(ortho)
    shuffle_points(diag)
    spawned: list[tuple[int, int]] = []
    for pt in ortho + diag + area:
        if pt in spawned:
            continue
        if len(spawned) >= target_count:
            break
        added = spawn_bonus_points(game, [pt], owner)
        spawned.extend(added)

    if not spawned:
        return RogueBoardEffectResult(False, [], [])

    return RogueBoardEffectResult(
        True,
        [
            event_text(
                "card.lethal_trap.sprung",
                f"💀 致命陷阱触发！对方踏入 {trap_pt}，立刻在周围生出 {len(spawned)} 颗己方棋子",
                card="lethal_trap",
                point=trap_pt,
                count=len(spawned),
            )
        ],
        ["致命陷阱"],
        triggered_cards=["lethal_trap"],
    )


def apply_rogue_five_in_row(
    game: Any,
    color: str,
    *,
    shuffle_points: ShufflePointsFn = random.shuffle,
    should_bonus_derivative_fn: Callable[[Any], bool] = challenge_should_bonus_derivative,
    support_stones: int | None = None,
    defer_rec_spawns: bool = False,
) -> RogueBoardEffectResult:
    del should_bonus_derivative_fn
    fir_stats = card_level_stats("five_in_row", _card_level(game, "five_in_row"))
    max_triggers = int(fir_stats["max_triggers"])
    per_trigger = int(fir_stats["stones_per_trigger"]) if support_stones is None else max(1, int(support_stones))
    triggers_done = game.rogue_five_in_row_triggers.get(color, 0)
    if triggers_done >= max_triggers:
        return RogueBoardEffectResult(False, [], [])

    current_lines = find_five_or_more_lines(game, color)
    new_lines: list[tuple[tuple[int, int], ...]] = []
    for line in current_lines:
        windows = line_five_windows(line)
        if any(win in game.rogue_five_in_row_seen for win in windows):
            game.rogue_five_in_row_seen.update(windows)
            continue
        new_lines.append(line)

    if not new_lines:
        return RogueBoardEffectResult(False, [], [])

    forbidden = get_player_bonus_forbidden_points(game, color)
    total_changed: list[tuple[int, int]] = []
    pending_rec_spawns: list[dict[str, Any]] = []
    triggered_cards: list[str] = []
    for line in new_lines:
        if game.rogue_five_in_row_triggers.get(color, 0) >= max_triggers:
            break
        windows = line_five_windows(line)
        game.rogue_five_in_row_seen.update(windows)
        dx = line[1][0] - line[0][0]
        dy = line[1][1] - line[0][1]
        head_ext = (line[0][0] - dx, line[0][1] - dy)
        tail_ext = (line[-1][0] + dx, line[-1][1] + dy)
        head_anchor = head_ext if 0 <= head_ext[0] < game.size and 0 <= head_ext[1] < game.size else line[0]
        tail_anchor = tail_ext if 0 <= tail_ext[0] < game.size and 0 <= tail_ext[1] < game.size else line[-1]

        pool: list[tuple[int, int]] = []
        seen_pool: set[tuple[int, int]] = set()
        for anchor, box_dx, box_dy in ((head_anchor, -dx, -dy), (tail_anchor, dx, dy)):
            for pt in get_box_4x4_points(anchor, box_dx, box_dy, game.size):
                if pt not in seen_pool and is_safe_bonus_point(game, pt[0], pt[1], color, forbidden):
                    seen_pool.add(pt)
                    pool.append(pt)
        if not pool:
            continue

        if defer_rec_spawns:
            game.rogue_five_in_row_triggers[color] = game.rogue_five_in_row_triggers.get(color, 0) + 1
            remaining = max(0, max_triggers - game.rogue_five_in_row_triggers[color])
            triggered_cards.append("five_in_row")
            pending_rec_spawns.append({
                "card_id": "five_in_row",
                "color": color,
                "candidates": pool,
                "count": per_trigger,
                "global_fallback": False,
                "event_key": "card.five_in_row.burst",
                "fallback_msg": f"🎯 五子连珠发动，在首尾推荐点 {{point}} 补下 {{count}} 颗己方棋子（本局剩余 {remaining} 次）",
                "event_params": {"card": "five_in_row", "remaining": remaining},
            })
            continue

        shuffle_points(pool)
        changed = spawn_bonus_points(game, pool[:per_trigger], color)
        if changed:
            total_changed.extend(changed)
            game.rogue_five_in_row_triggers[color] = game.rogue_five_in_row_triggers.get(color, 0) + 1

    if pending_rec_spawns:
        return RogueBoardEffectResult(False, [], [], pending_rec_spawns=pending_rec_spawns, triggered_cards=triggered_cards)

    if not total_changed:
        return RogueBoardEffectResult(False, [], [])

    remaining = max(0, max_triggers - game.rogue_five_in_row_triggers.get(color, 0))
    return RogueBoardEffectResult(
        True,
        [event_text(
            "card.five_in_row.burst",
            f"🎯 五子连珠发动，在首尾 4×4 格内补下 {len(total_changed)} 颗己方棋子（本局剩余 {remaining} 次）",
            card="five_in_row",
            count=len(total_changed),
            remaining=remaining,
        )],
        [],
        triggered_cards=["five_in_row"],
    )


def apply_rogue_last_stand(
    game: Any,
    color: str,
    center: tuple[int, int],
    *,
    rng: random.Random | None = None,
    forbidden_points: set[tuple[int, int]] | None = None,
    clear_count: int | None = None,
    spawn_count: int | None = None,
    recommended_points: list[tuple[int, int]] | None = None,
) -> RogueBoardEffectResult:
    if game.rogue_last_stand_done.get(color):
        return RogueBoardEffectResult(False, [], [])

    ls_stats = card_level_stats("last_stand", _card_level(game, "last_stand"))
    eff_clear = int(ls_stats["clear_count"]) if clear_count is None else clear_count
    eff_spawn = int(ls_stats["spawn_count"]) if spawn_count is None else spawn_count
    rng = random.Random(time.time_ns()) if rng is None else rng
    area = get_square_points(center[0], center[1], 2, game.size)
    cleared = clear_random_enemy_stones(game, color, eff_clear, rng, area=area)
    changed: list[tuple[int, int]] = []
    if recommended_points:
        changed.extend(spawn_bonus_points(game, recommended_points[:eff_spawn], color))
    if len(changed) < eff_spawn:
        changed.extend(
            spawn_random_owned_stones(
                game,
                color,
                eff_spawn - len(changed),
                rng,
                area=area,
                forbidden=forbidden_points,
            )
        )
    if not cleared and not changed:
        return RogueBoardEffectResult(False, [], [])

    game.rogue_last_stand_done[color] = True
    return RogueBoardEffectResult(
        True,
        [event_text(
            "card.last_stand.rally",
            f"🫀 起死回生发动，在上一手周围扭转局面：清掉 {len(cleared)} 颗敌子，补下 {len(changed)} 颗己棋",
            card="last_stand",
            cleared=len(cleared),
            added=len(changed),
        )],
        [],
        triggered_cards=["last_stand"],
    )


def apply_ai_rogue_response_board_effects(
    game: Any,
    *,
    x: int,
    y: int,
    coord_to_gtp: Any,
    shuffle_points: ShufflePointsFn = random.shuffle,
) -> RogueBoardEffectResult:
    if game.two_player or not game.ai_rogue_enabled:
        return RogueBoardEffectResult(False, [], [])
    if game.ai_rogue_card != "sansan_trap":
        return RogueBoardEffectResult(False, [], [])

    coord = (x, y)
    if coord not in get_sansan_points(game.size):
        return RogueBoardEffectResult(False, [], [])

    nearby = [
        (nx, ny)
        for nx, ny in adjacent_points(coord[0], coord[1], game.size)
        if game.board[ny][nx] == 0
    ]
    if not nearby:
        nearby = [
            (nx, ny)
            for nx, ny in adjacent8_points(coord[0], coord[1], game.size)
            if game.board[ny][nx] == 0
        ]
    shuffle_points(nearby)
    changed = spawn_bonus_points(
        game,
        nearby[:gameplay_config.ROGUE_SANSAN_TRAP_STONES],
        game.ai_color,
    )
    if not changed:
        return RogueBoardEffectResult(False, [], [])

    point = coord_to_gtp(coord[0], coord[1], game.size)
    message = event_text(
        "card.sansan_trap.sprung",
        f"三三陷阱发动，在 {point} 相邻点反打 {len(changed)} 子",
        card="sansan_trap",
        point=point,
        count=len(changed),
    )
    return RogueBoardEffectResult(True, [message], [])
