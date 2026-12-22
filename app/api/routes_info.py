from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Request, Response

import app.config.gameplay as gameplay_config
from app.api.access_urls import get_access_urls
from app.api.container import AppContainer
from app.api.validation import is_loopback_client
from app.domain.sgf import generate_sgf
from app.engine.gpu_info import runtime_gpu_info_payload
from app.version import APP_VERSION, SERVER_REV


def build_info_router(container: AppContainer) -> APIRouter:
    router = APIRouter()

    @router.get("/status")
    async def get_status(request: Request):
        snapshot = container.engine_manager.snapshot()
        candidates = container.engine_manager.get_candidates()
        model_path = container.engine_manager.get_model_path()
        card_payload = container.card_config_service.get_payload()
        active_count = container.active_games.count()
        phase = str(snapshot.get("phase") or "")
        exit_available = bool(
            container.shutdown_callback is not None
            and (active_count > 0 or container.engine_manager.ready or phase in {"initializing", "ready"})
        )
        client_host = request.client.host if request.client else None
        payload = {
            "version": APP_VERSION,
            "server_rev": SERVER_REV,
            "host": container.host,
            "port": container.port,
            "access_urls": get_access_urls(container.host, container.port),
            "katago_ready": container.engine_manager.ready,
            "katago_exe": len(candidates) > 0,
            "katago_model": model_path is not None,
            "katago_model_name": model_path.name if model_path else None,
            "katago_model_loaded": bool(container.engine_manager.ready and snapshot.get("active_model")),
            "no_katago": container.no_katago,
            "cpu_mode": container.cpu_mode,
            "static_ready": (container.static_dir / "dist" / "index.html").exists(),
            "card_config": card_payload.get("source"),
            "card_config_errors": card_payload.get("errors", []),
            "engine_phase": snapshot.get("phase"),
            "engine_message": snapshot.get("message"),
            "engine_backend": snapshot.get("active_backend"),
            "engine_backend_exe": snapshot.get("active_backend_exe"),
            "engine_model": snapshot.get("active_model"),
            "engine_last_error": snapshot.get("last_error"),
            "engine_attempts": snapshot.get("attempts"),
            "engine_candidates": snapshot.get("candidates"),
            "engine_initializing": snapshot.get("initializing"),
            "engine_log_tail": snapshot.get("log_tail"),
            "nvidia_detected": snapshot.get("nvidia_detected"),
            "engine_idle_timeout_seconds": snapshot.get("idle_timeout_seconds"),
            "engine_idle_seconds": snapshot.get("idle_seconds"),
            "engine_idle_auto_release": snapshot.get("idle_auto_release"),
            "active_games_count": active_count,
            "desktop_exit_available": exit_available,
            "features": {"ultimate": False},
        }
        if exit_available and container.ui_exit_token and is_loopback_client(client_host):
            payload["desktop_exit_token"] = container.ui_exit_token
        return payload

    @router.get("/gpu")
    async def get_gpu():
        loop = asyncio.get_running_loop()
        return await runtime_gpu_info_payload(
            detector=container.gpu_info,
            run_in_executor=lambda fn: loop.run_in_executor(None, fn),
            cpu_mode_fn=lambda: container.cpu_mode,
            large_model_fn=container.engine_manager.large_model_exists,
        )

    @router.get("/ranks")
    async def get_ranks():
        ranks = []
        for rank_id, label in gameplay_config.RANK_LABELS.items():
            visits = (
                gameplay_config.STANDARD_AI_VISITS
                if rank_id == gameplay_config.STANDARD_AI_LEVEL
                else gameplay_config.RANK_VISITS.get(rank_id, 0)
            )
            ranks.append({"id": rank_id, "value": rank_id, "label": label, "visits": visits})
        return {"ranks": ranks}

    @router.get("/api/profile")
    async def get_profile():
        return container.player_profile_service.get_profile_payload()

    @router.post("/api/profile/reset")
    async def reset_profile(request: Request):
        host = request.client.host if request.client else None
        if not is_loopback_client(host):
            raise HTTPException(status_code=403, detail="Profile reset is only available from localhost")
        return container.player_profile_service.reset_profile()

    @router.get("/sgf/{game_id}")
    async def export_sgf(game_id: str):
        game = container.active_games.get(game_id, touch=True)
        if not game:
            raise HTTPException(status_code=404, detail="Game not found")
        sgf = generate_sgf(game)
        return Response(
            content=sgf,
            media_type="application/x-go-sgf",
            headers={"Content-Disposition": f'attachment; filename="rogue-go-{game_id}.sgf"'},
        )

    return router
