from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import app.config.gameplay as gameplay_config
from app.domain.event_text import event_text


@dataclass(frozen=True)
class CaptureFoulResult:
    triggered: bool
    message: str | None = None
    beneficiary: str | None = None


def check_capture_foul(game: Any, offender: str, captured: int) -> CaptureFoulResult:
    if captured <= 0 or game.rogue_card != "capture_foul" or offender != game.ai_color:
        return CaptureFoulResult(False)

    progress = game.rogue_capture_foul_progress
    progress[offender] += captured
    threshold = gameplay_config.ROGUE_CAPTURE_FOUL_THRESHOLD
    if progress[offender] < threshold:
        return CaptureFoulResult(False)

    progress[offender] = 0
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
        beneficiary=game.player_color,
    )
