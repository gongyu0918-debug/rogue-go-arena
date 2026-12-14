from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import app.config.gameplay as gameplay_config
from app.domain.coordinates import gtp_to_coord
from app.gameplay.ai_planning import compute_game_visits, is_suspicious_ai_pass
from app.gameplay.move_placement import place_auxiliary_ai_move_on_board

SendFn = Callable[[dict[str, Any]], Awaitable[None]]


async def run_ai_observer_loop(
    game: Any,
    send_fn: SendFn,
    engine: Any,
    analyze_fn: Callable[[Any], Awaitable[dict[str, Any]]] | None = None,
) -> None:
    """AI vs AI study loop driven cleanly by ``katago analysis``."""
    try:
        while not game.game_over and game.ai_observer and engine and engine.ready:
            color = game.current_player
            level = game.ai_level_black if color == "B" else game.ai_level_white
            style = game.ai_style_black if color == "B" else game.ai_style_white
            visits = compute_game_visits(level, len(game.moves), cpu_mode=engine.cpu_only)
            time_limit = 4.0 if len(game.moves) < gameplay_config.OPENING_MOVE_THRESHOLD else 8.0

            await send_fn({"type": "ai_thinking", "active": True, "color": color, "phase": "ai_move"})
            try:
                gtp_move = await engine.choose_move(
                    game,
                    color,
                    visits=visits,
                    time_limit=time_limit,
                    style=style,
                    level=level,
                )
                if is_suspicious_ai_pass(game, gtp_move, color):
                    gtp_move = await engine.choose_move(
                        game,
                        color,
                        visits=visits,
                        time_limit=time_limit,
                        level=level,
                        forbid_pass_early=True,
                    )
            finally:
                await send_fn({"type": "ai_thinking", "active": False, "color": color, "phase": "ai_move"})

            if gtp_move.upper() == "RESIGN":
                winner = "W" if color == "B" else "B"
                game.game_over = True
                game.winner = winner
                await send_fn(
                    {"type": "game_over", "winner": winner, "score": f"{winner}+R", "reason": "resign"}
                )
                break

            coord = None if gtp_move.upper() == "PASS" else gtp_to_coord(gtp_move, game.size)
            placement = place_auxiliary_ai_move_on_board(game, color, gtp_move, coord)
            game.current_player = "W" if color == "B" else "B"
            game.push_history()

            await send_fn({"type": "game_state", **game.to_state()})
            await send_fn(
                {
                    "type": "ai_move",
                    "gtp": gtp_move,
                    "color": color,
                    "x": placement.coord[0] if placement.coord else None,
                    "y": placement.coord[1] if placement.coord else None,
                }
            )
            if analyze_fn is not None and not game.game_over and engine.ready:
                analysis = await analyze_fn(game)
                await send_fn({"type": "analysis", **analysis})

            if game.passed["B"] and game.passed["W"]:
                await send_fn({"type": "ai_thinking", "active": True, "color": game.current_player, "phase": "scoring"})
                try:
                    score_str = await engine.final_score(game)
                finally:
                    await send_fn({"type": "ai_thinking", "active": False, "color": game.current_player, "phase": "scoring"})
                winner = "B" if score_str.startswith("B") else "W" if score_str.startswith("W") else "draw"
                game.game_over = True
                game.winner = winner
                await send_fn(
                    {"type": "game_over", "winner": winner, "score": score_str, "reason": "double_pass"}
                )
                break

            await asyncio.sleep(0.35)
    except asyncio.CancelledError:
        return
