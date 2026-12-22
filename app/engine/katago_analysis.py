from __future__ import annotations

import asyncio
import itertools
import json
import random
import subprocess
import sys
import threading
import time
from collections import deque
from collections.abc import Iterable
from concurrent.futures import Future
from pathlib import Path
from typing import Any

from app.domain.coordinates import coord_to_gtp, gtp_to_coord
from app.engine.gpu_info import CachedGpuInfo
from app.engine.paths import (
    UserKataGoPaths,
    find_katago_candidates,
    find_katago_model,
    has_large_model,
    load_idle_timeout_seconds,
    resolve_user_katago_paths,
    save_idle_timeout_seconds,
    write_runtime_analysis_config,
)
from app.engine.windows_job import attach_kill_on_close_job, close_kill_on_close_job
from app.gameplay.ai_planning import choose_ai_style_move, choose_ranked_move, rank_sampling_profile
from app.gameplay.run_curve import board_scale, handicap_points

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
_QUERY_SEQ = itertools.count(1)


def _unique_gtp_points(
    points: Iterable[tuple[int, int]] | None,
    board: list[list[int]],
    size: int,
) -> list[str]:
    if not points:
        return []
    seen: set[tuple[int, int]] = set()
    gtp_moves: list[str] = []
    for x, y in points:
        if not (0 <= x < size and 0 <= y < size) or (x, y) in seen:
            continue
        if board[y][x] != 0:
            continue
        seen.add((x, y))
        gtp = coord_to_gtp(x, y, size)
        if gtp:
            gtp_moves.append(gtp)
    return gtp_moves


def fair_evaluation_komi(game: Any) -> float:
    """Return balanced on-board komi free of card, stage, and difficulty shifts."""
    size = int(getattr(game, "size", 19) or 19)
    rules = getattr(game, "rules", "chinese")
    handicap = max(0, int(getattr(game, "handicap", 0) or 0))
    if handicap >= 2:
        return round((0.5 + handicap_points(handicap) * board_scale(size)) * 2) / 2
    if rules == "japanese":
        return 6.5
    return 7.0


def build_analysis_query(
    game: Any,
    *,
    to_move: str,
    visits: int,
    time_limit: float | None = None,
    include_ownership: bool = False,
    include_policy: bool = False,
    allow_points: Iterable[tuple[int, int]] | None = None,
    avoid_points: Iterable[tuple[int, int]] | None = None,
    komi_override: float | None = None,
    query_id: str | None = None,
) -> dict[str, Any]:
    """Translate ``GoGame`` into a stateless ``katago analysis`` JSON query."""
    size = int(game.size)
    player = "B" if str(to_move).upper() == "B" else "W"
    board = [row[:] for row in game.board]

    avoid_list = list(avoid_points or [])
    initial_player = player
    moves_history: list[list[str]] = []

    ko_point = getattr(game, "ko_point", None)
    last_moves = getattr(game, "moves", None) or []
    reconstructed_ko = False
    player_cv = 1 if player == "B" else 2
    if ko_point is not None:
        kx, ky = int(ko_point[0]), int(ko_point[1])
        ko_cv = int(ko_point[2]) if len(ko_point) > 2 else player_cv
        if ko_cv == player_cv:
            if last_moves:
                last_color, last_gtp = last_moves[-1]
                if (
                    last_color in {"B", "W"}
                    and last_color != player
                    and str(last_gtp).upper() != "PASS"
                    and 0 <= kx < size
                    and 0 <= ky < size
                    and board[ky][kx] == 0
                ):
                    last_coord = gtp_to_coord(last_gtp, size)
                    captured_pts = getattr(game, "last_captured_points", None)
                    if (
                        last_coord is not None
                        and board[last_coord[1]][last_coord[0]] == (1 if last_color == "B" else 2)
                        and (not captured_pts or captured_pts == [(kx, ky)])
                    ):
                        board[last_coord[1]][last_coord[0]] = 0
                        board[ky][kx] = player_cv
                        initial_player = last_color
                        moves_history = [[last_color, str(last_gtp).upper()]]
                        reconstructed_ko = True
            if not reconstructed_ko:
                avoid_list.append((kx, ky))

    initial_stones: list[list[str]] = []
    for y in range(size):
        for x in range(size):
            cell = board[y][x]
            if cell == 0:
                continue
            gtp = coord_to_gtp(x, y, size)
            if gtp:
                initial_stones.append(["B" if cell == 1 else "W", gtp])

    payload: dict[str, Any] = {
        "id": query_id or f"q_{next(_QUERY_SEQ)}",
        "initialStones": initial_stones,
        "initialPlayer": initial_player,
        "moves": moves_history,
        "rules": "japanese" if getattr(game, "rules", "chinese") == "japanese" else "chinese",
        "komi": float(getattr(game, "komi", 7.5)) if komi_override is None else float(komi_override),
        "boardXSize": size,
        "boardYSize": size,
        "maxVisits": max(1, int(visits)),
        "includeOwnership": bool(include_ownership),
        "includePolicy": bool(include_policy),
    }

    avoid_gtp = _unique_gtp_points(avoid_list, game.board, size)
    if avoid_gtp:
        payload["avoidMoves"] = [{"player": player, "moves": avoid_gtp, "untilDepth": 1}]

    allow_gtp = _unique_gtp_points(allow_points, game.board, size)
    if allow_gtp:
        payload["allowMoves"] = [{"player": player, "moves": allow_gtp, "untilDepth": 1}]

    if time_limit is not None and time_limit > 0:
        payload["overrideSettings"] = {"maxTime": float(time_limit)}

    return payload


