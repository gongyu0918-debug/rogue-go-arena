from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.container import AppContainer
from app.api.routes_config import build_config_router
from app.api.routes_control import build_control_router
from app.api.routes_info import build_info_router
from app.api.routes_pages import build_pages_router
from app.api.ws import build_ws_router
from app.version import APP_VERSION


def create_app(container: AppContainer) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        container.card_config_service.reload_live_config()
        if not container.no_katago:
            container.engine_manager.start_background("server_startup")
            container.engine_manager.start_idle_monitor()
        try:
            yield
        finally:
            container.engine_manager.stop_idle_monitor()
            container.engine_manager.stop("server_shutdown")

    app = FastAPI(title="Rogue Go Arena", version=APP_VERSION, lifespan=lifespan)
    app.state.container = container

    if container.static_dir.exists():
        app.mount("/static", StaticFiles(directory=str(container.static_dir)), name="static")

    app.include_router(build_pages_router(container))
    app.include_router(build_info_router(container))
    app.include_router(build_config_router(container))
    app.include_router(build_control_router(container))
    app.include_router(build_ws_router(container))
    return app
