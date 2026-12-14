from __future__ import annotations

import random
from collections.abc import Awaitable, Callable
from typing import Any

import app.config.gameplay as gameplay_config
from app.domain.coordinates import coord_to_gtp, gtp_to_coord
from app.domain.event_text import event_text
from app.gameplay.ai_planning import (
    choose_tengen_target,
    compute_game_visits,
    gravity_allowed_points,
    is_suspicious_ai_pass,
    lowline_allowed_points,
    plan_rogue_ai_search,
    rogue_forbidden_points,
    sansan_opening_restriction,
    shadow_followup_points,
    tengen_followup_points,
)
from app.gameplay.ai_rally import plan_ai_rally, try_apply_ai_rally
from app.gameplay.card_impact import resolve_card_impact, snapshot_game, take_snapshot
from app.gameplay.challenge_effects import apply_challenge_trap_bonus
from app.gameplay.effect_utils import (
    adjacent8_points,
    adjacent_points,
    get_sansan_points,
    mirror_coord,
    spawn_bonus_points,
)
from app.gameplay.move_placement import place_auxiliary_ai_move_on_board
from app.gameplay.rogue_effects import (
    challenge_zone_points,
    check_lethal_trap_trigger,
    rogue_card_ids,
    rogue_has,
)
from app.gameplay.rogue_service import (
    apply_player_move_effects,
    apply_shared_post_move_cards,
    handle_capture_foul,
)
from app.gameplay.turn_modifiers import (
    get_ai_rogue_forbidden_points,
    get_player_bonus_forbidden_points,
    pick_fog_mask,
    pick_fog_point,
    prepare_player_turn_modifiers,
)

SendFn = Callable[[dict[str, Any]], Awaitable[None]]


async def _noop_sync(_game: Any) -> None:
    return None


async def _refresh_fog(
    game: Any,
    send_fn: SendFn,
    engine: Any,
    rogue_cards: set[str],
    ai_move_count: int,
    color: str,
) -> None:
    if "fog" not in rogue_cards:
        return
    rng = random.Random()
    if ai_move_count < gameplay_config.ROGUE_FOG_AI_MOVES:
        game.rogue_seal_points = challenge_zone_points(game, pick_fog_mask(game.size, rng))
        fog_msg = event_text("card.fog.refresh", "🌫 战争迷雾刷新：3×3 禁区本回合对 AI 禁止落子", card="fog")
    else:
        pts: list[tuple[int, int]] = []
        if (
            gameplay_config.ROGUE_FOG_POST_MASK_POINTS > 0
            and rng.random() < gameplay_config.ROGUE_FOG_POST_BEST_POINT_CHANCE
        ):
            best = await engine.pick_best_point(game, color)
            if best and game.board[best[1]][best[0]] == 0:
                pts.append(best)
        for _ in range(max(0, gameplay_config.ROGUE_FOG_POST_MASK_POINTS - len(pts))):
            pts.extend(pick_fog_point(game, rng))
        seen: set[tuple[int, int]] = set()
        game.rogue_seal_points = [
            pt for pt in pts if not (pt in seen or seen.add(pt))
        ][: gameplay_config.ROGUE_FOG_POST_MASK_POINTS]
        fog_msg = event_text(
            "card.fog.linger",
            f"🌫 战争迷雾残留：本回合随机封锁 {gameplay_config.ROGUE_FOG_POST_MASK_POINTS} 个 AI 禁着点",
            card="fog",
            count=gameplay_config.ROGUE_FOG_POST_MASK_POINTS,
        )
    await send_fn({"type": "game_state", **game.to_state()})
    if game.rogue_seal_points:
        await send_fn({"type": "rogue_event", "msg": fog_msg})