def empty_analysis_result() -> dict[str, Any]:
    return {
        "winrate": 0.5,
        "score": 0.0,
        "top_moves": [],
        "ownership": [],
        "analysis_ready": False,
    }


def parse_analysis_response(resp: dict[str, Any], size: int) -> dict[str, Any]:
    """Normalize a KataGo analysis JSON response (``reportAnalysisWinratesAs = BLACK``)."""
    root = resp.get("rootInfo")
    if "error" in resp or not isinstance(root, dict):
        return empty_analysis_result()

    black_wr = max(0.0, min(1.0, float(root.get("winrate", 0.5))))
    black_lead = float(root.get("scoreLead", 0.0))

    parsed_moves: list[dict[str, Any]] = []
    for idx, info in enumerate(resp.get("moveInfos", []) or []):
        move_raw = str(info.get("move", "")).strip()
        if not move_raw:
            continue
        if move_raw.lower() == "pass":
            coord_x = None
            coord_y = None
            move_norm = "pass"
        else:
            coord = gtp_to_coord(move_raw, size)
            if coord is None:
                continue
            coord_x, coord_y = coord
            move_norm = move_raw

        parsed_moves.append(
            {
                "move": move_norm,
                "gtp": move_norm,
                "x": coord_x,
                "y": coord_y,
                "winrate": round(max(0.0, min(1.0, float(info.get("winrate", black_wr)))), 4),
                "score": round(float(info.get("scoreLead", black_lead)), 2),
                "visits": int(info.get("visits", 0)),
                "order": int(info.get("order", idx)),
                "prior": round(float(info.get("prior", 0.0)), 4),
                "pv": list(info.get("pv", []) or [])[:8],
            }
        )

    parsed_moves.sort(key=lambda item: (item["order"], -item["visits"]))

    ownership_2d: list[list[float]] = []
    raw_ownership = resp.get("ownership")
    if isinstance(raw_ownership, list) and len(raw_ownership) == size * size:
        for row_idx in range(size):
            start = row_idx * size
            row = [round(float(val), 3) for val in raw_ownership[start : start + size]]
            ownership_2d.append(row)

    return {
        "winrate": round(black_wr, 4),
        "score": round(black_lead, 2),
        "top_moves": parsed_moves[:15],
        "ownership": ownership_2d,
        "analysis_ready": True,
    }


