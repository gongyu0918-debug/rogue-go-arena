from __future__ import annotations

import asyncio
import secrets
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.api.container import AppContainer
from app.api.validation import is_loopback_client

CONTROL_TOKEN_HEADER = "x-rogue-go-control-token"
UI_EXIT_TOKEN_HEADER = "x-rogue-go-ui-exit-token"


def _check_control_auth(request: Request, container: AppContainer, *, allow_ui_token: bool = False) -> None:
    client_host = request.client.host if request.client else None
    if not is_loopback_client(client_host):
        raise HTTPException(status_code=403, detail="Control actions are only available from localhost")
    if container.control_token:
        req_ctrl = request.headers.get(CONTROL_TOKEN_HEADER, "")
        if secrets.compare_digest(req_ctrl, container.control_token):
            return
    elif not allow_ui_token:
        return
    if allow_ui_token and container.ui_exit_token:
        req_ui = request.headers.get(UI_EXIT_TOKEN_HEADER, "")
        if secrets.compare_digest(req_ui, container.ui_exit_token):
            return
    if container.control_token or allow_ui_token:
        raise HTTPException(status_code=403, detail="Unauthorized control token")


def build_control_router(container: AppContainer) -> APIRouter:
    router = APIRouter()

    @router.post("/stop_katago")
    async def stop_katago(request: Request):
        _check_control_auth(request, container, allow_ui_token=True)
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, lambda: container.engine_manager.stop("manual"))

    @router.post("/restart_katago")
    async def restart_katago(request: Request):
        _check_control_auth(request, container, allow_ui_token=True)
        return container.engine_manager.restart("manual_restart")

    @router.post("/shutdown")
    async def shutdown_server(request: Request):
        _check_control_auth(request, container, allow_ui_token=False)
        if container.shutdown_callback is None:
            return {"ok": False, "error": "Shutdown callback not configured"}
        return container.shutdown_callback()

    @router.post("/desktop_exit")
    async def desktop_exit(request: Request):
        _check_control_auth(request, container, allow_ui_token=True)
        loop = asyncio.get_running_loop()
        engine_res = await loop.run_in_executor(None, lambda: container.engine_manager.stop("desktop_exit"))
        shutdown_res = container.shutdown_callback() if container.shutdown_callback else {"ok": False}
        return {
            "ok": bool(shutdown_res.get("ok")),
            "action": "desktop_exit",
            "engine": engine_res,
            "shutdown": shutdown_res,
        }

    @router.get("/engine_idle_timeout")
    async def get_engine_idle_timeout():
        seconds = container.engine_manager.idle_timeout_seconds
        return {"ok": True, "seconds": seconds, "enabled": seconds > 0}

    @router.post("/engine_idle_timeout")
    async def set_engine_idle_timeout(request: Request, payload: dict[str, Any]):
        _check_control_auth(request, container, allow_ui_token=True)
        seconds = container.engine_manager.set_idle_timeout_seconds(payload.get("seconds"))
        return {"ok": True, "seconds": seconds, "enabled": seconds > 0}

    return router
