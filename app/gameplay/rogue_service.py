from __future__ import annotations

import random
from collections.abc import Awaitable, Callable
from typing import Any

import app.config.gameplay as gameplay_config
from app.data.cards import get_rogue_card
from app.domain.coordinates import coord_to_gtp, gtp_to_coord
from app.domain.event_text import event_text
from app.gameplay.ai_planning import weaken_rank
from app.gameplay.capture_foul import check_capture_foul
from app.gameplay.card_impact import resolve_card_impact, snapshot_game, take_snapshot
from app.gameplay.card_komi import settle_card_komi
from app.gameplay.challenge_effects import (
    apply_challenge_level_decay,
    apply_challenge_trap_bonus,
    challenge_set_bonus_status_message,
)
from app.gameplay.effect_utils import get_star_points, is_safe_bonus_point, spawn_bonus_points
from app.gameplay.rogue_effects import (
    apply_ai_rogue_card_activation,
    apply_ai_rogue_response_board_effects,
    apply_challenge_rogue_loadout,
    apply_player_rogue_board_effects,
    apply_rogue_card_activation,
    apply_rogue_five_in_row,
    apply_rogue_last_stand,
    challenge_should_bonus_derivative,
    rogue_card_ids,
    rogue_has,
)
from app.gameplay.turn_modifiers import (
    get_player_bonus_forbidden_points,
    refresh_ai_rogue_player_turn,
)

SendFn = Callable[[dict[str, Any]], Awaitable[None]]


async def _emit_events(send_fn: SendFn, messages: list[str]) -> None:
    for msg in messages:
        await send_fn({"type": "rogue_event", "msg": msg})


async def activate_rogue_card(game: Any, send_fn: SendFn, card_id: str) -> None:
    card_def = get_rogue_card(card_id)
    result = apply_rogue_card_activation(
        game,
        card_id,
        card_def,
        coord_to_gtp=coord_to_gtp,
    )
    await _emit_events(send_fn, result.messages)
    if not getattr(game, "two_player", False) and hasattr(game, "ai_color"):
        settle_card_komi(game)
    await send_fn(
        {
            "type": "rogue_card_selected",
            "card_id": card_id,
            "name": card_def["name"],
            "icon": card_def["icon"],
            "waiting_seal": card_id == "seal",
            "rogue_seal_required": gameplay_config.ROGUE_SEAL_POINT_COUNT if card_id == "seal" else 0,
            **game.to_state(),
        }
    )


async def activate_ai_rogue_card(game: Any, send_fn: SendFn, card_id: str) -> None:
    card_def = get_rogue_card(card_id)
    apply_ai_rogue_card_activation(
        game,
        card_id,
        refresh_ai_rogue_player_turn_fn=refresh_ai_rogue_player_turn,
    )
    await send_fn(
        {
            "type": "rogue_ai_selected",
            "card_id": card_id,
            "name": card_def["name"],
            "icon": card_def["icon"],
            "desc": card_def["desc"],
            **game.to_state(),
        }
    )


async def apply_challenge_loadout(game: Any, send_fn: SendFn) -> None:
    apply_challenge_rogue_loadout(
        game,
        card_ids_fn=lambda cards: list(dict.fromkeys(cards or [])),
        get_rogue_card_fn=get_rogue_card,
    )
    bonus_msg = challenge_set_bonus_status_message(game)
    if bonus_msg:
        await send_fn({"type": "rogue_event", "msg": bonus_msg})


def _offline_capture_foul_point(game: Any, color: str) -> tuple[int, int] | None:
    forbidden = get_player_bonus_forbidden_points(game, color)
    own = 1 if color == "B" else 2
    candidates: list[tuple[int, int]] = []
    for y in range(game.size):
        for x in range(game.size):
            if game.board[y][x] != own:
                continue
            for nx, ny in game.neighbors(x, y):
                if is_safe_bonus_point(game, nx, ny, color, forbidden):
                    candidates.append((nx, ny))
    if candidates:
        return random.choice(candidates)
    star_candidates = [
        pt for pt in get_star_points(game.size)
        if is_safe_bonus_point(game, pt[0], pt[1], color, forbidden)
    ]
    if star_candidates:
        return random.choice(star_candidates)
    empty = [
        (x, y)
        for y in range(game.size)
        for x in range(game.size)
        if is_safe_bonus_point(game, x, y, color, forbidden)
    ]
    return random.choice(empty) if empty else None


