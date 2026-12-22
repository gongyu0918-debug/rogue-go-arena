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
from app.gameplay.card_impact import (
    evolution_state,
    resolve_card_impact,
    snapshot_game,
    take_snapshot,
)
from app.gameplay.card_komi import settle_card_komi
from app.gameplay.card_upgrades import card_level_stats
from app.gameplay.challenge_effects import (
    apply_challenge_level_decay,
    apply_challenge_trap_bonus,
    challenge_set_bonus_status_message,
)
from app.gameplay.effect_utils import (
    find_corner_with_min_stones,
    get_corner_helper_spawn_points,
    get_corner_square_points,
    get_square_points,
    get_star_points,
    is_safe_bonus_point,
    pick_isolated_zone_points,
    spawn_bonus_points,
)
from app.gameplay.rogue_effects import (
    apply_ai_rogue_card_activation,
    apply_challenge_rogue_loadout,
    apply_player_rogue_board_effects,
    apply_rogue_card_activation,
    apply_rogue_five_in_row,
    apply_rogue_last_stand,
    apply_ai_rogue_response_board_effects,
    challenge_should_bonus_derivative,
    check_corner_enclosure_trigger,
    rogue_card_ids,
    rogue_has,
)
from app.gameplay.run_curve import board_scale
from app.gameplay.turn_modifiers import (
    get_player_bonus_forbidden_points,
    refresh_ai_rogue_player_turn,
)

SendFn = Callable[[dict[str, Any]], Awaitable[None]]
OnCardTriggerFn = Callable[[str], dict[str, Any] | None]


def card_level_for(game: Any, card_id: str) -> int:
    levels = getattr(game, "rogue_card_levels", None) or {}
    return max(1, int(levels.get(card_id, 1) or 1))


async def _emit_events(send_fn: SendFn, messages: list[str]) -> None:
    for msg in messages:
        await send_fn({"type": "rogue_event", "msg": msg})


async def record_and_emit_card_trigger(
    game: Any,
    send_fn: SendFn,
    card_id: str | None,
    on_card_trigger: OnCardTriggerFn | None,
    *,
    announce_evolution: bool = True,
) -> dict[str, Any] | None:
    """Persist one trigger of *card_id*, sync game state, and emit ``card_evolved`` on level-up."""
    if not card_id or on_card_trigger is None or getattr(game, "two_player", False):
        return None
    progress = on_card_trigger(card_id)
    if not progress:
        return None
    game.rogue_card_progress = dict(progress)
    game.rogue_card_levels[card_id] = int(progress["level"])
    game.rogue_evolution_level = int(progress["level"])
    game.rogue_evolution_charge = int(progress["xp"])
    game.rogue_match_xp_gained = int(getattr(game, "rogue_match_xp_gained", 0) or 0) + int(
        progress.get("xp_gained", 0) or 0
    )
    if announce_evolution and progress.get("leveled_up"):
        evo = evolution_state(game) or {}
        await send_fn(
            {
                "type": "card_evolved",
                "card_id": card_id,
                **evo,
            }
        )
    return progress


