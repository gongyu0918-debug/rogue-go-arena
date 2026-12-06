from __future__ import annotations

from typing import Any

import app.config.gameplay as gameplay_config
from app.data.cards import (
    get_card_config_editor_payload,
    get_gameplay_tuning_specs,
    get_gameplay_tuning_values,
    reload_card_catalog,
    reset_card_config,
    save_card_config,
)


class CardConfigService:
    """Loads, validates, and updates card/balance configuration without global patching."""

    def reload_live_config(self) -> list[str]:
        errors = reload_card_catalog()
        if errors:
            return errors
        return gameplay_config.apply_balance_values(
            get_gameplay_tuning_values(),
            get_gameplay_tuning_specs(),
        )

    def get_payload(self) -> dict[str, Any]:
        return get_card_config_editor_payload()

    def get_schema(self) -> dict[str, Any]:
        return get_card_config_editor_payload().get("schema", {})

    def save_payload(self, config: Any) -> dict[str, Any]:
        return save_card_config(config, apply=False)

    def reset_payload(self) -> dict[str, Any]:
        return reset_card_config(apply=False)
