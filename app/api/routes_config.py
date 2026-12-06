from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

import app.config.gameplay as gameplay_config
from app.api.container import AppContainer
from app.api.validation import is_loopback_client


def _require_loopback(request: Request) -> None:
    host = request.client.host if request.client else None
    if not is_loopback_client(host):
        raise HTTPException(status_code=403, detail="Config writes are only available from localhost")


def build_config_router(container: AppContainer) -> APIRouter:
    router = APIRouter()

    @router.get("/api/card-config")
    async def get_card_config():
        return container.card_config_service.get_payload()

    @router.get("/api/card-config/schema")
    async def get_card_config_schema():
        return container.card_config_service.get_schema()

    @router.post("/api/card-config")
    async def save_card_config(request: Request, body: dict[str, Any]):
        _require_loopback(request)
        config_data = body.get("config", body)
        result = container.card_config_service.save_payload(config_data)
        status_code = 200 if result.get("ok") else 400
        return JSONResponse(content=result, status_code=status_code)

    @router.post("/api/card-config/reset")
    async def reset_card_config(request: Request):
        _require_loopback(request)
        result = container.card_config_service.reset_payload()
        status_code = 200 if result.get("ok") else 400
        return JSONResponse(content=result, status_code=status_code)

    @router.get("/api/balance")
    async def get_balance():
        return gameplay_config.get_balance_editor_payload()

    @router.post("/api/balance")
    async def save_balance(request: Request, body: dict[str, Any]):
        _require_loopback(request)
        values = body.get("values", body)
        result = gameplay_config.save_balance_overrides(values)
        status_code = 200 if result.get("ok") else 400
        return JSONResponse(content=result, status_code=status_code)

    @router.post("/api/balance/reset")
    async def reset_balance(request: Request):
        _require_loopback(request)
        result = gameplay_config.reset_balance_overrides()
        status_code = 200 if result.get("ok") else 400
        return JSONResponse(content=result, status_code=status_code)

    return router