async def pick_recommended_points(
    game: Any,
    engine: Any | None,
    color: str,
    count: int,
    *,
    candidates: list[tuple[int, int]] | None = None,
    global_fallback: bool = False,
) -> list[tuple[int, int]]:
    """Select up to *count* legal KataGo-recommended points (or safe offline fallback)."""
    if count <= 0:
        return []
    forbidden = get_player_bonus_forbidden_points(game, color)
    picked: list[tuple[int, int]] = []
    seen: set[tuple[int, int]] = set()

    if candidates:
        safe_candidates = [
            pt for pt in dict.fromkeys(candidates)
            if is_safe_bonus_point(game, pt[0], pt[1], color, forbidden)
        ]
        if safe_candidates:
            if engine and engine.ready:
                rec = await engine.pick_best_points_in_area(game, color, safe_candidates, count)
            else:
                pool = list(safe_candidates)
                random.shuffle(pool)
                rec = pool[:count]
            for pt in rec:
                if pt not in seen and is_safe_bonus_point(game, pt[0], pt[1], color, forbidden):
                    picked.append(pt)
                    seen.add(pt)

    if len(picked) < count and (global_fallback or not candidates):
        need = count - len(picked)
        if engine and engine.ready:
            rec_global = await engine.pick_best_points(
                game,
                color,
                need + len(seen),
                avoid_points=forbidden | seen,
            )
        else:
            stars = [
                pt for pt in get_star_points(game.size)
                if pt not in seen and is_safe_bonus_point(game, pt[0], pt[1], color, forbidden)
            ]
            random.shuffle(stars)
            if len(stars) < need:
                extra = [
                    (x, y)
                    for y in range(game.size)
                    for x in range(game.size)
                    if (x, y) not in seen
                    and (x, y) not in stars
                    and is_safe_bonus_point(game, x, y, color, forbidden)
                ]
                random.shuffle(extra)
                stars.extend(extra)
            rec_global = stars[:need]
        for pt in rec_global:
            if pt not in seen and is_safe_bonus_point(game, pt[0], pt[1], color, forbidden):
                picked.append(pt)
                seen.add(pt)
                if len(picked) >= count:
                    break
    return picked[:count]


async def execute_pending_rec_spawns(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    requests: list[dict[str, Any]],
) -> list[str]:
    """Resolve deferred recommended-point spawn requests asynchronously via KataGo."""
    spawned_cards: list[str] = []
    for req in requests:
        card_id = str(req.get("card_id") or "")
        color = str(req.get("color") or game.player_color)
        count = max(1, int(req.get("count", 1) or 1))
        candidates = list(req.get("candidates") or [])
        global_fallback = bool(req.get("global_fallback", False))
        pts = await pick_recommended_points(
            game,
            engine,
            color,
            count,
            candidates=candidates or None,
            global_fallback=global_fallback,
        )
        changed = spawn_bonus_points(game, pts, color) if pts else []
        if not changed:
            continue
        spawned_cards.append(card_id)
        labels = [coord_to_gtp(px, py, game.size) or f"({px}, {py})" for px, py in changed]
        params = dict(req.get("event_params") or {})
        params.setdefault("card", card_id)
        params.setdefault("count", len(changed))
        params.setdefault("point", labels[0])
        params.setdefault("points", labels)
        raw_fallback = str(req.get("fallback_msg") or "")
        try:
            fallback = raw_fallback.format(
                point=labels[0],
                points=", ".join(labels),
                count=len(changed),
            )
        except Exception:
            fallback = raw_fallback
        await send_fn(
            {
                "type": "rogue_event",
                "msg": event_text(
                    str(req.get("event_key") or f"card.{card_id}.triggered"),
                    fallback,
                    **params,
                ),
            }
        )
    return spawned_cards


