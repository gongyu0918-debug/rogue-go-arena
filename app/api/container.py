from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.api.game_store import ActiveGameStore
from app.engine.gpu_info import CachedGpuInfo
from app.engine.katago_analysis import EngineManager
from app.services.card_config_service import CardConfigService
from app.services.player_profile import PlayerProfileService


@dataclass
class AppContainer:
    repo_root: Path
    host: str = "127.0.0.1"
    port: int = 8000
    no_katago: bool = False
    cpu_mode: bool = False
    control_token: str | None = None
    ui_exit_token: str | None = field(default_factory=lambda: secrets.token_urlsafe(24))
    shutdown_callback: Callable[[], dict[str, Any]] | None = None

    def __post_init__(self) -> None:
        self.static_dir = self.repo_root / "static"
        self.active_games = ActiveGameStore()
        self.gpu_info = CachedGpuInfo()
        self.card_config_service = CardConfigService()
        self.player_profile_service = PlayerProfileService()
        self.engine_manager = EngineManager(
            self.repo_root,
            no_katago=self.no_katago,
            cpu_only=self.cpu_mode,
            gpu_detector=self.gpu_info,
        )
