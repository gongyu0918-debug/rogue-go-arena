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
from app.gameplay.effect_utils import (
    find_corner_with_min_stones,
    get_corner_helper_spawn_points,
    get_corner_square_points,
    get_star_points,
    is_safe_bonus_point,
    pick_isolated_zone_points,
    spawn_bonus_points,
)
from app.gameplay.rogue_effects import (
    apply_ai_rogue_card_activation,
    apply_ai_rogue_response_board_effects,
    apply_challenge_rogue_loadout,
    apply_player_rogue_board_effects,
    apply_rogue_card_activation,
    apply_rogue_five_in_row,
    apply_rogue_last_stand,
    challenge_should_bonus_derivative,
    check_corner_enclosure_trigger,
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
            "waiting_trap": card_id == "lethal_trap",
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


async def apply_corner_helper_effect(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    color: str,
) -> None:
    if not rogue_has(game, "corner_helper"):
        return
    corner = find_corner_with_min_stones(
        game,
        color,
        5,
        gameplay_config.ROGUE_CORNER_HELPER_TRIGGER_STONES,
        exclude=list(game.rogue_corner_helper_done),
    )
    if corner is None:
        return
    forbidden = get_player_bonus_forbidden_points(game, color)
    candidates = [
        (px, py)
        for px, py in get_corner_square_points(game.size, corner, 5)
        if is_safe_bonus_point(game, px, py, color, forbidden)
    ]
    if not candidates:
        return
    best = (
        await engine.pick_best_point_in_area(game, color, candidates)
        if engine and engine.ready
        else None
    )
    if best is None:
        preferred = [
            pt
            for pt in get_corner_helper_spawn_points(game.size, corner, 5)
            if pt in candidates
        ]
        best = random.choice(preferred or candidates)
    changed = spawn_bonus_points(game, [best], color)
    if not changed:
        return
    game.rogue_corner_helper_done.add(corner)
    pt = coord_to_gtp(changed[0][0], changed[0][1], game.size) or f"{changed[0]}"
    await send_fn(
        {
            "type": "rogue_event",
            "msg": event_text(
                "card.corner_helper.reinforced",
                f"🏯 守角辅助在角部最佳点 {pt} 补强 1 颗援军",
                card="corner_helper",
                point=pt,
                count=len(changed),
            ),
        }
    )


async def apply_shared_post_move_cards(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
) -> str | None:
    """Apply post-move card rules that trigger on move N regardless of which side just moved."""
    triggered_card: str | None = None

    enclosure = check_corner_enclosure_trigger(game, coord_to_gtp)
    await _emit_events(send_fn, enclosure.messages)
    if enclosure.modified:
        triggered_card = "corner_enclosure"

    if (
        len(game.moves) == gameplay_config.ROGUE_OPENING_FOCUS_MOVE
        and not game.rogue_opening_balance_checked
        and (rogue_has(game, "territory_focus") or rogue_has(game, "influence_focus"))
    ):
        game.rogue_opening_balance_checked = True
        if engine:
            black_terr, white_terr = await engine.estimate_solid_territory(game)
        else:
            from app.engine.katago_analysis import EngineManager
            black_terr, white_terr = EngineManager._estimate_solid_territory_offline(game)

        for card_id in ("territory_focus", "influence_focus"):
            if not rogue_has(game, card_id):
                continue
            want_ahead = card_id == "territory_focus"
            target_color: str | None = None
            if game.two_player:
                if abs(black_terr - white_terr) > 0.05:
                    if want_ahead:
                        target_color = "B" if black_terr > white_terr else "W"
                    else:
                        target_color = "B" if black_terr < white_terr else "W"
            else:
                player_terr, opp_terr = (
                    (black_terr, white_terr) if game.player_color == "B" else (white_terr, black_terr)
                )
                if (want_ahead and player_terr > opp_terr + 0.05) or (
                    not want_ahead and player_terr + 0.05 < opp_terr
                ):
                    target_color = game.player_color

            if target_color is None:
                missed_key = f"card.{card_id}.missed"
                fallback = (
                    f"🏜️ 注重实地未触发（第 {len(game.moves)} 手实地未占优，黑 {black_terr:.1f} : 白 {white_terr:.1f}）"
                    if card_id == "territory_focus"
                    else f"🌌 注重外势未触发（第 {len(game.moves)} 手实地未落后，黑 {black_terr:.1f} : 白 {white_terr:.1f}）"
                )
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            missed_key,
                            fallback,
                            card=card_id,
                            move=len(game.moves),
                            black=round(black_terr, 1),
                            white=round(white_terr, 1),
                        ),
                    }
                )
                continue

            forbidden = get_player_bonus_forbidden_points(game, target_color)
            zone_mode = "territory" if card_id == "territory_focus" else "influence"
            pts = pick_isolated_zone_points(
                game,
                target_color,
                mode=zone_mode,
                count=gameplay_config.ROGUE_OPENING_FOCUS_STONES,
                forbidden=forbidden,
                rng=random.Random(),
            )
            changed = spawn_bonus_points(game, pts, target_color)
            if changed:
                triggered_card = card_id
                labels = [coord_to_gtp(px, py, game.size) or f"{(px, py)}" for px, py in changed]
                key = f"card.{card_id}.triggered"
                fallback = (
                    f"🏜️ 注重实地发动！第 {len(game.moves)} 手实地领先，在三路以下孤立空降 {', '.join(labels)}"
                    if card_id == "territory_focus"
                    else f"🌌 注重外势发动！第 {len(game.moves)} 手实地落后，在五路以上空降 {', '.join(labels)}"
                )
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            key,
                            fallback,
                            card=card_id,
                            move=len(game.moves),
                            points=labels,
                            count=len(changed),
                        ),
                    }
                )

    return triggered_card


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

    await apply_corner_helper_effect(game, send_fn, engine, color=color)

    if rogue_has(game, "five_in_row"):
        five_res = apply_rogue_five_in_row(
            game,
            color,
            should_bonus_derivative_fn=challenge_should_bonus_derivative,
        )
        await _emit_events(send_fn, five_res.messages)

    played_moves = max(0, len(game.moves) - max(0, int(getattr(game, "handicap", 0) or 0)))
    if (
        rogue_has(game, "last_stand")
        and not game.rogue_last_stand_done.get(color)
        and played_moves >= gameplay_config.ROGUE_LAST_STAND_MIN_MOVES
    ):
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

    await apply_shared_post_move_cards(game, send_fn, engine)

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