async def activate_rogue_card(
    game: Any,
    send_fn: SendFn,
    card_id: str,
    *,
    profile_service: Any | None = None,
    on_card_trigger: OnCardTriggerFn | None = None,
) -> None:
    card_def = get_rogue_card(card_id)
    if profile_service is not None and not getattr(game, "two_player", False):
        prog = profile_service.get_card_progress(card_id)
        game.rogue_card_levels[card_id] = int(prog["level"])
        game.rogue_card_progress = dict(prog)
        game.rogue_evolution_level = int(prog["level"])
        game.rogue_evolution_charge = int(prog["xp"])
        game.rogue_match_start_level = int(prog["level"])
        game.rogue_match_xp_gained = 0
        if on_card_trigger is None:
            on_card_trigger = profile_service.record_card_trigger

    result = apply_rogue_card_activation(
        game,
        card_id,
        card_def,
        coord_to_gtp=coord_to_gtp,
    )
    await _emit_events(send_fn, result.messages)

    if (
        card_id in {"blackhole", "golden_corner"}
        and not getattr(game, "rogue_zone_xp_granted", False)
        and not getattr(game, "two_player", False)
    ):
        game.rogue_zone_xp_granted = True
        await record_and_emit_card_trigger(game, send_fn, card_id, on_card_trigger)

    if (
        not getattr(game, "two_player", False)
        and not getattr(game, "ranked_rogue", False)
        and hasattr(game, "ai_color")
    ):
        settle_card_komi(game)

    seal_req = int(getattr(game, "rogue_seal_required", gameplay_config.ROGUE_SEAL_POINT_COUNT))
    await send_fn(
        {
            "type": "rogue_card_selected",
            "card_id": card_id,
            "name": card_def["name"],
            "icon": card_def["icon"],
            "waiting_seal": card_id == "seal",
            "waiting_trap": card_id == "lethal_trap",
            "rogue_seal_required": seal_req if card_id == "seal" else 0,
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


async def apply_challenge_loadout(
    game: Any,
    send_fn: SendFn,
    *,
    profile_service: Any | None = None,
) -> None:
    if profile_service is not None and not getattr(game, "two_player", False):
        for cid in list(getattr(game, "challenge_cards", []) or []):
            game.rogue_card_levels[cid] = int(profile_service.get_card_level(cid))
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
    *,
    on_card_trigger: OnCardTriggerFn | None = None,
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
            await record_and_emit_card_trigger(game, send_fn, "capture_foul", on_card_trigger)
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
    on_card_trigger: OnCardTriggerFn | None = None,
) -> bool:
    if not rogue_has(game, "corner_helper"):
        return False
    ch_stats = card_level_stats("corner_helper", card_level_for(game, "corner_helper"))
    if len(game.rogue_corner_helper_done) >= int(ch_stats["max_corners"]):
        return False
    corner = find_corner_with_min_stones(
        game,
        color,
        5,
        int(ch_stats["trigger_stones"]),
        exclude=list(game.rogue_corner_helper_done),
    )
    if corner is None:
        return False
    forbidden = get_player_bonus_forbidden_points(game, color)
    candidates = [
        (px, py)
        for px, py in get_corner_square_points(game.size, corner, 5)
        if is_safe_bonus_point(game, px, py, color, forbidden)
    ]
    if not candidates:
        return False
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
        return False
    first_corner = len(game.rogue_corner_helper_done) == 0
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
    if first_corner and int(ch_stats["bonus_first_global"]) > 0:
        extra_pts = await pick_recommended_points(
            game, engine, color, int(ch_stats["bonus_first_global"]), global_fallback=True
        )
        extra_changed = spawn_bonus_points(game, extra_pts, color) if extra_pts else []
        if extra_changed:
            ex_pt = coord_to_gtp(extra_changed[0][0], extra_changed[0][1], game.size) or f"{extra_changed[0]}"
            await send_fn(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        "card.corner_helper.global_bonus",
                        f"🏯 守角辅助满级追加：在全局推荐点 {ex_pt} 再补 1 子",
                        card="corner_helper",
                        point=ex_pt,
                    ),
                }
            )
    await record_and_emit_card_trigger(game, send_fn, "corner_helper", on_card_trigger)
    return True