async def handle_capture_foul(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    offender: str,
    captured: int,
) -> None:
    result = check_capture_foul(game, offender, captured)
    if not result.triggered:
        return

    if result.beneficiary is not None:
        bonus = (
            await engine.pick_best_point(game, result.beneficiary)
            if engine and engine.ready
            else _offline_capture_foul_point(game, result.beneficiary)
        )
        changed = spawn_bonus_points(game, [bonus], result.beneficiary) if bonus else []
        params = getattr(result.message, "params", {})
        if changed:
            bx, by = changed[0]
            point_label = coord_to_gtp(bx, by, game.size) or f"({bx}, {by})"
            await send_fn(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        "card.capture_foul.gift",
                        f"{result.message}，在我方推荐点 {point_label} 赠送 1 颗己棋",
                        **{**params, "point": point_label},
                    ),
                }
            )
        else:
            await send_fn(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        "card.capture_foul.no_point",
                        f"{result.message}，但当前没有可用推荐点",
                        **params,
                    ),
                }
            )
        return

    await send_fn({"type": "rogue_event", "msg": result.message})


async def apply_player_move_effects(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    x: int,
    y: int,
    color: str,
    captured: int,
) -> None:
    active_cards = rogue_card_ids(game)
    before = take_snapshot(game) if active_cards else None

    if rogue_has(game, "erosion") and captured > 0:
        shift = gameplay_config.ROGUE_EROSION_SHIFT * captured
        owner_color = color if game.two_player else game.player_color
        game.komi = game.komi - shift if owner_color == "B" else game.komi + shift
        await send_fn(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.erosion.capture",
                    f"蚕食触发：提掉 {captured} 子，当前贴目变为 {game.komi}",
                    card="erosion",
                    count=captured,
                    komi=game.komi,
                ),
            }
        )

    board_effect = apply_player_rogue_board_effects(
        game,
        x=x,
        y=y,
        color=color,
        captured=captured,
        coord_to_gtp=coord_to_gtp,
        gtp_to_coord=gtp_to_coord,
    )
    await _emit_events(send_fn, board_effect.messages)
    for source_name in board_effect.trap_bonus_sources:
        trap_msg = apply_challenge_trap_bonus(
            game,
            source_name,
            roll_random=random.random,
        )
        if trap_msg:
            await send_fn({"type": "rogue_event", "msg": trap_msg})

    if rogue_has(game, "five_in_row"):
        five_res = apply_rogue_five_in_row(
            game,
            color,
            should_bonus_derivative_fn=challenge_should_bonus_derivative,
        )
        await _emit_events(send_fn, five_res.messages)

    if rogue_has(game, "last_stand") and not game.rogue_last_stand_done.get(color):
        wr = (
            await engine.estimate_side_winrate(game, color)
            if engine and engine.ready
            else 0.5
        )
        if wr < gameplay_config.ROGUE_LAST_STAND_THRESHOLD:
            last_res = apply_rogue_last_stand(
                game,
                color,
                (x, y),
                forbidden_points=get_player_bonus_forbidden_points(game, color),
            )
            await _emit_events(send_fn, last_res.messages)

    if before is not None and not game.two_player:
        async def _measure(cur_game: Any, snap: Any):
            if not engine or not engine.ready:
                return None
            eval_before = await engine.raw_eval(snapshot_game(cur_game, snap))
            eval_after = await engine.raw_eval(cur_game)
            if eval_before is None or eval_after is None:
                return None
            return eval_before, eval_after

        await resolve_card_impact(
            game,
            send_fn,
            before,
            color,
            card_id=game.rogue_card,
            forbidden=get_player_bonus_forbidden_points(game, color),
            measure=_measure if (engine and engine.ready) else None,
        )

    decay = apply_challenge_level_decay(
        game,
        roll_random=random.random,
        weaken_rank_one_step=lambda lvl: weaken_rank(lvl, 1),
        rank_labels=gameplay_config.RANK_LABELS,
    )
    if decay is not None:
        await send_fn({"type": "rogue_event", "msg": decay.message})

    ai_resp = apply_ai_rogue_response_board_effects(
        game,
        x=x,
        y=y,
        coord_to_gtp=coord_to_gtp,
    )
    await _emit_events(send_fn, ai_resp.messages)
