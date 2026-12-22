from __future__ import annotations

import asyncio
import json
import time
from collections import deque
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

import app.config.gameplay as gameplay_config
from app.api.container import AppContainer
from app.api.validation import (
    VALID_BOARD_SIZES,
    VALID_HANDICAPS,
    board_point_from_data,
    normalize_color,
    normalize_komi,
    normalize_rules,
    payload_int,
)
from app.data.cards import (
    CHALLENGE_BETA_POOL,
    ROGUE_CARDS,
    TWO_PLAYER_ROGUE_POOL,
    get_rogue_card,
    rogue_card_summary,
)
from app.domain.coordinates import coord_to_gtp, gtp_to_coord
from app.domain.event_text import event_text, with_event_keys
from app.domain.game_state import GoGame
from app.domain.handicap import fixed_handicap_points
from app.gameplay.ai_planning import compute_game_visits, strengthen_rank
from app.gameplay.ai_turn import run_ai_turn, run_coach_turn_if_needed
from app.gameplay.card_komi import settle_card_komi
from app.gameplay.card_selection import (
    pick_ai_rogue_card,
    pick_challenge_beta_choices,
    pick_rogue_choices,
)
from app.gameplay.card_upgrades import card_level_stats
from app.gameplay.difficulty import (
    difficulty_ai_level,
    difficulty_points,
    komi_for_ai_points,
    normalize_difficulty,
)
from app.gameplay.observer import run_ai_observer_loop
from app.gameplay.quickthink_timer import arm_quickthink, quickthink_expired
from app.gameplay.ranked_ladder import ranked_game_setup
from app.gameplay.rogue_effects import (
    challenge_remaining,
    challenge_zone_points,
    rogue_has,
)
from app.gameplay.rogue_service import (
    activate_ai_rogue_card,
    activate_rogue_card,
    apply_challenge_loadout,
    apply_player_move_effects,
    card_level_for,
    handle_capture_foul,
    record_and_emit_card_trigger,
)
from app.gameplay.run_curve import board_scale, clamp_stage, run_stage_setup
from app.gameplay.turn_modifiers import (
    get_ai_rogue_forbidden_points,
    has_methodical_card,
    prepare_player_turn_modifiers,
)


def _simple_area_score(game: GoGame) -> str:
    """Tromp-Taylor area count used only when Two Players double-passes with --no-katago."""
    size = game.size
    black_pts = 0
    white_pts = 0
    visited: set[tuple[int, int]] = set()
    for y in range(size):
        for x in range(size):
            cell = game.board[y][x]
            if cell == 1:
                black_pts += 1
            elif cell == 2:
                white_pts += 1
            elif (x, y) not in visited:
                region: list[tuple[int, int]] = []
                borders: set[int] = set()
                queue = deque([(x, y)])
                visited.add((x, y))
                while queue:
                    cx, cy = queue.popleft()
                    region.append((cx, cy))
                    for nx, ny in game.neighbors(cx, cy):
                        nc = game.board[ny][nx]
                        if nc == 0 and (nx, ny) not in visited:
                            visited.add((nx, ny))
                            queue.append((nx, ny))
                        elif nc in (1, 2):
                            borders.add(nc)
                if borders == {1}:
                    black_pts += len(region)
                elif borders == {2}:
                    white_pts += len(region)
    diff = black_pts - (white_pts + float(game.komi))
    if abs(diff) < 0.05:
        return "0"
    return f"B+{diff:.1f}" if diff > 0 else f"W+{-diff:.1f}"