async def _apply_opening_tempo_card(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    card_id: str,
    done_flag: str,
    mid_flag: str,
    on_card_trigger: OnCardTriggerFn | None,
) -> bool:
    if not rogue_has(game, card_id):
        return False
    stats = card_level_stats(card_id, card_level_for(game, card_id))
    target_color = game.current_player if game.two_player else game.player_color
    move_count = max(0, len(game.moves) - max(0, int(getattr(game, "handicap", 0) or 0)))
    fired = False

    if not getattr(game, done_flag, False) and move_count == int(stats["opening_trigger_move"]):
        setattr(game, done_flag, True)
        count = int(stats["opening_stones"])
        pts = await pick_recommended_points(game, engine, target_color, count, global_fallback=True)
        changed = spawn_bonus_points(game, pts, target_color) if pts else []
        if changed:
            fired = True
            labels = [coord_to_gtp(px, py, game.size) or f"({px}, {py})" for px, py in changed]
            default_zh = (
                f"🚀 先手占优发动！第 {move_count} 手在全局推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
                if card_id == "opening_vanguard"
                else f"🌐 布局大场发动！第 {move_count} 手在全局推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
            )
            await send_fn(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        f"card.{card_id}.opening",
                        default_zh,
                        card=card_id,
                        move=move_count,
                        points=labels,
                        count=len(changed),
                    ),
                }
            )
            await record_and_emit_card_trigger(game, send_fn, card_id, on_card_trigger)

    mid_stones = int(stats.get("midgame_stones", 0) or 0)
    if (
        mid_stones > 0
        and not getattr(game, mid_flag, False)
        and move_count == int(stats["midgame_trigger_move"])
    ):
        setattr(game, mid_flag, True)
        allow_mid = True
        if card_id == "opening_vanguard" and engine and engine.ready:
            _wr, fair_lead = await engine.estimate_side_eval(game, target_color, use_fair_komi=True)
            if fair_lead >= round(12.0 * board_scale(game.size), 1):
                allow_mid = False
        if allow_mid:
            pts = await pick_recommended_points(
                game, engine, target_color, mid_stones, global_fallback=True
            )
            changed = spawn_bonus_points(game, pts, target_color) if pts else []
            if changed:
                fired = True
                labels = [coord_to_gtp(px, py, game.size) or f"({px}, {py})" for px, py in changed]
                default_zh = (
                    f"🚀 先手占优续势：第 {move_count} 手在推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
                    if card_id == "opening_vanguard"
                    else f"🌐 布局大场续势：第 {move_count} 手在推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
                )
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            f"card.{card_id}.midgame",
                            default_zh,
                            card=card_id,
                            move=move_count,
                            points=labels,
                            count=len(changed),
                        ),
                    }
                )
                await record_and_emit_card_trigger(game, send_fn, card_id, on_card_trigger)

    return fired


def _zone_candidates(
    game: Any,
    color: str,
    zone_mode: str,
    forbidden: set[tuple[int, int]],
) -> list[tuple[int, int]]:
    size = game.size
    pts: list[tuple[int, int]] = []
    for y in range(size):
        for x in range(size):
            if not is_safe_bonus_point(game, x, y, color, forbidden):
                continue
            edge_dist = min(x, y, size - 1 - x, size - 1 - y)
            if zone_mode == "territory" and edge_dist <= 2:
                pts.append((x, y))
            elif zone_mode == "influence" and edge_dist >= 4:
                pts.append((x, y))
    return pts