def _apply_slip_if_triggered(
    game: Any,
    color: str,
    rogue_cards: set[str],
    gtp_move: str,
) -> tuple[str, str | None]:
    if "slip" not in rogue_cards or gtp_move.upper() in {"PASS", "RESIGN"}:
        return gtp_move, None
    if random.random() >= gameplay_config.ROGUE_SLIP_CHANCE:
        return gtp_move, None
    orig_coord = gtp_to_coord(gtp_move, game.size)
    if not orig_coord:
        return gtp_move, None
    nearby = [
        (nx, ny)
        for nx, ny in adjacent_points(orig_coord[0], orig_coord[1], game.size)
        if game.board[ny][nx] == 0 and game.is_legal_move(nx, ny, color)
    ]
    if not nearby:
        return gtp_move, None
    sx, sy = random.choice(nearby)
    slipped = coord_to_gtp(sx, sy, game.size)
    if not slipped:
        return gtp_move, None
    msg = event_text(
        "card.slip.slipped",
        f"手滑了触发，AI 原本想下 {gtp_move}，结果滑到 {slipped}",
        card="slip",
        from_point=gtp_move,
        to_point=slipped,
    )
    return slipped, msg


async def _commit_ai_move(
    game: Any,
    send_fn: SendFn,
    engine: Any,
    *,
    color: str,
    card: str | None,
    gtp_move: str,
    rogue_msg: str | None = None,
) -> None:
    if game.game_over:
        return

    if gtp_move.upper() == "RESIGN":
        if rogue_card_ids(game):
            gtp_move = await engine.choose_move(game, color, visits=50, time_limit=2.0)
            if gtp_move.upper() == "RESIGN":
                gtp_move = "pass"
        else:
            game.game_over = True
            game.winner = game.player_color
            await send_fn(
                {"type": "game_over", "winner": game.player_color, "score": None, "reason": "ai_resign"}
            )
            return

    if gtp_move.startswith("?"):
        await send_fn({"type": "error", "message": gtp_move})
        return

    coord: tuple[int, int] | None = None
    captured = 0
    if gtp_move.upper() == "PASS":
        game.moves.append((color, "pass"))
        game.passed[color] = True
        game.ko_point = None
        game.last_captured_points = []
    else:
        coord = gtp_to_coord(gtp_move, game.size)
        if (
            coord is None
            or game.board[coord[1]][coord[0]] != 0
            or game.is_ko(coord[0], coord[1], color)
            or not game.is_legal_move(coord[0], coord[1], color)
        ):
            gtp_move = await engine.choose_move(game, color, visits=120, time_limit=3.0)
            if gtp_move.upper() in {"PASS", "RESIGN"} or gtp_move.startswith("?"):
                gtp_move = "pass"
                coord = None
                game.moves.append((color, "pass"))
                game.passed[color] = True
                game.ko_point = None
                game.last_captured_points = []
            else:
                coord = gtp_to_coord(gtp_move, game.size)

        if coord is not None:
            game.moves.append((color, gtp_move))
            captured = game.place_stone(coord[0], coord[1], color)
            game.passed[color] = False
        else:
            gtp_move = "pass"
            game.moves.append((color, "pass"))
            game.passed[color] = True
            game.ko_point = None
            game.last_captured_points = []

    if coord is not None and rogue_has(game, "sansan_trap") and coord in get_sansan_points(game.size):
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
        random.shuffle(nearby)
        changed = spawn_bonus_points(
            game,
            nearby[: gameplay_config.ROGUE_SANSAN_TRAP_STONES],
            game.player_color,
        )
        if changed:
            pt = coord_to_gtp(coord[0], coord[1], game.size)
            await send_fn(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        "card.sansan_trap.sprung",
                        f"△ 三三陷阱发动，在 {pt} 相邻点反打 {len(changed)} 子",
                        card="sansan_trap",
                        point=pt,
                        count=len(changed),
                    ),
                }
            )
            trap_msg = apply_challenge_trap_bonus(game, "三三陷阱", roll_random=random.random)
            if trap_msg:
                await send_fn({"type": "rogue_event", "msg": trap_msg})

    trap_impact_snap = take_snapshot(game) if not game.two_player and rogue_card_ids(game) else None
    triggered_ai_step_card: str | None = None
    if coord is not None and not game.two_player:
        lethal_res = check_lethal_trap_trigger(game, x=coord[0], y=coord[1], coord_to_gtp=coord_to_gtp)
        for msg in lethal_res.messages:
            await send_fn({"type": "rogue_event", "msg": msg})
        for source_name in lethal_res.trap_bonus_sources:
            trap_msg = apply_challenge_trap_bonus(game, source_name, roll_random=random.random)
            if trap_msg:
                await send_fn({"type": "rogue_event", "msg": trap_msg})
        if lethal_res.modified:
            triggered_ai_step_card = "lethal_trap"

    if (
        not game.game_over
        and rogue_has(game, "no_regret")
        and random.random() < gameplay_config.ROGUE_NO_REGRET_CHANCE
    ):
        bonus = await engine.pick_best_point(game, game.player_color)
        if bonus:
            changed = spawn_bonus_points(game, [bonus], game.player_color)
            if changed:
                pt = coord_to_gtp(bonus[0], bonus[1], game.size)
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.no_regret.gift",
                            f"🚫 永不悔棋发动，AI 落子后在 {pt} 赠送一子",
                            card="no_regret",
                            point=pt,
                        ),
                    }
                )

    if not game.game_over and color == getattr(game, "ai_color", None) and plan_ai_rally(game) is not None:
        await try_apply_ai_rally(
            game,
            send_fn,
            pick_best_point=engine.pick_best_point,
            spawn_bonus_points=spawn_bonus_points,
            sync_board_to_engine=_noop_sync,
            coord_to_gtp=coord_to_gtp,
        )

    await handle_capture_foul(game, send_fn, engine, color, captured)

    game.current_player = game.player_color

    if not game.game_over:
        shared_card = await apply_shared_post_move_cards(game, send_fn, engine)
        if shared_card and triggered_ai_step_card is None:
            triggered_ai_step_card = shared_card

    if (
        trap_impact_snap is not None
        and not game.two_player
        and (game.board != trap_impact_snap.board or float(game.komi) != trap_impact_snap.komi)
    ):
        async def _measure_ai_step(cur_game: Any, snap: Any):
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
            trap_impact_snap,
            game.player_color,
            card_id=triggered_ai_step_card or game.rogue_card,
            forbidden=get_player_bonus_forbidden_points(game, game.player_color),
            measure=_measure_ai_step if (engine and engine.ready) else None,
        )

    prepare_player_turn_modifiers(game)
    game.push_history()
    await send_fn({"type": "game_state", **game.to_state()})

    if game.passed["B"] and game.passed["W"]:
        score_str = await engine.final_score(game)
        winner = "B" if score_str.startswith("B") else "W" if score_str.startswith("W") else "draw"
        game.game_over = True
        game.winner = winner
        await send_fn({"type": "ai_move", "gtp": gtp_move, "color": color, "x": None, "y": None})
        if rogue_msg:
            await send_fn({"type": "rogue_event", "msg": rogue_msg})
        await send_fn({"type": "game_over", "winner": winner, "score": score_str, "reason": "double_pass"})
        return

    await send_fn(
        {
            "type": "ai_move",
            "gtp": gtp_move,
            "color": color,
            "x": coord[0] if coord else None,
            "y": coord[1] if coord else None,
        }
    )
    if rogue_msg:
        await send_fn({"type": "rogue_event", "msg": rogue_msg})

    await run_coach_turn_if_needed(game, send_fn, engine)