class GameSession:
    """Per-WebSocket session coordinator binding ``GoGame`` actions to ``EngineManager``."""

    def __init__(self, container: AppContainer, websocket: WebSocket, game_id: str) -> None:
        self.container = container
        self.engine = container.engine_manager
        self.websocket = websocket
        self.game_id = game_id
        self.token = object()
        self.game: GoGame | None = None
        self._bg_tasks: set[asyncio.Task[Any]] = set()
        self._observer_task: asyncio.Task[Any] | None = None
        self._send_lock = asyncio.Lock()

    def restore_game(self) -> GoGame | None:
        if self.game is None:
            self.game = self.container.active_games.get(self.game_id, touch=True)
        return self.game

    async def send(self, payload: dict[str, Any]) -> None:
        async with self._send_lock:
            try:
                await self.websocket.send_text(json.dumps(with_event_keys(payload), ensure_ascii=False))
            except Exception:
                pass

    async def send_error(self, message: Any) -> None:
        await self.send({"type": "error", "message": message})

    def _track_task(self, coro: Any) -> asyncio.Task[Any]:
        task = asyncio.create_task(coro)
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)
        return task

    def _cancel_background(self) -> None:
        if self._observer_task and not self._observer_task.done():
            self._observer_task.cancel()
        self._observer_task = None
        for task in list(self._bg_tasks):
            if not task.done():
                task.cancel()
        self._bg_tasks.clear()

    def _claim_engine(self) -> bool:
        self.engine.active_connection_tokens.add(self.token)
        owner_id = self.engine.active_game_id
        owner_token = self.engine.active_game_connection_token
        owner_game = self.container.active_games.get(owner_id) if owner_id else None
        owner_connected = owner_token in self.engine.active_connection_tokens
        if (
            owner_id is None
            or (owner_id == self.game_id and owner_token == self.token)
            or getattr(owner_game, "game_over", False)
            or not owner_connected
            or (owner_game is None and time.time() - self.engine.active_game_claimed_at > 120.0)
        ):
            self.engine.active_game_id = self.game_id
            self.engine.active_game_connection_token = self.token
            self.engine.active_game_claimed_at = time.time()
            return True
        return False

    def release(self) -> None:
        self._cancel_background()
        self.engine.active_connection_tokens.discard(self.token)
        if self.engine.active_game_id == self.game_id and self.engine.active_game_connection_token == self.token:
            self.engine.active_game_id = None
            self.engine.active_game_connection_token = None
            self.engine.active_game_claimed_at = 0.0

    async def _ensure_engine(self, game: GoGame, reason: str) -> bool:
        if game.two_player:
            return True
        if not self._claim_engine():
            await self.send_error(event_text("error.engine.in_use", "另一个窗口正在使用 AI 引擎，请先结束该对局"))
            return False
        if self.engine.ready:
            return True
        snap = self.engine.snapshot()
        await self.send(
            {
                "type": "engine_not_ready",
                "phase": snap.get("phase"),
                "message": snap.get("message") or event_text("engine.starting", "KataGo 正在随游戏启动"),
                "last_error": snap.get("last_error"),
                "log_tail": snap.get("log_tail"),
            }
        )
        ok = await self.engine.wait_until_ready(timeout=120.0)
        if ok:
            return True
        snap = self.engine.snapshot()
        await self.send(
            {
                "type": "engine_not_ready",
                "phase": snap.get("phase"),
                "message": snap.get("message") or "",
                "last_error": snap.get("last_error"),
                "log_tail": snap.get("log_tail"),
            }
        )
        await self.send_error(
            snap.get("message")
            or event_text("engine.not_ready", "KataGo未就绪，请稍候重试，或先使用两人对局模式")
        )
        return False

    async def _do_analysis(self, game: GoGame) -> dict[str, Any]:
        visits = max(80, min(compute_game_visits(game.level, len(game.moves), cpu_mode=self.engine.cpu_only) // 2, 1000))
        return await self.engine.analyze_position(game, visits=visits, time_limit=1.0, include_ownership=True)

    def _on_card_trigger(self, card_id: str) -> dict[str, Any] | None:
        return self.container.player_profile_service.record_card_trigger(card_id)

    def _card_summary_with_progress(self, card_id: str) -> dict[str, Any]:
        summary = dict(rogue_card_summary(card_id))
        prog = self.container.player_profile_service.get_card_progress(card_id)
        summary.update(
            {
                "level": prog["level"],
                "xp": prog["xp"],
                "next_xp": prog["next_xp"],
                "max_level": prog["max_level"],
                "total_triggers": prog["total_triggers"],
            }
        )
        return summary

    async def _finalize_game_over(
        self,
        game: GoGame,
        winner: str,
        score: str | None,
        reason: str,
    ) -> None:
        game.game_over = True
        game.winner = winner
        payload: dict[str, Any] = {
            "type": "game_over",
            "winner": winner,
            "score": score,
            "reason": reason,
        }
        if getattr(game, "ranked_rogue", False) and not getattr(game, "ranked_settled", False):
            game.ranked_settled = True
            if winner == "draw":
                outcome = "draw"
            elif winner == game.player_color:
                outcome = "win"
            else:
                outcome = "loss"
            payload["rank_update"] = self.container.player_profile_service.record_ranked_match(
                outcome,
                card_id=game.rogue_card,
                score=score,
                reason=reason,
                size=game.size,
            )
        if not game.two_player and game.rogue_card:
            prog = self.container.player_profile_service.get_card_progress(game.rogue_card)
            payload["card_progress"] = {
                **prog,
                "match_start_level": int(getattr(game, "rogue_match_start_level", prog["level"]) or 1),
                "match_xp_gained": int(getattr(game, "rogue_match_xp_gained", 0) or 0),
            }
        await self.send(payload)

    def _schedule_bg_analysis(self, game: GoGame) -> None:
        if game.game_over or not self.engine.ready:
            return

        async def _run() -> None:
            result = await self._do_analysis(game)
            if not game.game_over:
                await self.send({"type": "analysis", **result})

        self._track_task(_run())

    async def handle_message(self, data: dict[str, Any]) -> None:
        action = str(data.get("action") or "")
        handlers = {
            "new_game": self.handle_new_game,
            "play": self.handle_play,
            "pass": self.handle_pass,
            "undo": self.handle_undo,
            "score": self.handle_score,
            "resign": self.handle_resign,
            "request_hint": self.handle_request_hint,
            "reconnect": self.handle_reconnect,
            "set_level": self.handle_set_level,
            "time_expired": self.handle_time_expired,
            "load_position": self.handle_load_position,
            "rogue_select_card": self.handle_rogue_select_card,
            "challenge_refresh_offer": self.handle_challenge_refresh_offer,
            "rogue_seal_point": self.handle_rogue_seal_point,
            "rogue_trap_point": self.handle_rogue_trap_point,
            "rogue_use_puppet": self.handle_rogue_use_puppet,
            "rogue_use_twin": self.handle_rogue_use_twin,
            "rogue_use_exchange": self.handle_rogue_use_exchange,
            "rogue_use_coach": self.handle_rogue_use_coach,
            "quickthink_shown": self.handle_quickthink_shown,
        }
        handler = handlers.get(action)
        if handler is not None:
            await handler(data)

    async def handle_new_game(self, data: dict[str, Any]) -> None:
        config_errors = self.container.card_config_service.reload_live_config()
        if config_errors:
            await self.send_error(
                event_text(
                    "error.config.load_failed",
                    "卡牌配置加载失败：" + "；".join(config_errors[:6]),
                    detail="; ".join(config_errors[:6]),
                )
            )
            return

        if data.get("ultimate") or data.get("mode") == "ultimate":
            await self.send_error(event_text("error.setup.ultimate_archived", "大招对战已归档，暂不可用"))
            return

        self._cancel_background()
        size = payload_int(data.get("size", 19), 19)
        komi = normalize_komi(data.get("komi", 7.5))
        handicap = payload_int(data.get("handicap", 0), 0)
        player_color = normalize_color(data.get("player_color", "B"))
        level = str(data.get("level", gameplay_config.STANDARD_AI_LEVEL))
        if level not in gameplay_config.RANK_VISITS and level != gameplay_config.STANDARD_AI_LEVEL:
            level = gameplay_config.STANDARD_AI_LEVEL

        two_player = bool(data.get("two_player", False))
        ai_observer = bool(data.get("ai_observer", False)) and not two_player
        if ai_observer:
            two_player = False
        rogue_enabled = bool(data.get("rogue", False))
        ranked_requested = bool(data.get("ranked", False))
        ai_rogue_enabled = bool(data.get("ai_rogue", False)) and rogue_enabled and not two_player
        challenge_beta = bool(data.get("challenge_beta", False))
        ranked_rogue = bool(
            ranked_requested
            and rogue_enabled
            and not two_player
            and not challenge_beta
            and not ai_observer
        )
        challenge_stage = payload_int(data.get("challenge_stage", 0) or 0, 0)
        raw_challenge_cards = data.get("challenge_cards", [])
        if not isinstance(raw_challenge_cards, (list, tuple)):
            await self.send_error(event_text("error.challenge.invalid_cards", "闯关卡牌设置无效"))
            return
        challenge_cards = [cid for cid in raw_challenge_cards if cid in CHALLENGE_BETA_POOL]
        challenge_limits = data.get("challenge_limits", {}) or {}
        if not isinstance(challenge_limits, dict):
            await self.send_error(event_text("error.challenge.invalid_limits", "闯关次数设置无效"))
            return
        challenge_refreshes = payload_int(data.get("challenge_refreshes", 0) or 0, 0)
        rules = normalize_rules(data.get("rules"))

        if challenge_beta:
            rules = "chinese"
            two_player = False
            ai_observer = False
            rogue_enabled = True
            ai_rogue_enabled = False
            challenge_stage = clamp_stage(challenge_stage)

        if size not in VALID_BOARD_SIZES:
            await self.send_error(event_text("error.setup.invalid_board", "棋盘尺寸无效"))
            return
        if komi is None:
            await self.send_error(event_text("error.setup.invalid_komi", "贴目设置无效"))
            return
        if player_color is None:
            await self.send_error(event_text("error.setup.invalid_color", "执棋颜色无效"))
            return
        if handicap not in VALID_HANDICAPS:
            await self.send_error(event_text("error.setup.invalid_handicap", "让子设置无效"))
            return

        if not two_player:
            probe_dummy = GoGame(size, komi, handicap, player_color, level, False)
            if not await self._ensure_engine(probe_dummy, "game_start"):
                return

        ai_style = str(data.get("ai_style", "balanced"))
        if ai_style not in gameplay_config.AI_STYLE_OPTIONS:
            ai_style = "balanced"

        difficulty = normalize_difficulty(data.get("difficulty"))
        if two_player or ai_observer or ranked_rogue:
            difficulty = None

        ranked_tier_index = 0
        ranked_division = 4
        ranked_extra_komi = 0.0
        stage_points = chosen_points = 0.0
        if ranked_rogue:
            cur_rank = self.container.player_profile_service.get_profile_payload()["rank"]
            ranked_tier_index = int(cur_rank["tier_index"])
            ranked_division = int(cur_rank["division"])
            rsetup = ranked_game_setup(
                ranked_tier_index,
                ranked_division,
                player_color=player_color,
                size=size,
                rules=rules,
            )
            level = str(rsetup["ai_level"])
            komi = float(rsetup["komi"])
            handicap = 0
            ranked_extra_komi = float(rsetup["extra_komi_points"])
            ai_rogue_enabled = bool(rsetup["ai_rogue_enabled"])
        else:
            manual_level = level != gameplay_config.STANDARD_AI_LEVEL
            if not two_player and not ai_observer and not manual_level:
                base_rank = difficulty_ai_level(difficulty) if difficulty else gameplay_config.STANDARD_AI_LEVEL
                if challenge_beta and base_rank != gameplay_config.STANDARD_AI_LEVEL:
                    level = strengthen_rank(base_rank, max(0, challenge_stage - 1) * 2)
                else:
                    level = base_rank

            if challenge_beta:
                run = run_stage_setup(challenge_stage, difficulty_points(difficulty) if difficulty else 0.0, size=size)
                handicap, komi, player_color = run.handicap, run.komi, "W"
                stage_points, chosen_points = run.stage_points, run.difficulty_points
            elif rogue_enabled and not two_player and difficulty:
                custom_setup = manual_level or handicap > 0 or abs(komi - 7.5) > 1e-6
                if not custom_setup:
                    ai_color = "W" if player_color == "B" else "B"
                    chosen_points = round(difficulty_points(difficulty) * board_scale(size) * 2) / 2
                    komi = komi_for_ai_points(chosen_points, ai_color)
                    handicap = 0

        ai_level_black = str(data.get("ai_level_black", level))
        if ai_level_black not in gameplay_config.RANK_VISITS and ai_level_black != gameplay_config.STANDARD_AI_LEVEL:
            ai_level_black = level
        ai_level_white = str(data.get("ai_level_white", level))
        if ai_level_white not in gameplay_config.RANK_VISITS and ai_level_white != gameplay_config.STANDARD_AI_LEVEL:
            ai_level_white = level
        ai_style_black = str(data.get("ai_style_black", ai_style))
        if ai_style_black not in gameplay_config.AI_STYLE_OPTIONS:
            ai_style_black = ai_style
        ai_style_white = str(data.get("ai_style_white", ai_style))
        if ai_style_white not in gameplay_config.AI_STYLE_OPTIONS:
            ai_style_white = ai_style

        game = GoGame(size, komi, handicap, player_color, level, two_player)
        game.ai_observer = ai_observer
        game.difficulty = difficulty
        game.stage_komi_points = stage_points
        game.difficulty_points = chosen_points
        game.rules = rules
        game.ai_style = ai_style
        game.ai_level_black = ai_level_black
        game.ai_level_white = ai_level_white
        game.ai_style_black = ai_style_black
        game.ai_style_white = ai_style_white
        game.rogue_enabled = rogue_enabled
        game.ai_rogue_enabled = ai_rogue_enabled
        game.ranked_rogue = ranked_rogue
        game.ranked_tier_index = ranked_tier_index
        game.ranked_division = ranked_division
        game.ranked_extra_komi = ranked_extra_komi
        game.ranked_settled = False
        game.challenge_beta = challenge_beta
        game.challenge_stage = challenge_stage
        game.challenge_cards = challenge_cards
        game.challenge_refreshes = challenge_refreshes
        game.challenge_limits = {
            "undo": payload_int(challenge_limits.get("undo", 0) or 0, 0),
            "hint": payload_int(challenge_limits.get("hint", 0) or 0, 0),
            "coach": payload_int(challenge_limits.get("coach", 0) or 0, 0),
        }
        game.challenge_usage = {"undo": 0, "hint": 0, "coach": 0}

        if challenge_beta and challenge_cards:
            settle_card_komi(game)

        if handicap > 0:
            for hx, hy in fixed_handicap_points(size, handicap):
                gtp = coord_to_gtp(hx, hy, size)
                if gtp:
                    game.place_stone(hx, hy, "B")
                    game.moves.append(("B", gtp))
            game.current_player = "W"

        self.container.active_games.set(self.game_id, game)
        self.game = game

        if challenge_beta and challenge_cards:
            await apply_challenge_loadout(
                game, self.send, profile_service=self.container.player_profile_service
            )
        game.reset_history()

        await self.send({"type": "game_start", **game.to_state()})

        if rogue_enabled and (two_player or self.engine.ready):
            should_offer = not (challenge_beta and len(challenge_cards) >= max(1, challenge_stage))
            if should_offer:
                if challenge_beta:
                    pool = [cid for cid in CHALLENGE_BETA_POOL if cid not in challenge_cards]
                    choices = pick_challenge_beta_choices(challenge_cards, 3, pool=pool)
                else:
                    pool = TWO_PLAYER_ROGUE_POOL if two_player else None
                    choices = pick_rogue_choices(3, pool=pool)
                game.challenge_offer_cards = choices if challenge_beta else []
                game.rogue_offer_cards = [] if challenge_beta else list(choices)
                await self.send(
                    {
                        "type": "rogue_offer",
                        "cards": [self._card_summary_with_progress(cid) for cid in choices],
                        "challenge_beta": challenge_beta,
                        "challenge_stage": challenge_stage,
                        "refresh_remaining": challenge_refreshes,
                    }
                )
            else:
                if not game.rogue_waiting_seal and not game.rogue_waiting_trap:
                    await self._start_opening_turn(game)
        else:
            await self._start_opening_turn(game)

        self._schedule_bg_analysis(game)

    async def _start_opening_turn(self, game: GoGame) -> None:
        if game.ai_observer and self.engine.ready:
            self._observer_task = asyncio.create_task(
                run_ai_observer_loop(game, self.send, self.engine, self._do_analysis)
            )
        elif not game.two_player and self.engine.ready and game.ai_color == game.current_player:
            await run_ai_turn(
                game,
                self.send,
                self.engine,
                on_card_trigger=self._on_card_trigger,
                on_game_over=self._finalize_game_over,
            )

    async def handle_play(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or game.game_over:
            await self.send_error(event_text("error.game.none", "暂无进行中的对局"))
            return
        if not game.two_player and rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return
        if game.ai_observer:
            await self.send_error(event_text("error.study.no_moves", "AI 学习模式不接受人工落子"))
            return
        if game.rogue_waiting_seal or game.rogue_waiting_trap:
            await self.send_error(event_text("error.card.waiting_target", "请先完成当前卡牌的落点选择"))
            return

        if game.two_player:
            color = game.current_player
        else:
            if not await self._ensure_engine(game, "player_move"):
                return
            if game.current_player != game.player_color:
                await self.send_error(event_text("error.game.not_your_turn", "还没轮到你"))
                return
            color = game.player_color

        if quickthink_expired(game):
            await self.send(
                {"type": "rogue_event", "msg": event_text("card.quickthink.timeout", "⚡ 快速思考超时，自动虚手", card="quickthink")}
            )
            await self.handle_pass({})
            return

        if (
            rogue_has(game, "handicap_quest")
            and not game.two_player
            and game.rogue_handicap_passes < gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES
        ):
            remaining = gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES - game.rogue_handicap_passes
            await self.send_error(
                event_text(
                    "card.handicap_quest.pass_first",
                    f"🏋️ 让子棋任务：还需虚手 {remaining} 次才能落子",
                    card="handicap_quest",
                    count=remaining,
                )
            )
            return

        point = board_point_from_data(data, game.size)
        if point is None:
            await self.send_error(event_text("error.move.off_board", "落点超出棋盘范围"))
            return
        x, y = point
        gtp = coord_to_gtp(x, y, game.size)
        if gtp is None:
            await self.send_error(event_text("error.move.off_board", "落点超出棋盘范围"))
            return
        if game.board[y][x] != 0:
            await self.send_error(event_text("error.move.occupied", "该位置已有棋子"))
            return
        if game.is_ko(x, y, color):
            await self.send_error(event_text("error.move.ko", "打劫禁着：不能立即提回"))
            return
        if not game.two_player and (x, y) in get_ai_rogue_forbidden_points(game):
            await self.send_error(event_text("error.move.ai_card_blocked", "这里已被 AI 的 Rogue 卡限制，当前不能落子"))
            return
        if not game.two_player and rogue_has(game, "puppet") and game.rogue_puppet_target == (x, y):
            await self.send_error(event_text("card.puppet.reserved", "该点已被傀儡术预留给 AI", card="puppet"))
            return

        # Snapshot KataGo's pre-move top 3 moves so master_resonance can verify hits cleanly.
        pre_top: list[tuple[int, int]] = []
        for cand in list((getattr(game, "last_analysis", None) or {}).get("top_moves") or [])[:3]:
            mv_str = str(cand.get("move") or "")
            if mv_str and mv_str.upper() != "PASS":
                pt_coord = gtp_to_coord(mv_str, game.size)
                if pt_coord is not None:
                    pre_top.append(pt_coord)
        game.rogue_pre_move_top_moves = pre_top

        captured = game.place_stone(x, y, color)
        if captured == -1:
            await self.send_error(event_text("error.move.ko", "打劫禁着：不能立即提回"))
            return
        if captured == -2:
            await self.send_error(event_text("error.move.suicide", "这手属于自杀禁着，不能这样下"))
            return

        game.moves.append((color, gtp))
        game.passed[color] = False

        methodical_bonus = False
        methodical_remaining = 0
        if has_methodical_card(game) and not game.two_player:
            if game.rogue_methodical_remaining <= 0:
                game.rogue_methodical_turns[color] += 1
                turns = game.rogue_methodical_turns[color]
                game.rogue_methodical_remaining = (
                    gameplay_config.ROGUE_METHODICAL_BONUS_PLAYS
                    if turns % gameplay_config.ROGUE_METHODICAL_BONUS_INTERVAL == 0
                    else gameplay_config.ROGUE_METHODICAL_BASE_PLAYS
                )
            game.rogue_methodical_remaining = max(0, game.rogue_methodical_remaining - 1)
            methodical_remaining = game.rogue_methodical_remaining
            methodical_bonus = methodical_remaining > 0
            game.current_player = game.player_color if methodical_bonus else game.ai_color
        else:
            game.current_player = "W" if color == "B" else "B"

        await handle_capture_foul(
            game, self.send, self.engine, color, captured, on_card_trigger=self._on_card_trigger
        )
        await apply_player_move_effects(
            game,
            self.send,
            self.engine,
            x=x,
            y=y,
            color=color,
            captured=captured,
            on_card_trigger=self._on_card_trigger,
        )

        quickthink_bonus = False
        if rogue_has(game, "quickthink") and not game.two_player:
            if game.rogue_quickthink_stage == 1:
                game.rogue_quickthink_stage = 2
                game.current_player = game.player_color
                quickthink_bonus = True
            else:
                game.rogue_quickthink_stage = 0

        skip_ai_armed = bool(game.rogue_skip_ai)
        if skip_ai_armed:
            game.rogue_skip_ai = False
            game.current_player = color

        game.push_history()
        await self.send({"type": "game_state", **game.to_state()})

        if skip_ai_armed:
            skip_msgs = {
                "twin": event_text("card.twin.extra", "⚡ 双子星辰！你可以继续落子", card="twin"),
                "exchange": event_text("card.exchange.extra", "🔄 乾坤挪移！你可以继续落子", card="exchange"),
                "handicap_quest": event_text("card.handicap_quest.extra", "🏋️ 奖励回合！你可以继续落子", card="handicap_quest"),
            }
            skip_source = (
                "twin" if rogue_has(game, "twin")
                else "handicap_quest" if rogue_has(game, "handicap_quest")
                else game.rogue_card
            )
            await self.send({"type": "rogue_event", "msg": skip_msgs.get(skip_source, event_text("turn.play_again", "你可以继续落子"))})
        elif methodical_bonus:
            await self.send(
                {
                    "type": "rogue_event",
                    "msg": event_text(
                        "card.methodical.more",
                        f"📏 一板一眼：本回合还可继续落 {methodical_remaining} 子",
                        card="methodical",
                        count=methodical_remaining,
                    ),
                }
            )
        elif not game.two_player and self.engine.ready:
            if quickthink_bonus:
                await self.send(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.quickthink.bonus",
                            f"⚡ 快速思考：{gameplay_config.ROGUE_QUICKTHINK_SECOND_SECONDS:g} 秒追加手已开启",
                            card="quickthink",
                            seconds=gameplay_config.ROGUE_QUICKTHINK_SECOND_SECONDS,
                        ),
                    }
                )
            else:
                await run_ai_turn(
                    game,
                    self.send,
                    self.engine,
                    on_card_trigger=self._on_card_trigger,
                    on_game_over=self._finalize_game_over,
                )

        self._schedule_bg_analysis(game)

    async def handle_quickthink_shown(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game:
            return
        seconds = arm_quickthink(game, str(data.get("key", "")))
        if seconds is not None:
            await self.send({"type": "quickthink_armed", "key": game.rogue_quickthink_armed_key, "seconds": seconds})

    async def handle_pass(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or game.game_over:
            return
        if game.ai_observer:
            await self.send_error(event_text("error.study.no_actions", "AI 学习模式不接受人工操作"))
            return
        if not game.two_player and rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return

        if game.two_player:
            color = game.current_player
        else:
            if game.current_player != game.player_color:
                return
            if not await self._ensure_engine(game, "player_pass"):
                return
            color = game.player_color

        game.moves.append((color, "pass"))
        game.passed[color] = True
        game.ko_point = None
        game.last_captured_points = []
        game.current_player = "W" if color == "B" else "B"
        if rogue_has(game, "quickthink"):
            game.rogue_quickthink_stage = 0
        if has_methodical_card(game):
            game.rogue_methodical_remaining = 0

        if (
            rogue_has(game, "handicap_quest")
            and not game.two_player
            and color == game.player_color
            and not game.rogue_handicap_active
        ):
            game.rogue_handicap_passes += 1
            if game.rogue_handicap_passes >= gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES:
                game.rogue_handicap_active = True
                await self.send(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.handicap_quest.complete",
                            f"🏋️ 让子棋任务完成！现在每 {gameplay_config.ROGUE_HANDICAP_BONUS_INTERVAL} 手可多下一手",
                            card="handicap_quest",
                            interval=gameplay_config.ROGUE_HANDICAP_BONUS_INTERVAL,
                        ),
                    }
                )
            else:
                await self.send(
                    {
                        "type": "rogue_event",
                        "msg": event_text(
                            "card.handicap_quest.passes",
                            f"🏋️ 虚手 {game.rogue_handicap_passes}/{gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES}",
                            card="handicap_quest",
                            done=game.rogue_handicap_passes,
                            required=gameplay_config.ROGUE_HANDICAP_REQUIRED_PASSES,
                        ),
                    }
                )

        game.push_history()
        await self.send({"type": "game_state", **game.to_state()})

        if game.passed["B"] and game.passed["W"]:
            if self.engine.ready:
                await self.send({"type": "ai_thinking", "active": True, "color": game.current_player, "phase": "scoring"})
                try:
                    score_str = await self.engine.final_score(game)
                finally:
                    await self.send({"type": "ai_thinking", "active": False, "color": game.current_player, "phase": "scoring"})
            else:
                score_str = _simple_area_score(game)
            winner = "B" if score_str.startswith("B") else "W" if score_str.startswith("W") else "draw"
            await self._finalize_game_over(game, winner, score_str, "double_pass")
            return

        if not game.two_player and self.engine.ready:
            await run_ai_turn(
                game,
                self.send,
                self.engine,
                on_card_trigger=self._on_card_trigger,
                on_game_over=self._finalize_game_over,
            )
        self._schedule_bg_analysis(game)

    async def handle_undo(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or len(game._history) <= 1:
            return
        if game.ai_observer:
            await self.send_error(event_text("error.study.no_actions", "AI 学习模式不接受人工操作"))
            return
        if not game.two_player and rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return
        if rogue_has(game, "no_regret") or rogue_has(game, "quickthink"):
            await self.send_error(event_text("error.undo.card_disabled", "这张卡会禁用悔棋"))
            return
        if game.challenge_beta and challenge_remaining(game, "undo") <= 0:
            await self.send_error(event_text("error.challenge.no_undos", "测试版闯关：悔棋次数已用完"))
            return
        if not game.two_player and not await self._ensure_engine(game, "undo"):
            return

        undone = (
            game.undo_history(1)
            if game.two_player
            else game.undo_to_player_turn(game.player_color)
        )
        if not undone:
            return
        if game.challenge_beta:
            game.challenge_usage["undo"] += 1
        game.game_over = False
        game.winner = None
        prepare_player_turn_modifiers(game)
        await self.send({"type": "game_state", **game.to_state()})
        if self.engine.ready:
            analysis = await self._do_analysis(game)
            await self.send({"type": "analysis", **analysis})

    async def handle_score(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game:
            return
        if game.ai_observer:
            await self.send_error(event_text("error.study.no_actions", "AI 学习模式不接受人工操作"))
            return
        if game.two_player and not self.engine.ready:
            score_str = _simple_area_score(game)
        else:
            if not game.two_player and not await self._ensure_engine(game, "score"):
                return
            if self.engine.ready:
                await self.send({"type": "ai_thinking", "active": True, "color": game.current_player, "phase": "scoring"})
                try:
                    score_str = await self.engine.final_score(game)
                finally:
                    await self.send({"type": "ai_thinking", "active": False, "color": game.current_player, "phase": "scoring"})
            else:
                score_str = "?"
        if score_str == "?" or score_str[:1] not in {"B", "W", "0"}:
            await self.send_error(event_text("error.engine.score_failed", f"AI 引擎数目失败：{score_str}", detail=score_str))
            return
        winner = "B" if score_str.startswith("B") else "W" if score_str.startswith("W") else "draw"
        await self._finalize_game_over(game, winner, score_str, "score")

    async def handle_resign(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game:
            return
        if game.ai_observer:
            await self.send_error(event_text("error.study.no_actions", "AI 学习模式不接受人工操作"))
            return
        winner = game.ai_color if not game.two_player else ("W" if game.current_player == "B" else "B")
        await self._finalize_game_over(game, winner, None, "resign")

    async def handle_request_hint(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or game.game_over:
            return
        if rogue_has(game, "quickthink"):
            await self.send_error(event_text("card.quickthink.no_hints", "快速思考已禁用推荐点位，请自行判断局面", card="quickthink"))
            return
        if not await self._ensure_engine(game, "request_hint"):
            return
        if not self.engine.ready:
            await self.send_error(event_text("engine.not_ready", "KataGo未就绪，无法提供推荐点"))
            return
        if game.challenge_beta:
            if challenge_remaining(game, "hint") <= 0:
                await self.send_error(event_text("error.challenge.no_hints", "测试版闯关：推荐点次数已用完"))
                return
            game.challenge_usage["hint"] += 1
            await self.send({"type": "game_state", **game.to_state()})
        analysis = await self._do_analysis(game)
        await self.send({"type": "analysis", **analysis})

    async def handle_set_level(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game:
            return
        level = str(data.get("level", gameplay_config.STANDARD_AI_LEVEL))
        game.level = level
        if self.engine.ready:
            mode = "rogue" if (game.rogue_card or game.challenge_cards) else "normal"
            self.engine.set_visits(compute_game_visits(level, len(game.moves), mode=mode, cpu_mode=self.engine.cpu_only))
        await self.send({"type": "level_set", "level": level})

    async def handle_time_expired(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or game.game_over:
            return
        loser = normalize_color(data.get("color", "B")) or "B"
        winner = "W" if loser == "B" else "B"
        await self._finalize_game_over(game, winner, f"{winner}+T", "timeout")

    async def handle_reconnect(self, data: dict[str, Any]) -> None:
        del data
        saved = self.container.active_games.get(self.game_id, touch=True)
        if not saved:
            await self.send({"type": "reconnect_failed"})
            return
        self.game = saved
        await self.send({"type": "reconnected", **saved.to_state()})
        if not saved.game_over and self.engine.ready and (saved.two_player or self._claim_engine()):
            analysis = await self._do_analysis(saved)
            await self.send({"type": "analysis", **analysis})

    async def handle_load_position(self, data: dict[str, Any]) -> None:
        size = payload_int(data.get("size", 19), 19)
        komi = normalize_komi(data.get("komi", 7.5))
        if size not in VALID_BOARD_SIZES:
            await self.send_error(event_text("error.review.invalid_board", "复盘棋盘尺寸无效"))
            return
        if komi is None:
            await self.send_error(event_text("error.review.invalid_komi", "复盘贴目设置无效"))
            return
        moves_list = data.get("moves", [])
        if not isinstance(moves_list, (list, tuple)):
            await self.send_error(event_text("error.review.invalid_record", "复盘棋谱格式无效"))
            return
        validated_moves: list[tuple[str, str]] = []
        for mv in moves_list:
            if not isinstance(mv, (list, tuple)) or len(mv) < 2:
                await self.send_error(event_text("error.review.invalid_move", "复盘棋谱包含无效着手"))
                return
            c = str(mv[0]).upper()
            g = str(mv[1]).upper()
            if c not in {"B", "W"} or (g != "PASS" and gtp_to_coord(g, size) is None):
                await self.send_error(event_text("error.review.invalid_move", "复盘棋谱包含无效着手"))
                return
            validated_moves.append((c, "pass" if g == "PASS" else g))

        temp = GoGame(size, komi, 0, "B", "a3d")
        temp.moves = list(validated_moves)
        try:
            temp.rebuild_board(strict=True)
        except ValueError:
            await self.send_error(event_text("error.review.illegal_move", "复盘棋谱包含非法着手"))
            return

        if not await self._ensure_engine(temp, "load_position"):
            return
        if self.engine.ready:
            result = await self._do_analysis(temp)
            await self.send({"type": "analysis", **result})

    async def handle_rogue_select_card(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game:
            return
        card_id = str(data.get("card_id", ""))
        if card_id not in ROGUE_CARDS:
            return
        if game.challenge_beta:
            if card_id in game.challenge_cards or card_id not in game.challenge_offer_cards:
                return
            game.challenge_cards.append(card_id)
            game.challenge_offer_cards = []
            card_def = get_rogue_card(card_id)
            await apply_challenge_loadout(
                game, self.send, profile_service=self.container.player_profile_service
            )
            settle_card_komi(game)
            seal_req = int(getattr(game, "rogue_seal_required", gameplay_config.ROGUE_SEAL_POINT_COUNT))
            await self.send(
                {
                    "type": "rogue_card_selected",
                    "card_id": card_id,
                    "name": card_def["name"],
                    "icon": card_def["icon"],
                    "waiting_seal": bool(game.rogue_waiting_seal),
                    "waiting_trap": bool(game.rogue_waiting_trap),
                    "rogue_seal_required": seal_req if game.rogue_waiting_seal else 0,
                    **game.to_state(),
                }
            )
        else:
            if game.rogue_card is not None or card_id not in game.rogue_offer_cards:
                await self.send_error(event_text("error.card.offer_expired", "卡牌选择已失效，请使用当前卡牌报价"))
                return
            await activate_rogue_card(
                game,
                self.send,
                card_id,
                profile_service=self.container.player_profile_service,
                on_card_trigger=self._on_card_trigger,
            )
            game.rogue_offer_cards = []

        if game.ai_rogue_enabled and not game.two_player and not game.challenge_beta:
            ai_card_id = pick_ai_rogue_card(exclude=[card_id])
            await activate_ai_rogue_card(game, self.send, ai_card_id)

        game.reset_history()
        if not game.rogue_waiting_seal and not game.rogue_waiting_trap:
            if not game.two_player and not await self._ensure_engine(game, "rogue_select_card"):
                return
            await self._start_opening_turn(game)
            self._schedule_bg_analysis(game)

    async def handle_challenge_refresh_offer(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or not game.challenge_beta:
            return
        if game.challenge_refreshes <= 0:
            await self.send_error(event_text("error.challenge.no_rerolls", "当前测试版闯关没有剩余刷新次数"))
            return
        pool = [cid for cid in CHALLENGE_BETA_POOL if cid not in game.challenge_cards]
        if len(pool) < 3:
            await self.send_error(event_text("error.challenge.reroll_pool", "当前可刷新卡牌不足 3 张", count=3))
            return
        game.challenge_refreshes -= 1
        choices = pick_challenge_beta_choices(game.challenge_cards, 3, pool=pool)
        game.challenge_offer_cards = choices
        await self.send(
            {
                "type": "rogue_offer",
                "cards": [self._card_summary_with_progress(cid) for cid in choices],
                "challenge_beta": True,
                "challenge_stage": game.challenge_stage,
                "refresh_remaining": game.challenge_refreshes,
            }
        )

    async def handle_rogue_seal_point(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or not game.rogue_waiting_seal:
            return
        point = board_point_from_data(data, game.size)
        if point is None:
            await self.send_error(event_text("error.move.target_off_board", "目标点超出棋盘范围"))
            return
        if point not in game.rogue_seal_points:
            game.rogue_seal_points.append(point)
        required = int(getattr(game, "rogue_seal_required", gameplay_config.ROGUE_SEAL_POINT_COUNT))
        await self.send(
            {
                "type": "rogue_seal_update",
                "points": [[px, py] for px, py in game.rogue_seal_points],
                "remaining": max(0, required - len(game.rogue_seal_points)),
                "required": required,
                "selected": len(game.rogue_seal_points),
            }
        )
        if len(game.rogue_seal_points) >= required:
            if game.challenge_beta:
                game.rogue_seal_points = challenge_zone_points(game, game.rogue_seal_points)
            game.rogue_waiting_seal = False
            await record_and_emit_card_trigger(game, self.send, "seal", self._on_card_trigger)
            game.reset_history()
            await self.send({"type": "game_state", **game.to_state()})
            await self.send({"type": "rogue_seal_done"})
            if not game.rogue_waiting_trap:
                if not game.two_player and not await self._ensure_engine(game, "rogue_seal_done"):
                    return
                await self._start_opening_turn(game)
                self._schedule_bg_analysis(game)

    async def handle_rogue_trap_point(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or not game.rogue_waiting_trap:
            return
        point = board_point_from_data(data, game.size)
        if point is None:
            await self.send_error(event_text("error.move.target_off_board", "目标点超出棋盘范围"))
            return
        x, y = point
        if game.board[y][x] != 0:
            gtp = coord_to_gtp(x, y, game.size) or "?"
            await self.send_error(event_text("error.move.occupied_at", f"该位置已有棋子: {gtp}", point=gtp))
            return
        if point in game.rogue_seal_points:
            await self.send_error(
                event_text("error.trap.sealed_point", "该点已被封印禁入，请选择其他空点布置陷阱")
            )
            return
        game.rogue_trap_point = point
        game.rogue_waiting_trap = False
        game.reset_history()
        trap_gtp = coord_to_gtp(x, y, game.size) or f"({x}, {y})"
        await self.send({"type": "game_state", **game.to_state()})
        await self.send({"type": "rogue_trap_done", "point": [x, y]})
        lt_stats = card_level_stats("lethal_trap", card_level_for(game, "lethal_trap"))
        trap_stones = int(lt_stats["stones"])
        trap_area_label = "3×3" if int(lt_stats["trigger_radius"]) >= 1 else "1×1"
        await self.send(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.lethal_trap.armed",
                    f"💀 致命陷阱已埋伏在 {trap_gtp}（踏入 {trap_area_label} 区域时将在周围推荐点生出 {trap_stones} 颗己子）",
                    card="lethal_trap",
                    point=trap_gtp,
                    count=trap_stones,
                    area=trap_area_label,
                ),
            }
        )
        if not game.rogue_waiting_seal:
            if not game.two_player and not await self._ensure_engine(game, "rogue_trap_done"):
                return
            await self._start_opening_turn(game)
            self._schedule_bg_analysis(game)

    async def handle_rogue_use_puppet(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or game.game_over or not self.engine.ready:
            return
        if rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return
        if not rogue_has(game, "puppet") or game.rogue_uses.get("puppet", 0) <= 0:
            await self.send_error(event_text("card.puppet.used_up", "傀儡术已用完", card="puppet"))
            return
        if game.current_player != game.player_color:
            await self.send_error(event_text("error.game.not_your_turn", "还没轮到你"))
            return
        point = board_point_from_data(data, game.size)
        if point is None:
            await self.send_error(event_text("error.move.target_off_board", "目标点超出棋盘范围"))
            return
        x, y = point
        gtp = coord_to_gtp(x, y, game.size)
        if gtp is None or game.board[y][x] != 0:
            await self.send_error(event_text("error.move.occupied_at", f"该位置已有棋子: {gtp or '?'}", point=gtp or "?"))
            return
        game.rogue_puppet_target = (x, y)
        await self.send({"type": "game_state", **game.to_state()})
        await self.send(
            {
                "type": "rogue_event",
                "msg": event_text("card.puppet.armed", f"🎭 傀儡术待命：你先正常落子，随后 AI 会被迫下在 {gtp}", card="puppet", point=gtp),
            }
        )

    async def handle_rogue_use_twin(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or game.game_over:
            return
        if rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return
        if not game.two_player and game.current_player != game.player_color:
            await self.send_error(event_text("error.game.not_your_turn", "还没轮到你"))
            return
        if not rogue_has(game, "twin") or game.rogue_uses.get("twin", 0) <= 0:
            await self.send_error(event_text("card.twin.used_up", "双子星辰已用完", card="twin"))
            return
        if game.rogue_skip_ai:
            await self.send_error(
                event_text("card.twin.already_armed", "⚡ 连击已激活，本手落子后即可连下第二手", card="twin")
            )
            return
        game.rogue_uses["twin"] -= 1
        game.rogue_skip_ai = True
        left = game.rogue_uses.get("twin", 0)
        await record_and_emit_card_trigger(game, self.send, "twin", self._on_card_trigger)
        await self.send(
            {
                "type": "rogue_event",
                "msg": event_text("card.twin.armed", f"⚡ 双子星辰激活！下一手后可连续落子（剩余 {left} 次）", card="twin", left=left),
            }
        )
        await self.send({"type": "rogue_uses_update", "uses": game.rogue_uses})
        await self.send({"type": "game_state", **game.to_state()})

    async def handle_rogue_use_exchange(self, data: dict[str, Any]) -> None:
        game = self.restore_game()
        if not game or game.game_over:
            return
        if rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.busy", "代练上号接管中，请等待强化 AI 完成代打", card="coach_mode"))
            return
        if not rogue_has(game, "exchange") or game.rogue_uses.get("exchange", 0) <= 0:
            await self.send_error(event_text("card.exchange.used_up", "乾坤挪移已用完", card="exchange"))
            return
        if not game.two_player and game.current_player != game.player_color:
            await self.send_error(event_text("error.game.not_your_turn", "还没轮到你"))
            return
        from_pt = board_point_from_data({"x": data.get("from_x"), "y": data.get("from_y")}, game.size)
        to_pt = board_point_from_data({"x": data.get("to_x"), "y": data.get("to_y")}, game.size)
        if from_pt is None or to_pt is None:
            await self.send_error(event_text("card.exchange.pick", "请选择对方棋子和目标空点", card="exchange"))
            return
        fx, fy = from_pt
        tx, ty = to_pt
        actor_color = game.current_player if game.two_player else game.player_color
        opp_color = "W" if actor_color == "B" else "B"
        opp_val = 2 if actor_color == "B" else 1
        actor_val = 3 - opp_val
        if game.board[fy][fx] != opp_val:
            await self.send_error(event_text("card.exchange.enemy_only", "乾坤挪移只能移动对方棋子", card="exchange"))
            return
        if game.board[ty][tx] != 0:
            await self.send_error(event_text("card.exchange.empty_target", "目标位置必须是空点", card="exchange"))
            return

        board_before = [row[:] for row in game.board]
        captures_before = dict(game.captures)
        ko_before = game.ko_point
        captured_pts_before = list(game.last_captured_points)

        game.board[fy][fx] = 0
        game.board[ty][tx] = opp_val
        captured_pts: list[tuple[int, int]] = []
        for nx, ny in game.neighbors(tx, ty):
            if game.board[ny][nx] == actor_val:
                grp = game.get_group(nx, ny)
                if grp and not game.has_liberty(grp):
                    for gx, gy in grp:
                        game.board[gy][gx] = 0
                        captured_pts.append((gx, gy))
                    game.captures[opp_color] = game.captures.get(opp_color, 0) + len(grp)

        moved_group = game.get_group(tx, ty)
        if not moved_group or not game.has_liberty(moved_group):
            game.board = board_before
            game.captures = captures_before
            game.ko_point = ko_before
            game.last_captured_points = captured_pts_before
            await self.send_error(
                event_text("card.exchange.illegal_target", "目标点无气，无法挪到那里", card="exchange")
            )
            return

        game.ko_point = None
        game.last_captured_points = captured_pts
        game.rogue_uses["exchange"] -= 1
        await record_and_emit_card_trigger(game, self.send, "exchange", self._on_card_trigger)
        game.push_history()
        from_gtp = coord_to_gtp(fx, fy, game.size)
        to_gtp = coord_to_gtp(tx, ty, game.size)
        await self.send({"type": "game_state", **game.to_state()})
        await self.send(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.exchange.moved",
                    f"🔄 乾坤挪移：已将对方 {from_gtp} 的棋子摆动到 {to_gtp}",
                    card="exchange",
                    from_point=from_gtp,
                    to_point=to_gtp,
                ),
            }
        )
        await self.send({"type": "rogue_uses_update", "uses": game.rogue_uses})
        self._schedule_bg_analysis(game)

    async def handle_rogue_use_coach(self, data: dict[str, Any]) -> None:
        del data
        game = self.restore_game()
        if not game or game.game_over:
            return
        if not await self._ensure_engine(game, "coach_mode"):
            return
        if rogue_has(game, "coach_mode") and game.rogue_coach_moves_left > 0:
            await self.send_error(event_text("card.coach_mode.already", "代练上号已经在接管中", card="coach_mode"))
            return
        if not rogue_has(game, "coach_mode") or game.rogue_uses.get("coach_mode", 0) <= 0:
            await self.send_error(event_text("card.coach_mode.used_up", "代练上号已经用完了", card="coach_mode"))
            return
        if game.challenge_beta:
            if challenge_remaining(game, "coach") <= 0:
                await self.send_error(event_text("error.challenge.no_coach", "测试版闯关：代下次数已用完"))
                return
            game.challenge_usage["coach"] += 1
        if game.current_player != game.player_color:
            await self.send_error(event_text("error.game.not_your_turn", "还没轮到你"))
            return
        coach_stats = card_level_stats("coach_mode", card_level_for(game, "coach_mode"))
        base_turns = int(coach_stats["base_turns"])
        game.rogue_uses["coach_mode"] -= 1
        game.rogue_coach_moves_left = base_turns
        game.rogue_coach_bonus_checked = False
        await record_and_emit_card_trigger(game, self.send, "coach_mode", self._on_card_trigger)
        await self.send(
            {
                "type": "rogue_event",
                "msg": event_text(
                    "card.coach_mode.start",
                    f"🎓 代练上号启动：接下来 {base_turns} 手将由更强 AI 代打",
                    card="coach_mode",
                    count=base_turns,
                ),
            }
        )
        await self.send({"type": "rogue_uses_update", "uses": game.rogue_uses})
        await self.send({"type": "game_state", **game.to_state()})
        await run_coach_turn_if_needed(
            game,
            self.send,
            self.engine,
            on_card_trigger=self._on_card_trigger,
            on_game_over=self._finalize_game_over,
        )
        self._schedule_bg_analysis(game)


def build_ws_router(container: AppContainer) -> APIRouter:
    router = APIRouter()

    @router.websocket("/ws/{game_id}")
    async def websocket_endpoint(websocket: WebSocket, game_id: str) -> None:
        await websocket.accept()
        session = GameSession(container, websocket, game_id)
        try:
            while True:
                raw = await websocket.receive_text()
                try:
                    data = json.loads(raw)
                except json.JSONDecodeError:
                    await session.send_error(event_text("error.ws.invalid_json", "消息格式无效"))
                    continue
                if isinstance(data, dict):
                    await session.handle_message(data)
        except WebSocketDisconnect:
            pass
        finally:
            session.release()

    return router