async def apply_shared_post_move_cards(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    on_card_trigger: OnCardTriggerFn | None = None,
) -> str | None:
    """Apply post-move card rules that trigger on move N regardless of which side just moved."""
    triggered_card: str | None = None

    enclosure = check_corner_enclosure_trigger(game, coord_to_gtp, defer_rec_spawns=True)
    await _emit_events(send_fn, enclosure.messages)
    if enclosure.pending_rec_spawns:
        await execute_pending_rec_spawns(game, send_fn, engine, enclosure.pending_rec_spawns)
    if enclosure.modified or enclosure.triggered_cards:
        triggered_card = "corner_enclosure"
        await record_and_emit_card_trigger(game, send_fn, "corner_enclosure", on_card_trigger)

    if await _apply_opening_tempo_card(
        game,
        send_fn,
        engine,
        card_id="opening_vanguard",
        done_flag="rogue_opening_vanguard_done",
        mid_flag="rogue_opening_vanguard_mid_done",
        on_card_trigger=on_card_trigger,
    ):
        triggered_card = "opening_vanguard"

    if await _apply_opening_tempo_card(
        game,
        send_fn,
        engine,
        card_id="grand_opening",
        done_flag="rogue_grand_opening_done",
        mid_flag="rogue_grand_opening_mid_done",
        on_card_trigger=on_card_trigger,
    ):
        triggered_card = "grand_opening"

    if rogue_has(game, "sanrensei") and game.rogue_sanrensei_done and not game.rogue_sanrensei_delayed_done:
        sr_stats = card_level_stats("sanrensei", card_level_for(game, "sanrensei"))
        delayed_extra = int(sr_stats.get("delayed_extra", 0) or 0)
        played_moves = max(0, len(game.moves) - max(0, int(getattr(game, "handicap", 0) or 0)))
        if delayed_extra > 0 and played_moves == int(sr_stats["delayed_move"]):
            game.rogue_sanrensei_delayed_done = True
            target_color = game.player_color
            star_set = [
                pt for pt in get_star_points(game.size)
                if game.board[pt[1]][pt[0]] == (1 if target_color == "B" else 2)
            ]
            local_area: list[tuple[int, int]] = []
            for sx, sy in star_set:
                local_area.extend(get_square_points(sx, sy, 2, game.size))
            pts = await pick_recommended_points(
                game,
                engine,
                target_color,
                delayed_extra,
                candidates=local_area or None,
                global_fallback=True,
            )
            changed = spawn_bonus_points(game, pts, target_color) if pts else []
            if changed:
                triggered_card = "sanrensei"
                labels = [coord_to_gtp(px, py, game.size) or f"({px}, {py})" for px, py in changed]
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.sanrensei.delayed",
                            f"✦ 三连星进阶呼应：在推荐点 {', '.join(labels)} 补出 {len(changed)} 子",
                            card="sanrensei",
                            points=labels,
                            count=len(changed),
                        ),
                    }
                )
                await record_and_emit_card_trigger(game, send_fn, "sanrensei", on_card_trigger)

    if (
        not game.rogue_opening_balance_checked
        and (rogue_has(game, "territory_focus") or rogue_has(game, "influence_focus"))
    ):
        tf_move = int(card_level_stats("territory_focus", card_level_for(game, "territory_focus"))["trigger_move"])
        if_move = int(card_level_stats("influence_focus", card_level_for(game, "influence_focus"))["trigger_move"])
        active_moves = []
        if rogue_has(game, "territory_focus"):
            active_moves.append(tf_move)
        if rogue_has(game, "influence_focus"):
            active_moves.append(if_move)
        focus_trigger_move = min(active_moves) if active_moves else gameplay_config.ROGUE_OPENING_FOCUS_MOVE
        played_moves = max(0, len(game.moves) - max(0, int(getattr(game, "handicap", 0) or 0)))
        if played_moves == focus_trigger_move:
            game.rogue_opening_balance_checked = True
            if engine:
                black_terr, white_terr = await engine.estimate_solid_territory(game)
            else:
                from app.engine.katago_analysis import EngineManager
                black_terr, white_terr = EngineManager._estimate_solid_territory_offline(game)

            for card_id in ("territory_focus", "influence_focus"):
                if not rogue_has(game, card_id):
                    continue
                f_stats = card_level_stats(card_id, card_level_for(game, card_id))
                want_ahead = card_id == "territory_focus"
                target_color = None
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
                stone_count = int(f_stats["stones"])
                if engine and engine.ready:
                    candidates = _zone_candidates(game, target_color, zone_mode, forbidden)
                    pts = await pick_recommended_points(
                        game,
                        engine,
                        target_color,
                        stone_count,
                        candidates=candidates or None,
                        global_fallback=not candidates,
                    )
                else:
                    pts = pick_isolated_zone_points(
                        game,
                        target_color,
                        mode=zone_mode,
                        count=stone_count,
                        forbidden=forbidden,
                        rng=random.Random(),
                    )
                changed = spawn_bonus_points(game, pts, target_color)
                if changed:
                    triggered_card = card_id
                    labels = [coord_to_gtp(px, py, game.size) or f"{(px, py)}" for px, py in changed]
                    key = f"card.{card_id}.triggered"
                    fallback = (
                        f"🏜️ 注重实地发动！第 {len(game.moves)} 手实地领先，在边角推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
                        if card_id == "territory_focus"
                        else f"🌌 注重外势发动！第 {len(game.moves)} 手实地落后，在中腹推荐点 {', '.join(labels)} 补下 {len(changed)} 子"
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
                    await record_and_emit_card_trigger(game, send_fn, card_id, on_card_trigger)

    return triggered_card


async def _apply_master_resonance(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    x: int,
    y: int,
    color: str,
    on_card_trigger: OnCardTriggerFn | None,
) -> bool:
    if not rogue_has(game, "master_resonance") or game.two_player:
        return False
    mr_stats = card_level_stats("master_resonance", card_level_for(game, "master_resonance"))
    max_triggers = int(mr_stats["max_triggers"])
    if int(game.rogue_master_resonance_triggers.get(color, 0) or 0) >= max_triggers:
        return False
    top_k = int(mr_stats["top_k"])
    top_snapshot = list(getattr(game, "rogue_pre_move_top_moves", []) or [])[:top_k]
    if not top_snapshot or (x, y) not in top_snapshot:
        return False
    hits = int(game.rogue_master_resonance_hits.get(color, 0) or 0) + 1
    req = int(mr_stats["hits_required"])
    game.rogue_master_resonance_hits[color] = hits
    if hits < req:
        await send_fn(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.master_resonance.hit",
                    f"✨ 妙手共鸣命中推荐前三 ({hits}/{req})",
                    card="master_resonance",
                    hits=hits,
                    required=req,
                ),
            }
        )
        return False

    game.rogue_master_resonance_hits[color] = 0
    radius = int(mr_stats["radius"])
    area = get_square_points(x, y, radius, game.size)
    pts = await pick_recommended_points(
        game, engine, color, 1, candidates=area, global_fallback=False
    )
    changed = spawn_bonus_points(game, pts, color) if pts else []
    if not changed:
        return False
    triggers_done = int(game.rogue_master_resonance_triggers.get(color, 0) or 0) + 1
    game.rogue_master_resonance_triggers[color] = triggers_done
    remaining = max(0, max_triggers - triggers_done)
    pt = coord_to_gtp(changed[0][0], changed[0][1], game.size) or f"{changed[0]}"
    await send_fn(
        {
            "type": "rogue_event",
            "msg": event_text(
                "card.master_resonance.triggered",
                f"✨ 妙手共鸣发动！在局部推荐点 {pt} 补下 1 子（剩余 {remaining} 次）",
                card="master_resonance",
                point=pt,
                remaining=remaining,
            ),
        }
    )
    await record_and_emit_card_trigger(game, send_fn, "master_resonance", on_card_trigger)
    return True


