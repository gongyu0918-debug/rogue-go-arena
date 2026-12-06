from __future__ import annotations

import json
from pathlib import Path

import app.config.gameplay as gameplay_config
from app.data.cards import get_rogue_card, reload_card_catalog
from app.domain.coordinates import coord_to_gtp
from app.domain.game_state import GoGame
from app.gameplay.capture_foul import check_capture_foul
from app.gameplay.quickthink_timer import quickthink_active
from app.gameplay.rogue_effects import (
    apply_challenge_rogue_loadout,
    apply_rogue_card_activation,
)
from app.gameplay.rogue_service import _offline_capture_foul_point
from app.gameplay.turn_modifiers import has_methodical_card, prepare_player_turn_modifiers

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_cards_json_and_all_seven_locales_are_in_sync() -> None:
    assert reload_card_catalog() == []
    raw = json.loads((REPO_ROOT / "app" / "data" / "cards.json").read_text(encoding="utf-8"))
    rogue_cards = raw["cards"]["rogue"]
    locales = raw["locales"]
    assert len(rogue_cards) == 40
    assert len(locales) == 7

    for locale in locales:
        locale_data = json.loads(
            (REPO_ROOT / "static" / "locales" / f"{locale}.json").read_text(encoding="utf-8")
        )
        assert "ultimate" not in locale_data.get("cards", {})
        locale_rogue = locale_data["cards"]["rogue"]
        assert set(locale_rogue.keys()) == set(rogue_cards.keys())
        for card_id, card_def in rogue_cards.items():
            entry = locale_rogue[card_id]
            assert entry["name"] == card_def["name"][locale]
            assert entry["desc"] == card_def["desc"][locale]
            assert entry["summary"] == card_def["summary"][locale]


def test_tuning_values_and_removed_dead_constants() -> None:
    raw = json.loads((REPO_ROOT / "app" / "data" / "cards.json").read_text(encoding="utf-8"))
    tuning = raw["tuning"]

    assert gameplay_config.ROGUE_FOG_MASK_RADIUS == 1
    assert tuning["ROGUE_FOG_MASK_RADIUS"]["value"] == 1
    assert gameplay_config.ROGUE_NO_REGRET_CHANCE == 0.08
    assert tuning["ROGUE_NO_REGRET_CHANCE"]["value"] == 0.08

    for dead_key in ("ROGUE_BLACKHOLE_AI_MOVES", "ROGUE_GOLDEN_CORNER_AI_MOVES"):
        assert not hasattr(gameplay_config, dead_key)
        assert dead_key not in gameplay_config.BALANCE_TUNABLES
        assert dead_key not in tuning


def test_komi_relief_shifts_full_seven_points_without_clamp() -> None:
    card_def = get_rogue_card("komi_relief")
    assert card_def is not None

    for initial_komi, expected_komi in ((6.5, -0.5), (-3.5, -10.5)):
        game = GoGame(size=19, komi=initial_komi, player_color="B")
        apply_rogue_card_activation(game, "komi_relief", card_def, coord_to_gtp=coord_to_gtp)
        assert game.komi == expected_komi

        stacked_game = GoGame(size=19, komi=initial_komi, player_color="B")
        stacked_game.challenge_cards = ["dice", "komi_relief"]
        stacked_game.rogue_card = "dice"
        apply_challenge_rogue_loadout(
            stacked_game,
            card_ids_fn=lambda cards: list(dict.fromkeys(cards or [])),
            get_rogue_card_fn=get_rogue_card,
        )
        assert stacked_game.komi == expected_komi


def test_capture_foul_two_player_stacked_and_offline_fallback() -> None:
    tp_game = GoGame(size=9, player_color="B", two_player=True)
    tp_game.rogue_card = "capture_foul"
    result = check_capture_foul(tp_game, "B", gameplay_config.ROGUE_CAPTURE_FOUL_THRESHOLD)
    assert result.triggered is True
    assert result.beneficiary == "W"

    challenge_game = GoGame(size=9, player_color="B", two_player=False)
    challenge_game.challenge_beta = True
    challenge_game.challenge_cards = ["capture_foul", "dice"]
    challenge_game.rogue_card = "dice"
    stacked_result = check_capture_foul(
        challenge_game, "W", gameplay_config.ROGUE_CAPTURE_FOUL_THRESHOLD
    )
    assert stacked_result.triggered is True
    assert stacked_result.beneficiary == "B"

    offline_pt = _offline_capture_foul_point(challenge_game, "B")
    assert offline_pt is not None
    ox, oy = offline_pt
    assert 0 <= ox < challenge_game.size and 0 <= oy < challenge_game.size
    assert challenge_game.board[oy][ox] == 0


def test_stacked_challenge_checks_methodical_and_quickthink() -> None:
    methodical_game = GoGame(size=9, player_color="B")
    methodical_game.challenge_beta = True
    methodical_game.challenge_cards = ["methodical", "dice"]
    methodical_game.rogue_card = "dice"
    assert has_methodical_card(methodical_game) is True
    prepare_player_turn_modifiers(methodical_game)
    assert methodical_game.rogue_methodical_remaining == gameplay_config.ROGUE_METHODICAL_BASE_PLAYS

    qt_game = GoGame(size=9, player_color="B")
    qt_game.challenge_beta = True
    qt_game.challenge_cards = ["quickthink", "dice"]
    qt_game.rogue_card = "dice"
    prepare_player_turn_modifiers(qt_game)
    assert qt_game.rogue_quickthink_stage == 1
    assert quickthink_active(qt_game) is True