async def run_ai_turn(game: Any, send_fn: SendFn, engine: Any) -> None:
    if game.game_over or not engine or not engine.ready:
        return

    color = game.ai_color
    await send_fn({"type": "ai_thinking", "active": True, "color": color, "phase": "ai_move"})
    try:
        await _run_ai_turn_body(game, send_fn, engine)
    finally:
        await send_fn({"type": "ai_thinking", "active": False, "color": color, "phase": "ai_move"})


async def _run_ai_turn_body(game: Any, send_fn: SendFn, engine: Any) -> None:
    color = game.ai_color
    card = game.rogue_card
    rogue_cards = set(rogue_card_ids(game))
    move_count = len(game.moves)
    ai_move_count = sum(1 for mc, _ in game.moves if mc == color)

    if "dice" in rogue_cards and random.random() < gameplay_config.ROGUE_DICE_PASS_CHANCE:
        await _commit_ai_move(
            game,
            send_fn,
            engine,
            color=color,
            card=card,
            gtp_move="pass",
            rogue_msg=event_text("card.dice.pass", "掷骰触发，AI 这手选择虚手", card="dice"),
        )
        return

    if "mirror" in rogue_cards and random.random() < gameplay_config.ROGUE_MIRROR_CHANCE and game.moves:
        last_color, last_gtp = game.moves[-1]
        if last_color == game.player_color and last_gtp.upper() != "PASS":
            coord = gtp_to_coord(last_gtp, game.size)
            if coord:
                mx, my = mirror_coord(coord[0], coord[1], game.size)
                if (
                    game.board[my][mx] == 0
                    and not game.is_ko(mx, my, color)
                    and game.is_legal_move(mx, my, color)
                ):
                    mirror_gtp = coord_to_gtp(mx, my, game.size)
                    if mirror_gtp:
                        await _commit_ai_move(
                            game,
                            send_fn,
                            engine,
                            color=color,
                            card=card,
                            gtp_move=mirror_gtp,
                            rogue_msg=event_text(
                                "card.mirror.copy",
                                f"镜像触发，AI 在对称点 {mirror_gtp} 落子",
                                card="mirror",
                                point=mirror_gtp,
                            ),
                        )
                        return

    if "puppet" in rogue_cards and game.rogue_puppet_target is not None:
        tx, ty = game.rogue_puppet_target
        puppet_gtp = coord_to_gtp(tx, ty, game.size)
        game.rogue_puppet_target = None
        if (
            puppet_gtp
            and game.board[ty][tx] == 0
            and not game.is_ko(tx, ty, color)
            and game.is_legal_move(tx, ty, color)
        ):
            if game.rogue_uses.get("puppet", 0) > 0:
                game.rogue_uses["puppet"] -= 1
            await _commit_ai_move(
                game,
                send_fn,
                engine,
                color=color,
                card=card,
                gtp_move=puppet_gtp,
                rogue_msg=event_text("card.puppet.forced", f"🎭 傀儡术生效，AI 被迫落子于 {puppet_gtp}", card="puppet", point=puppet_gtp),
            )
            await send_fn({"type": "rogue_uses_update", "uses": game.rogue_uses})
            return
        await send_fn(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.puppet.illegal",
                    f"🎭 傀儡术目标 {puppet_gtp or '?'} 当前不合法，AI 改为正常应手",
                    card="puppet",
                    point=puppet_gtp or "?",
                ),
            }
        )

    plan = plan_rogue_ai_search(
        game,
        rogue_cards,
        move_count=move_count,
        ai_move_count=ai_move_count,
        cpu_mode=engine.cpu_only,
    )
    await _refresh_fog(game, send_fn, engine, rogue_cards, ai_move_count, color)

    if "tengen" in rogue_cards:
        target_plan = choose_tengen_target(game, ai_move_count)
        if target_plan:
            tx, ty = target_plan.coord
            if game.board[ty][tx] == 0 and not game.is_ko(tx, ty, color):
                tengen_gtp = coord_to_gtp(tx, ty, game.size)
                if tengen_gtp:
                    await _commit_ai_move(
                        game, send_fn, engine, color=color, card=card, gtp_move=tengen_gtp, rogue_msg=target_plan.message
                    )
                    return
        restriction = tengen_followup_points(game, ai_move_count)
        if restriction:
            mv = await engine.choose_move(
                game, color, visits=plan.visits, time_limit=plan.time_limit, allow_points=restriction.points
            )
            await _commit_ai_move(game, send_fn, engine, color=color, card=card, gtp_move=mv, rogue_msg=restriction.message)
            return

    for card_id, helper in (
        ("gravity", gravity_allowed_points),
        ("lowline", lowline_allowed_points),
        ("sansan", sansan_opening_restriction),
    ):
        if card_id in rogue_cards:
            restriction = helper(game, ai_move_count)
            if restriction:
                if restriction.kind == "allow_only":
                    mv = await engine.choose_move(
                        game, color, visits=plan.visits, time_limit=plan.time_limit, allow_points=restriction.points
                    )
                else:
                    mv = await engine.choose_move(
                        game, color, visits=plan.visits, time_limit=plan.time_limit, avoid_points=restriction.points
                    )
                await _commit_ai_move(game, send_fn, engine, color=color, card=card, gtp_move=mv, rogue_msg=restriction.message)
                return

    if "shadow" in rogue_cards and random.random() < gameplay_config.ROGUE_SHADOW_CHANCE:
        restriction = shadow_followup_points(game, color)
        if restriction:
            mv = await engine.choose_move(
                game, color, visits=plan.visits, time_limit=plan.time_limit, allow_points=restriction.points
            )
            await _commit_ai_move(game, send_fn, engine, color=color, card=card, gtp_move=mv, rogue_msg=restriction.message)
            return

    suboptimal_attempts = (
        ("nerf", gameplay_config.ROGUE_NERF_BACKUP_AI_MOVES, gameplay_config.ROGUE_NERF_BACKUP_CHANCE, 1, 5,
         event_text("card.nerf.misread", "弱化触发，AI 在多个备选点里误选了一手", card="nerf")),
        ("time_press", gameplay_config.ROGUE_TIME_PRESS_BACKUP_AI_MOVES, gameplay_config.ROGUE_TIME_PRESS_BACKUP_CHANCE, 1, 4,
         event_text("card.time_press.rushed", "限时压制触发，AI 仓促落在了备选点上", card="time_press")),
        ("suboptimal", gameplay_config.ROGUE_SUBOPTIMAL_AI_MOVES, None, 2, 5,
         event_text("card.suboptimal.weaker", "次优之选触发，AI 采用了较弱备选点", card="suboptimal")),
    )
    for cid, max_ai_moves, chance, start_idx, end_idx, msg in suboptimal_attempts:
        if cid not in rogue_cards or ai_move_count >= max_ai_moves:
            continue
        if chance is not None and random.random() >= chance:
            continue
        sub_mv = await engine.choose_suboptimal_move(
            game, color, visits=plan.visits, time_limit=plan.time_limit, start_idx=start_idx, end_idx=end_idx
        )
        if sub_mv:
            await _commit_ai_move(game, send_fn, engine, color=color, card=card, gtp_move=sub_mv, rogue_msg=msg)
            return

    forbidden = rogue_forbidden_points(game, rogue_cards, challenge_zone_points)
    style = "balanced" if rogue_cards else game.ai_style
    gtp_move = await engine.choose_move(
        game,
        color,
        visits=plan.visits,
        time_limit=plan.time_limit,
        avoid_points=forbidden or None,
        style=style,
        level=plan.effective_level,
    )
    if is_suspicious_ai_pass(game, gtp_move, color):
        gtp_move = await engine.choose_move(
            game,
            color,
            visits=plan.visits,
            time_limit=plan.time_limit,
            avoid_points=forbidden or None,
            level=plan.effective_level,
            forbid_pass_early=True,
        )

    gtp_move, rogue_msg = _apply_slip_if_triggered(game, color, rogue_cards, gtp_move)
    await _commit_ai_move(game, send_fn, engine, color=color, card=card, gtp_move=gtp_move, rogue_msg=rogue_msg)