async def apply_player_move_effects(
    game: Any,
    send_fn: SendFn,
    engine: Any | None,
    *,
    x: int,
    y: int,
    color: str,
    captured: int,
    on_card_trigger: OnCardTriggerFn | None = None,
) -> None:
    active_cards = rogue_card_ids(game)
    before = take_snapshot(game) if active_cards else None
    charged_cards: set[str] = set()

    def _track_trigger(card_id: str) -> dict[str, Any] | None:
        if on_card_trigger is None:
            return None
        charged_cards.add(card_id)
        return on_card_trigger(card_id)

    board_effect = apply_player_rogue_board_effects(
        game,
        x=x,
        y=y,
        color=color,
        captured=captured,
        coord_to_gtp=coord_to_gtp,
        gtp_to_coord=gtp_to_coord,
        defer_rec_spawns=True,
    )
    await _emit_events(send_fn, board_effect.messages)
    spawned_from_pending: list[str] = []
    if board_effect.pending_rec_spawns:
        spawned_from_pending = await execute_pending_rec_spawns(
            game, send_fn, engine, board_effect.pending_rec_spawns
        )
    for cid in dict.fromkeys(list(board_effect.triggered_cards) + spawned_from_pending):
        await record_and_emit_card_trigger(game, send_fn, cid, _track_trigger)

    for source_name in board_effect.trap_bonus_sources:
        trap_msg = apply_challenge_trap_bonus(
            game,
            source_name,
            roll_random=random.random,
        )
        if trap_msg:
            await send_fn({"type": "rogue_event", "msg": trap_msg})

    await apply_corner_helper_effect(
        game, send_fn, engine, color=color, on_card_trigger=_track_trigger
    )

    await _apply_master_resonance(
        game, send_fn, engine, x=x, y=y, color=color, on_card_trigger=_track_trigger
    )

    if rogue_has(game, "five_in_row"):
        five_res = apply_rogue_five_in_row(
            game,
            color,
            should_bonus_derivative_fn=challenge_should_bonus_derivative,
            defer_rec_spawns=True,
        )
        await _emit_events(send_fn, five_res.messages)
        if five_res.pending_rec_spawns:
            fired = await execute_pending_rec_spawns(
                game, send_fn, engine, five_res.pending_rec_spawns
            )
            for cid in dict.fromkeys(fired):
                await record_and_emit_card_trigger(game, send_fn, cid, _track_trigger)
        elif five_res.modified:
            await record_and_emit_card_trigger(game, send_fn, "five_in_row", _track_trigger)

    # Permanent last_stand fix: enforce minimum moves AND fair komi winrate + point deficit!
    played_moves = max(0, len(game.moves) - max(0, int(getattr(game, "handicap", 0) or 0)))
    min_moves = max(12, round(20 * game.size / 19))
    if (
        rogue_has(game, "last_stand")
        and not game.rogue_last_stand_done.get(color)
        and played_moves >= min_moves
    ):
        ls_stats = card_level_stats("last_stand", card_level_for(game, "last_stand"))
        fair_wr, fair_lead = (
            await engine.estimate_side_eval(game, color, use_fair_komi=True)
            if engine and engine.ready
            else (0.5, 0.0)
        )
        deficit_req = -round(8.0 * board_scale(game.size), 1)
        if fair_wr < float(ls_stats["threshold"]) and fair_lead <= deficit_req:
            local_area = get_square_points(x, y, 3, game.size)
            rec_pts = await pick_recommended_points(
                game,
                engine,
                color,
                int(ls_stats["spawn_count"]),
                candidates=local_area,
                global_fallback=True,
            )
            last_res = apply_rogue_last_stand(
                game,
                color,
                (x, y),
                forbidden_points=get_player_bonus_forbidden_points(game, color),
                recommended_points=rec_pts,
            )
            await _emit_events(send_fn, last_res.messages)
            if last_res.modified:
                await record_and_emit_card_trigger(game, send_fn, "last_stand", _track_trigger)

    shared_card = await apply_shared_post_move_cards(
        game, send_fn, engine, on_card_trigger=_track_trigger
    )

    if before is not None and not game.two_player:
        async def _measure(cur_game: Any, snap: Any):
            if not engine or not engine.ready:
                return None
            eval_before = await engine.raw_eval(snapshot_game(cur_game, snap))
            eval_after = await engine.raw_eval(cur_game)
            if eval_before is None or eval_after is None:
                return None
            return eval_before, eval_after

        impact_card_id = shared_card or game.rogue_card
        fallback_cb = None if charged_cards else on_card_trigger
        await resolve_card_impact(
            game,
            send_fn,
            before,
            color,
            card_id=impact_card_id,
            forbidden=get_player_bonus_forbidden_points(game, color),
            measure=_measure if (engine and engine.ready) else None,
            on_card_trigger=fallback_cb,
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
