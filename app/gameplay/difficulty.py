"""Difficulty presets mapped to real AI ranks + gentle komi nudges."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import app.config.gameplay as gameplay_config

DIFFICULTIES = ("beginner", "easy", "normal", "hard", "master")
DEFAULT_DIFFICULTY = "normal"
BASE_KOMI = 7.5
HANDICAP_KOMI = 0.5

DIFFICULTY_AI_LEVELS: dict[str, str] = {
    "beginner": "16k",
    "easy": "14k",
    "normal": "10k",
    "hard": "6k",
    "master": "3k",
}


def normalize_difficulty(value: Any) -> str | None:
    """A known difficulty id, or None when the client did not pick one."""
    text = str(value).strip().lower() if value is not None else ""
    return text if text in DIFFICULTIES else None


def difficulty_ai_level(difficulty: str | None) -> str:
    """Return the matched AI rank preset for a difficulty (or standard AI)."""
    norm = normalize_difficulty(difficulty)
    if norm and norm in DIFFICULTY_AI_LEVELS:
        return DIFFICULTY_AI_LEVELS[norm]
    return gameplay_config.STANDARD_AI_LEVEL


def difficulty_points(difficulty: str) -> float:
    """Points the difficulty hands the AI in card games (negative helps the player)."""
    return float(getattr(gameplay_config, f"DIFFICULTY_{difficulty.upper()}_POINTS"))


def plain_handicap_stones(difficulty: str) -> int:
    return int(getattr(gameplay_config, f"DIFFICULTY_{difficulty.upper()}_STONES"))


def komi_for_ai_points(points_for_ai: float, ai_color: str, base: float = BASE_KOMI) -> float:
    """Komi is White's bonus, so points for the AI raise it when the AI is White."""
    return base + points_for_ai if ai_color == "W" else base - points_for_ai


@dataclass(frozen=True)
class PlainSetup:
    handicap: int
    komi: float
    player_color: str


def plain_game_setup(difficulty: str, player_color: str) -> PlainSetup:
    """Handicap stones for the player; with stones the player takes Black, as in Go."""
    stones = plain_handicap_stones(difficulty)
    if stones >= 2:
        return PlainSetup(handicap=stones, komi=HANDICAP_KOMI, player_color="B")
    return PlainSetup(handicap=0, komi=BASE_KOMI, player_color=player_color)