async def run_coach_turn_if_needed(game: Any, send_fn: SendFn, engine: Any) -> None:
    if (
        game.game_over
        or game.two_player
        or game.current_player != game.player_color
        or not rogue_has(game, "coach_mode")
        or game.rogue_coach_moves_left <= 0
        or not engine
        or not engine.ready
    ):
        return

    color = game.player_color
    await send_fn({"type": "ai_thinking", "active": True, "color": color, "phase": "coach_move"})
    chain_ai_turn = False
    try:
        forbidden = get_ai_rogue_forbidden_points(game) or None
        visits = max(
            gameplay_config.ROGUE_COACH_VISITS,
            compute_game_visits(game.level, len(game.moves), mode="rogue", cpu_mode=engine.cpu_only),
        )
        time_limit = min(gameplay_config.MAX_MOVE_TIME, 8.0)
        gtp_move = await engine.choose_move(
            game,
            color,
            visits=visits,
            time_limit=time_limit,
            avoid_points=forbidden,
            style=game.ai_style,
        )
        if gtp_move.upper() == "RESIGN":
            gtp_move = "pass"
        coord = gtp_to_coord(gtp_move, game.size)
        if coord and game.is_ko(coord[0], coord[1], color):
            gtp_move = await engine.choose_move(
                game,
                color,
                visits=visits,
                time_limit=3.0,
                avoid_points=forbidden,
            )
            coord = gtp_to_coord(gtp_move, game.size)

        placement = place_auxiliary_ai_move_on_board(game, color, gtp_move, coord)
        coord = placement.coord
        captured = placement.captured
        game.current_player = game.ai_color
        game.rogue_coach_moves_left = max(0, game.rogue_coach_moves_left - 1)

        await handle_capture_foul(game, send_fn, engine, color, captured)
        if coord:
            await apply_player_move_effects(
                game, send_fn, engine, x=coord[0], y=coord[1], color=color, captured=captured
            )

        game.push_history()
        await send_fn(
            {
                "type": "ai_move",
                "gtp": gtp_move,
                "color": color,
                "x": coord[0] if coord else None,
                "y": coord[1] if coord else None,
            }
        )
        await send_fn(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.coach_mode.played",
                    f"🎓 代练上号：强化 AI 接管了一手，剩余 {game.rogue_coach_moves_left} 手",
                    card="coach_mode",
                    left=game.rogue_coach_moves_left,
                ),
            }
        )
        await send_fn({"type": "game_state", **game.to_state()})

        if game.passed["B"] and game.passed["W"]:
            score_str = await engine.final_score(game)
            winner = "B" if score_str.startswith("B") else "W" if score_str.startswith("W") else "draw"
            game.game_over = True
            game.winner = winner
            await send_fn(
                {"type": "game_over", "winner": winner, "score": score_str, "reason": "double_pass"}
            )
            return

        if game.rogue_coach_moves_left == 0 and not game.rogue_coach_bonus_checked:
            game.rogue_coach_bonus_checked = True
            if await engine.estimate_side_winrate(game, color) < gameplay_config.ROGUE_COACH_BONUS_THRESHOLD:
                game.rogue_coach_moves_left += gameplay_config.ROGUE_COACH_BONUS_TURNS
                await send_fn(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.coach_mode.overtime",
                            f"🎓 代练上号追加触发：胜率仍低于 50%，额外再代打 {gameplay_config.ROGUE_COACH_BONUS_TURNS} 手",
                            card="coach_mode",
                            count=gameplay_config.ROGUE_COACH_BONUS_TURNS,
                        ),
                    }
                )

        chain_ai_turn = not game.game_over and engine.ready and game.current_player == game.ai_color
    finally:
        if not chain_ai_turn:
            await send_fn({"type": "ai_thinking", "active": False, "color": color, "phase": "coach_move"})

    if chain_ai_turn:
        await run_ai_turn(game, send_fn, engine)
