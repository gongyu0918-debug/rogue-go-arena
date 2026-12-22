from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.domain.event_text import event_text
from app.gameplay.card_upgrades import card_level_stats
from app.gameplay.rogue_effects import rogue_has


@dataclass(frozen=True)
class CaptureFoulResult:
    triggered: bool
    message: str | None = None
    beneficiary: str | None = None


def check_capture_foul(
    game: Any,
    offender: str,
    captured: int,
    *,
    threshold: int | None = None,
) -> CaptureFoulResult:
    if captured <= 0 or not rogue_has(game, "capture_foul"):
        return CaptureFoulResult(False)
    if not game.two_player and offender != game.ai_color:
        return CaptureFoulResult(False)

    progress = game.rogue_capture_foul_progress
    progress[offender] += captured
    if threshold is None:
        levels = getattr(game, "rogue_card_levels", None) or {}
        lvl = max(1, int(levels.get("capture_foul", 1) or 1))
        threshold = int(card_level_stats("capture_foul", lvl)["threshold"])
    if progress[offender] < threshold:
        return CaptureFoulResult(False)

    progress[offender] = 0
    beneficiary = ("W" if offender == "B" else "B") if game.two_player else game.player_color
    color_label = "黑棋" if offender == "B" else "白棋"
    return CaptureFoulResult(
        True,
        event_text(
            "card.capture_foul.reached",
            f"🧺 提子犯规触发！{color_label} 提子达到 {threshold} 颗",
            card="capture_foul",
            color=offender,
            count=threshold,
        ),
        beneficiary=beneficiary,
    )
