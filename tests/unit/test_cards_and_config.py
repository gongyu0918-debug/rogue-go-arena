from __future__ import annotations

import app.config.gameplay as gameplay_config
from app.data.cards import (
    CHALLENGE_BETA_POOL,
    ROGUE_CARDS,
    TWO_PLAYER_ROGUE_POOL,
    reload_card_catalog,
    rogue_card_summary,
)
from app.gameplay.card_selection import pick_challenge_beta_choices, pick_rogue_choices
from app.gameplay.difficulty import plain_game_setup
from app.gameplay.run_curve import run_stage_setup
from app.services.card_config_service import CardConfigService


def test_forty_rogue_cards_loaded_cleanly() -> None:
    errors = reload_card_catalog()
    assert errors == []
    assert len(ROGUE_CARDS) == 40
    assert len(CHALLENGE_BETA_POOL) >= 20
    assert len(TWO_PLAYER_ROGUE_POOL) >= 10
    for card_id in ROGUE_CARDS:
        summary = rogue_card_summary(card_id)
        assert summary["id"] == card_id
        assert summary["name"]
        assert summary["desc"]


def test_balance_tunables_and_card_config_service() -> None:
    svc = CardConfigService()
    assert svc.reload_live_config() == []
    payload = svc.get_payload()
    assert payload["ok"] is True
    assert "rogue" in payload["config"]["cards"]
    assert "ultimate" not in payload["config"]["cards"]
    editor = gameplay_config.get_balance_editor_payload()
    assert len(editor["tunables"]) >= 90
    assert editor["errors"] == []


def test_card_selection_and_stage_setup() -> None:
    picks = pick_rogue_choices(3)
    assert len(picks) == 3
    assert len(set(picks)) == 3

    challenge_picks = pick_challenge_beta_choices([], 3)
    assert len(challenge_picks) == 3

    plain = plain_game_setup("normal", "B")
    assert plain.player_color == "B"
    stage = run_stage_setup(3, 0.0, size=19)
    assert stage.handicap >= 0