class KataGoAnalysisEngine:
    """Thread-safe subprocess client for ``katago analysis`` JSON-lines I/O."""

    def __init__(self) -> None:
        self.process: subprocess.Popen[str] | None = None
        self.ready = False
        self.current_visits = 800
        self._write_lock = threading.Lock()
        self._pending_lock = threading.Lock()
        self._pending: dict[str, Future[dict[str, Any]]] = {}
        self.stderr_tail: deque[str] = deque(maxlen=80)
        self._stop_event = threading.Event()
        self._stdout_thread: threading.Thread | None = None
        self._stderr_thread: threading.Thread | None = None

    def start(self, katago_exe: str | Path, config_path: str | Path, model_path: str | Path) -> None:
        self.stop()
        self._stop_event.clear()
        self.stderr_tail.clear()
        cmd = [
            str(katago_exe),
            "analysis",
            "-config",
            str(config_path),
            "-model",
            str(model_path),
            "-quit-without-waiting",
        ]
        exe_path = Path(katago_exe)
        exe_cwd = str(exe_path.resolve().parent) if exe_path.exists() else None
        self.process = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=exe_cwd,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            creationflags=_CREATE_NO_WINDOW,
        )
        attach_kill_on_close_job(self.process)
        self._stdout_thread = threading.Thread(target=self._read_stdout_loop, daemon=True)
        self._stderr_thread = threading.Thread(target=self._read_stderr_loop, daemon=True)
        self._stdout_thread.start()
        self._stderr_thread.start()

    def _fail_all_pending(self, exc: BaseException) -> None:
        with self._pending_lock:
            pending = list(self._pending.values())
            self._pending.clear()
        for fut in pending:
            if not fut.done():
                fut.set_exception(exc)

    def _read_stdout_loop(self) -> None:
        proc = self.process
        if proc is None or proc.stdout is None:
            return
        try:
            for line in proc.stdout:
                if self._stop_event.is_set():
                    break
                text = line.strip()
                if not text:
                    continue
                try:
                    data = json.loads(text)
                except json.JSONDecodeError:
                    self.stderr_tail.append(f"[stdout] {text}")
                    continue
                qid = data.get("id")
                if not isinstance(qid, str):
                    continue
                with self._pending_lock:
                    fut = self._pending.pop(qid, None)
                if fut is not None and not fut.done():
                    fut.set_result(data)
        except Exception as exc:
            self._fail_all_pending(exc)
        finally:
            self.ready = False
            self._fail_all_pending(RuntimeError("KataGo analysis stdout closed"))

    def _read_stderr_loop(self) -> None:
        proc = self.process
        if proc is None or proc.stderr is None:
            return
        try:
            for line in proc.stderr:
                if self._stop_event.is_set():
                    break
                text = line.rstrip()
                if text:
                    self.stderr_tail.append(text)
        except Exception:
            pass

    def query_sync(self, payload: dict[str, Any], *, timeout: float = 60.0) -> dict[str, Any]:
        proc = self.process
        if proc is None or proc.poll() is not None or proc.stdin is None:
            raise RuntimeError("KataGo analysis process is not running")

        qid = str(payload.get("id") or f"q_{next(_QUERY_SEQ)}")
        payload = {**payload, "id": qid}
        fut: Future[dict[str, Any]] = Future()
        with self._pending_lock:
            self._pending[qid] = fut

        line = json.dumps(payload, separators=(",", ":")) + "\n"
        try:
            with self._write_lock:
                proc.stdin.write(line)
                proc.stdin.flush()
            return fut.result(timeout=timeout)
        except Exception:
            with self._pending_lock:
                self._pending.pop(qid, None)
            raise

    def terminate_sync(self) -> None:
        with self._pending_lock:
            pending = list(self._pending.values())
            self._pending.clear()
        for fut in pending:
            if not fut.done():
                fut.set_exception(RuntimeError("KataGo engine stopped"))

    def stop(self) -> None:
        self._stop_event.set()
        self.ready = False
        proc = self.process
        self.process = None
        self.terminate_sync()
        if proc is None:
            return
        try:
            if proc.stdin and not proc.stdin.closed:
                proc.stdin.close()
        except Exception:
            pass
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=2)
        except Exception:
            pass
        finally:
            close_kill_on_close_job(proc)

    def probe(self, *, timeout: float = 60.0) -> bool:
        probe_payload = {
            "id": f"__probe_{next(_QUERY_SEQ)}",
            "initialStones": [],
            "initialPlayer": "B",
            "moves": [],
            "rules": "chinese",
            "komi": 7.5,
            "boardXSize": 9,
            "boardYSize": 9,
            "maxVisits": 5,
        }
        resp = self.query_sync(probe_payload, timeout=timeout)
        return isinstance(resp, dict) and "rootInfo" in resp and "error" not in resp


class EngineManager:
    """Lifecycle + high-level async query gateway around ``KataGoAnalysisEngine``."""

    def __init__(
        self,
        repo_root: Path,
        *,
        no_katago: bool = False,
        cpu_only: bool = False,
        gpu_detector: CachedGpuInfo | None = None,
    ) -> None:
        self.repo_root = repo_root
        self.no_katago = no_katago
        self.cpu_only = cpu_only
        self.user_paths: UserKataGoPaths = resolve_user_katago_paths()
        self.gpu_detector = gpu_detector or CachedGpuInfo()
        self.engine = KataGoAnalysisEngine()

        self._lock = threading.RLock()
        self._phase = "disabled" if no_katago else "stopped"
        self._message = "No KataGo mode enabled (--no-katago)" if no_katago else "Engine stopped"
        self._active_backend: str | None = None
        self._active_backend_exe: str | None = None
        self._active_model: str | None = None
        self._last_error: str | None = None
        self._attempts: list[dict[str, Any]] = []
        self._startup_thread: threading.Thread | None = None
        self._idle_timeout_seconds = load_idle_timeout_seconds(self.user_paths.settings_path)
        self._last_activity_at = time.monotonic()

        # Exclusive single-game ownership metadata (preserved for multi-tab safety)
        self.active_game_id: str | None = None
        self.active_game_connection_token: object | None = None
        self.active_game_claimed_at: float = 0.0
        self.active_connection_tokens: set[object] = set()

        self._idle_stop = threading.Event()
        self._idle_thread: threading.Thread | None = None

    @property
    def ready(self) -> bool:
        return bool(self.engine.ready and self._phase == "ready")

    @property
    def idle_timeout_seconds(self) -> float:
        return self._idle_timeout_seconds

    def set_idle_timeout_seconds(self, value: Any) -> float:
        seconds = save_idle_timeout_seconds(self.user_paths.settings_path, value)
        self._idle_timeout_seconds = seconds
        self._touch_activity()
        return seconds

    def _touch_activity(self) -> None:
        self._last_activity_at = time.monotonic()

    def set_visits(self, visits: int) -> None:
        self.engine.current_visits = max(1, int(visits))

    def get_candidates(self) -> list[tuple[str, Path, Path]]:
        return find_katago_candidates(self.repo_root, self.user_paths, cpu_only=self.cpu_only)

    def get_model_path(self) -> Path | None:
        return find_katago_model(self.repo_root, self.user_paths)

    def large_model_exists(self) -> bool:
        return has_large_model(self.repo_root, self.user_paths)

    def start_idle_monitor(self) -> None:
        if self.no_katago or self._idle_thread is not None:
            return
        self._idle_stop.clear()
        self._idle_thread = threading.Thread(target=self._idle_loop, daemon=True)
        self._idle_thread.start()

    def stop_idle_monitor(self) -> None:
        self._idle_stop.set()
        self._idle_thread = None

    def _idle_loop(self) -> None:
        while not self._idle_stop.wait(10.0):
            timeout = self._idle_timeout_seconds
            if timeout <= 0 or not self.ready:
                continue
            idle_for = time.monotonic() - self._last_activity_at
            if idle_for >= timeout:
                self.stop(reason="idle_timeout")

    def start_background(self, reason: str = "startup") -> bool:
        if self.no_katago:
            return False
        with self._lock:
            if self._phase in {"initializing", "ready"} and (
                self._phase == "ready" or (self._startup_thread and self._startup_thread.is_alive())
            ):
                return True
            self._phase = "initializing"
            self._message = f"Starting KataGo analysis engine ({reason})..."
            self._last_error = None
            self._attempts = []
            thread = threading.Thread(target=self._startup_worker, daemon=True)
            self._startup_thread = thread
            thread.start()
            return True

    def _startup_worker(self) -> None:
        model_path = self.get_model_path()
        if model_path is None:
            with self._lock:
                self._phase = "error"
                self._last_error = "No KataGo .bin.gz model file found in katago/"
                self._message = self._last_error
            return

        candidates = self.get_candidates()
        if not candidates:
            with self._lock:
                self._phase = "error"
                self._last_error = "No KataGo binary found for this platform"
                self._message = self._last_error
            return

        for backend, exe_path, cfg_path in candidates:
            if self._phase == "stopped":
                return
            try:
                runtime_cfg = write_runtime_analysis_config(cfg_path, self.user_paths)
                self.engine.start(exe_path, runtime_cfg, model_path)
                if self.engine.probe(timeout=60.0):
                    self.engine.ready = True
                    self._touch_activity()
                    with self._lock:
                        self._phase = "ready"
                        self._active_backend = backend
                        self._active_backend_exe = str(exe_path)
                        self._active_model = model_path.name
                        self._last_error = None
                        self._message = f"KataGo {backend} analysis ready ({model_path.name})"
                        self._attempts.append({"backend": backend, "exe": str(exe_path), "ok": True})
                    return
                raise RuntimeError("KataGo probe failed")
            except Exception as exc:
                self.engine.stop()
                err_msg = str(exc)
                with self._lock:
                    self._attempts.append({"backend": backend, "exe": str(exe_path), "ok": False, "error": err_msg})
                    self._last_error = err_msg

        with self._lock:
            self._phase = "error"
            self._active_backend = None
            self._active_backend_exe = None
            self._active_model = None
            self._message = self._last_error or "All KataGo backends failed to start"

    def stop(self, reason: str = "manual") -> dict[str, Any]:
        with self._lock:
            self._phase = "disabled" if self.no_katago else "stopped"
            self._message = "Engine auto-released on idle" if reason == "idle_timeout" else "Engine stopped"
            self._active_backend = None
            self._active_backend_exe = None
            self._active_model = None
        self.engine.stop()
        return {"ok": True, "reason": reason}

    def restart(self, reason: str = "manual_restart") -> dict[str, Any]:
        if self.no_katago:
            return {"ok": False, "error": "Server started with --no-katago"}
        self.stop(reason="restart")
        started = self.start_background(reason=reason)
        return {"ok": started, "phase": self._phase}

    async def wait_until_ready(self, timeout: float = 120.0) -> bool:
        if self.no_katago:
            return False
        if not self.ready and self._phase not in {"initializing", "ready"}:
            self.start_background("wait_until_ready")
        deadline = time.monotonic() + timeout
        while not self.ready and time.monotonic() < deadline:
            if self._phase not in {"initializing", "ready"}:
                return False
            await asyncio.sleep(0.25)
        return self.ready

    def snapshot(self) -> dict[str, Any]:
        candidates = self.get_candidates()
        model_path = self.get_model_path()
        gpu_name = str(self.gpu_detector.detect().get("name", ""))
        nvidia_detected = "NVIDIA" in gpu_name.upper() or "RTX" in gpu_name.upper() or "GTX" in gpu_name.upper()
        idle_seconds = max(0.0, time.monotonic() - self._last_activity_at) if self.ready else 0.0
        with self._lock:
            return {
                "phase": self._phase,
                "message": self._message,
                "active_backend": self._active_backend,
                "active_backend_exe": self._active_backend_exe,
                "active_model": self._active_model,
                "last_error": self._last_error,
                "attempts": list(self._attempts),
                "candidates": [{"backend": b, "exe": str(p)} for b, p, _ in candidates],
                "initializing": self._phase == "initializing",
                "log_tail": list(self.engine.stderr_tail)[-12:],
                "nvidia_detected": nvidia_detected,
                "idle_timeout_seconds": self._idle_timeout_seconds,
                "idle_seconds": round(idle_seconds, 1),
                "idle_auto_release": self._idle_timeout_seconds > 0,
                "model_name": model_path.name if model_path else None,
            }

    async def _run_query(self, payload: dict[str, Any], *, timeout: float) -> dict[str, Any]:
        self._touch_activity()
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, lambda: self.engine.query_sync(payload, timeout=timeout))

    async def analyze_position(
        self,
        game: Any,
        *,
        color: str | None = None,
        visits: int = 160,
        time_limit: float | None = 2.0,
        include_ownership: bool = True,
        allow_points: Iterable[tuple[int, int]] | None = None,
        avoid_points: Iterable[tuple[int, int]] | None = None,
        komi_override: float | None = None,
        update_last_analysis: bool = True,
    ) -> dict[str, Any]:
        if not self.ready:
            result = empty_analysis_result()
            if update_last_analysis:
                game.last_analysis = dict(result)
            return result
        to_move = color or game.current_player
        payload = build_analysis_query(
            game,
            to_move=to_move,
            visits=visits,
            time_limit=time_limit,
            include_ownership=include_ownership,
            allow_points=allow_points,
            avoid_points=avoid_points,
            komi_override=komi_override,
        )
        timeout = max(30.0, (time_limit or 8.0) + 20.0)
        try:
            resp = await self._run_query(payload, timeout=timeout)
            parsed = parse_analysis_response(resp, int(game.size))
        except Exception:
            parsed = empty_analysis_result()
        if update_last_analysis:
            game.last_analysis = dict(parsed)
        return parsed

    async def choose_move(
        self,
        game: Any,
        color: str,
        *,
        visits: int,
        time_limit: float = 8.0,
        allow_points: Iterable[tuple[int, int]] | None = None,
        avoid_points: Iterable[tuple[int, int]] | None = None,
        style: str = "balanced",
        level: str | None = None,
        forbid_pass_early: bool = False,
    ) -> str:
        if not self.ready:
            return "? engine not ready"
        avoid_list = list(avoid_points or [])
        allow_list = list(allow_points or [])

        # If allow_points was supplied, ensure at least one legal non-ko point remains.
        legal_allowed = [
            (x, y)
            for x, y in allow_list
            if 0 <= x < game.size
            and 0 <= y < game.size
            and game.board[y][x] == 0
            and not game.is_ko(x, y, color)
            and game.is_legal_move(x, y, color)
        ]
        if allow_points is not None and not legal_allowed:
            return "pass"

        search_visits = max(10, int(visits))
        if rank_sampling_profile(level) is not None and allow_points is None and style == "balanced":
            search_visits = max(24, search_visits)

        analysis = await self.analyze_position(
            game,
            color=color,
            visits=search_visits,
            time_limit=time_limit,
            include_ownership=False,
            allow_points=legal_allowed if allow_points is not None else None,
            avoid_points=avoid_list if avoid_list else None,
        )
        if not analysis.get("analysis_ready"):
            return "? analysis failed"

        top_moves = analysis.get("top_moves", [])
        avoid_set = set(avoid_list)
        allow_set = set(legal_allowed) if allow_points is not None else None

        if style != "balanced" and allow_points is None and not avoid_list:
            styled = choose_ai_style_move(game, color, top_moves, style)
            if styled:
                return styled

        if allow_points is None and style == "balanced":
            ranked = choose_ranked_move(
                top_moves,
                level,
                color,
                allow_set=allow_set,
                avoid_set=avoid_set,
                forbid_pass_early=forbid_pass_early,
                board_checker=lambda cx, cy: (
                    game.board[cy][cx] == 0 and not game.is_ko(cx, cy, color) and game.is_legal_move(cx, cy, color)
                ),
            )
            if ranked:
                return ranked

        for cand in top_moves:
            mv = str(cand.get("move") or "")
            if not mv:
                continue
            if mv.lower() == "pass":
                if forbid_pass_early or allow_set is not None:
                    continue
                return "pass"
            coord = gtp_to_coord(mv, game.size)
            if coord is None:
                continue
            cx, cy = coord
            if coord in avoid_set:
                continue
            if allow_set is not None and coord not in allow_set:
                continue
            if game.board[cy][cx] == 0 and not game.is_ko(cx, cy, color) and game.is_legal_move(cx, cy, color):
                return mv

        if legal_allowed:
            rx, ry = random.choice(legal_allowed)
            return coord_to_gtp(rx, ry, game.size) or "pass"
        return "pass"

    async def choose_suboptimal_move(
        self,
        game: Any,
        color: str,
        *,
        visits: int,
        time_limit: float = 3.0,
        start_idx: int = 1,
        end_idx: int = 5,
    ) -> str | None:
        if not self.ready:
            return None
        analysis = await self.analyze_position(
            game,
            color=color,
            visits=max(120, min(int(visits), 2500)),
            time_limit=min(time_limit, 3.0),
            include_ownership=False,
        )
        top = analysis.get("top_moves", [])
        candidates = [
            m for m in top[start_idx:end_idx]
            if m.get("move") and str(m["move"]).lower() != "pass"
        ]
        if not candidates:
            return None
        pick = random.choice(candidates)
        mv = str(pick["move"])
        coord = gtp_to_coord(mv, game.size)
        if coord is None or game.board[coord[1]][coord[0]] != 0 or game.is_ko(coord[0], coord[1], color):
            return None
        return mv

    async def pick_best_points(
        self,
        game: Any,
        color: str,
        count: int = 1,
        *,
        visits: int = 160,
        avoid_points: Iterable[tuple[int, int]] | None = None,
        start_index: int = 0,
    ) -> list[tuple[int, int]]:
        if not self.ready or count <= 0:
            return []
        avoid_set = set(avoid_points or [])
        analysis = await self.analyze_position(
            game,
            color=color,
            visits=max(80, min(int(visits), 800)),
            time_limit=1.5,
            include_ownership=False,
            avoid_points=avoid_set or None,
            update_last_analysis=False,
        )
        picked: list[tuple[int, int]] = []
        seen: set[tuple[int, int]] = set()
        for cand in analysis.get("top_moves", [])[start_index:]:
            mv = str(cand.get("move") or "")
            if not mv or mv.lower() == "pass":
                continue
            coord = gtp_to_coord(mv, game.size)
            if (
                coord
                and coord not in seen
                and coord not in avoid_set
                and game.board[coord[1]][coord[0]] == 0
                and not game.is_ko(coord[0], coord[1], color)
                and game.is_legal_move(coord[0], coord[1], color)
            ):
                picked.append(coord)
                seen.add(coord)
                if len(picked) >= count:
                    break
        return picked

    async def pick_best_point(
        self,
        game: Any,
        color: str,
        *,
        visits: int = 200,
        start_index: int = 0,
    ) -> tuple[int, int] | None:
        pts = await self.pick_best_points(game, color, 1, visits=visits, start_index=start_index)
        return pts[0] if pts else None

    async def pick_best_points_in_area(
        self,
        game: Any,
        color: str,
        allowed_points: list[tuple[int, int]],
        count: int = 1,
        *,
        visits: int = 140,
    ) -> list[tuple[int, int]]:
        legal_allowed = [
            (x, y)
            for x, y in dict.fromkeys(allowed_points)
            if 0 <= x < game.size
            and 0 <= y < game.size
            and game.board[y][x] == 0
            and not game.is_ko(x, y, color)
            and game.is_legal_move(x, y, color)
        ]
        if not legal_allowed or count <= 0:
            return []
        if not self.ready:
            return legal_allowed[:count]
        analysis = await self.analyze_position(
            game,
            color=color,
            visits=max(60, min(int(visits), 800)),
            time_limit=1.2,
            include_ownership=False,
            allow_points=legal_allowed,
            update_last_analysis=False,
        )
        allowed_set = set(legal_allowed)
        picked: list[tuple[int, int]] = []
        seen: set[tuple[int, int]] = set()
        for cand in analysis.get("top_moves", []):
            mv = str(cand.get("move") or "")
            if not mv or mv.lower() == "pass":
                continue
            coord = gtp_to_coord(mv, game.size)
            if (
                coord
                and coord in allowed_set
                and coord not in seen
                and game.board[coord[1]][coord[0]] == 0
                and not game.is_ko(coord[0], coord[1], color)
                and game.is_legal_move(coord[0], coord[1], color)
            ):
                picked.append(coord)
                seen.add(coord)
                if len(picked) >= count:
                    break
        if len(picked) < count:
            for pt in legal_allowed:
                if pt not in seen:
                    picked.append(pt)
                    seen.add(pt)
                    if len(picked) >= count:
                        break
        return picked

    async def pick_best_point_in_area(
        self,
        game: Any,
        color: str,
        allowed_points: list[tuple[int, int]],
        *,
        visits: int = 160,
    ) -> tuple[int, int] | None:
        pts = await self.pick_best_points_in_area(game, color, allowed_points, 1, visits=visits)
        return pts[0] if pts else None

    async def is_move_in_top_k(
        self,
        game_before: Any,
        color: str,
        coord: tuple[int, int],
        *,
        k: int = 3,
        visits: int = 80,
    ) -> bool:
        if not self.ready:
            return False
        pts = await self.pick_best_points(game_before, color, max(1, int(k)), visits=visits)
        return coord in pts

    @staticmethod
    def _estimate_solid_territory_offline(game: Any) -> tuple[float, float]:
        size = int(game.size)
        black = float(game.captures.get("B", 0))
        white = float(game.captures.get("W", 0))
        b_stones = [(x, y) for y in range(size) for x in range(size) if game.board[y][x] == 1]
        w_stones = [(x, y) for y in range(size) for x in range(size) if game.board[y][x] == 2]
        black += len(b_stones) * 0.6
        white += len(w_stones) * 0.6
        for y in range(size):
            for x in range(size):
                if game.board[y][x] != 0:
                    continue
                edge_dist = min(x, y, size - 1 - x, size - 1 - y)
                weight = 1.2 if edge_dist <= 3 else 0.7
                min_b = min((abs(x - sx) + abs(y - sy) for sx, sy in b_stones), default=99)
                min_w = min((abs(x - sx) + abs(y - sy) for sx, sy in w_stones), default=99)
                if min_b <= 4 and min_b + 1 < min_w:
                    black += weight
                elif min_w <= 4 and min_w + 1 < min_b:
                    white += weight
        return black, white

    async def estimate_solid_territory(
        self,
        game: Any,
        *,
        visits: int = 80,
        color: str | None = None,
    ) -> tuple[float, float]:
        """Estimate komi-free solid territory for (Black, White)."""
        if self.ready:
            analysis = await self.analyze_position(
                game,
                color=color or game.current_player,
                visits=max(40, min(int(visits), 400)),
                time_limit=1.5,
                include_ownership=True,
                komi_override=fair_evaluation_komi(game),
                update_last_analysis=False,
            )
            ownership = analysis.get("ownership") or []
            if ownership:
                is_japanese = getattr(game, "rules", "chinese") == "japanese"
                black_solid = float(game.captures.get("B", 0)) if is_japanese else 0.0
                white_solid = float(game.captures.get("W", 0)) if is_japanese else 0.0
                black_all = black_solid
                white_all = white_solid
                for y, row in enumerate(ownership):
                    for x, val in enumerate(row):
                        if is_japanese and game.board[y][x] != 0:
                            continue
                        if val >= 0.45:
                            black_solid += float(val)
                        elif val <= -0.45:
                            white_solid += float(-val)
                        if val > 0:
                            black_all += float(val)
                        elif val < 0:
                            white_all += float(-val)
                if abs(black_solid - white_solid) < 0.05:
                    return black_solid + black_all * 0.05, white_solid + white_all * 0.05
                return black_solid, white_solid
        return self._estimate_solid_territory_offline(game)

    async def estimate_side_eval(
        self,
        game: Any,
        color: str,
        *,
        use_fair_komi: bool = True,
    ) -> tuple[float, float]:
        if not self.ready:
            return 0.5, 0.0
        analysis = await self.analyze_position(
            game,
            color=game.current_player,
            visits=100,
            time_limit=1.0,
            include_ownership=False,
            komi_override=fair_evaluation_komi(game) if use_fair_komi else None,
            update_last_analysis=False,
        )
        black_wr = float(analysis.get("winrate", 0.5))
        black_lead = float(analysis.get("score", 0.0))
        side_wr = max(0.0, min(1.0, black_wr if color == "B" else 1.0 - black_wr))
        side_lead = black_lead if color == "B" else -black_lead
        return side_wr, side_lead

    async def estimate_side_winrate(
        self,
        game: Any,
        color: str,
        *,
        use_fair_komi: bool = True,
    ) -> float:
        wr, _lead = await self.estimate_side_eval(game, color, use_fair_komi=use_fair_komi)
        return wr

    async def raw_eval(self, game: Any) -> tuple[float, float] | None:
        """Return ``(white_win_prob, white_score_lead)`` via a 1-visit network eval."""
        if not self.ready:
            return None
        payload = build_analysis_query(
            game,
            to_move=game.current_player,
            visits=1,
            time_limit=1.5,
            include_ownership=False,
        )
        try:
            resp = await self._run_query(payload, timeout=15.0)
        except Exception:
            return None
        root = resp.get("rootInfo")
        if "error" in resp or not isinstance(root, dict):
            return None
        black_win = float(root.get("winrate", 0.5))
        black_lead = float(root.get("scoreLead", 0.0))
        return (1.0 - black_win, -black_lead)

    async def final_score(self, game: Any) -> str:
        if not self.ready:
            return "?"
        analysis = await self.analyze_position(
            game,
            color=game.current_player,
            visits=200,
            time_limit=3.0,
            include_ownership=False,
        )
        if not analysis.get("analysis_ready"):
            return "?"
        lead = float(analysis.get("score", 0.0))
        if abs(lead) < 0.05:
            return "0"
        return f"B+{lead:.1f}" if lead > 0 else f"W+{-lead:.1f}"
