"""8-tier × 4-division Rogue Ranked Ladder (Bronze IV → Challenger I)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.gameplay.run_curve import board_scale

DIVISIONS = (4, 3, 2, 1)  # IV, III, II, I
DIVISION_ROMAN = {4: "IV", 3: "III", 2: "II", 1: "I"}
MAX_LINEAR_INDEX = 31  # 8 tiers * 4 divisions - 1
PROMOTION_LP = 100
DEMOTION_LANDING_LP = 75


@dataclass(frozen=True)
class TierDefinition:
    tier_id: str
    ai_levels: tuple[str, str, str, str]  # IV, III, II, I
    extra_komi: tuple[float, float, float, float]  # IV, III, II, I (for 19x19)
    ai_rogue: bool
    loss_lp: int
    phase: int  # 1 = rank-only, 2 = rank + komi, 3 = rank + komi + AI rogue card


TIERS: tuple[TierDefinition, ...] = (
    TierDefinition("bronze", ("18k", "17k", "16k", "15k"), (0.0, 0.0, 0.0, 0.0), False, 22, 1),
    TierDefinition("silver", ("14k", "13k", "12k", "11k"), (0.0, 0.0, 0.0, 0.0), False, 22, 1),
    TierDefinition("gold", ("10k", "9k", "8k", "7k"), (0.0, 0.0, 0.0, 0.0), False, 25, 1),
    TierDefinition("platinum", ("6k", "5k", "4k", "3k"), (2.0, 3.0, 4.0, 5.0), False, 25, 2),
    TierDefinition("emerald", ("2k", "1k", "a1d", "a2d"), (6.0, 7.5, 9.0, 10.5), False, 25, 2),
    TierDefinition("diamond", ("a3d", "a4d", "a5d", "a6d"), (11.0, 12.0, 13.0, 14.0), True, 28, 3),
    TierDefinition("master", ("a7d", "a8d", "a9d", "p1d"), (15.0, 16.0, 17.5, 19.0), True, 28, 3),
    TierDefinition("challenger", ("p2d", "p3d", "p4d", "p5d"), (20.0, 22.0, 24.0, 26.0), True, 28, 3),
)


def to_linear_index(tier_index: int, division: int) -> int:
    ti = max(0, min(len(TIERS) - 1, int(tier_index)))
    div = max(1, min(4, int(division)))
    return ti * 4 + (4 - div)


def from_linear_index(linear_index: int) -> tuple[int, int]:
    idx = max(0, min(MAX_LINEAR_INDEX, int(linear_index)))
    return idx // 4, 4 - (idx % 4)


def rank_spec(tier_index: int, division: int) -> dict[str, Any]:
    linear_index = to_linear_index(tier_index, division)
    ti, div = from_linear_index(linear_index)
    div_offset = 4 - div
    tier = TIERS[ti]
    return {
        "tier_id": tier.tier_id,
        "tier_index": ti,
        "division": div,
        "division_roman": DIVISION_ROMAN[div],
        "linear_index": linear_index,
        "ai_level": tier.ai_levels[div_offset],
        "extra_komi": tier.extra_komi[div_offset],
        "ai_rogue": tier.ai_rogue,
        "loss_lp": tier.loss_lp,
        "phase": tier.phase,
    }


def enrich_rank_state(raw: dict[str, Any] | None) -> dict[str, Any]:
    state = raw or {}
    ti = int(state.get("tier_index", 0) or 0)
    div = int(state.get("division", 4) or 4)
    spec = rank_spec(ti, div)
    lp = max(0, int(state.get("lp", 0) or 0))
    if spec["linear_index"] < MAX_LINEAR_INDEX:
        lp = min(99, lp)
    peak_idx = max(spec["linear_index"], int(state.get("peak_linear_index", spec["linear_index"]) or 0))
    peak_ti, peak_div = from_linear_index(peak_idx)
    return {
        **spec,
        "lp": lp,
        "next_lp": PROMOTION_LP if spec["linear_index"] < MAX_LINEAR_INDEX else None,
        "wins": max(0, int(state.get("wins", 0) or 0)),
        "losses": max(0, int(state.get("losses", 0) or 0)),
        "draws": max(0, int(state.get("draws", 0) or 0)),
        "win_streak": max(0, int(state.get("win_streak", 0) or 0)),
        "peak_linear_index": peak_idx,
        "peak_tier_id": TIERS[peak_ti].tier_id,
        "peak_division_roman": DIVISION_ROMAN[peak_div],
    }


def ranked_game_setup(
    tier_index: int,
    division: int,
    *,
    player_color: str = "B",
    size: int = 19,
    rules: str = "chinese",
) -> dict[str, Any]:
    """Compute AI level, komi, and AI Rogue card setting for a Ranked Rogue game."""
    spec = rank_spec(tier_index, division)
    base_komi = 6.5 if rules == "japanese" else 7.5
    scaled_extra = round(float(spec["extra_komi"]) * board_scale(size) * 2) / 2
    ai_color = "W" if player_color == "B" else "B"
    komi = base_komi + scaled_extra if ai_color == "W" else base_komi - scaled_extra
    return {
        **spec,
        "komi": komi,
        "extra_komi_points": scaled_extra,
        "ai_rogue_enabled": bool(spec["ai_rogue"]),
    }


def apply_ranked_result(rank_state: dict[str, Any] | None, outcome: str) -> dict[str, Any]:
    """Apply a win/loss/draw outcome to *rank_state* and return detailed delta payload."""
    before = enrich_rank_state(rank_state)
    linear_index = before["linear_index"]
    lp = before["lp"]
    wins = before["wins"]
    losses = before["losses"]
    draws = before["draws"]
    win_streak = before["win_streak"]
    promoted = False
    demoted = False

    if outcome == "win":
        wins += 1
        win_streak += 1
        raw_delta = 30 + min(15, max(0, (win_streak - 1) * 5))
        lp += raw_delta
        while lp >= PROMOTION_LP and linear_index < MAX_LINEAR_INDEX:
            lp -= PROMOTION_LP
            linear_index += 1
            promoted = True
        lp_delta = raw_delta
    elif outcome == "loss":
        losses += 1
        win_streak = 0
        raw_loss = int(before["loss_lp"])
        new_lp = lp - raw_loss
        if new_lp < 0:
            if linear_index > 0:
                linear_index -= 1
                lp = DEMOTION_LANDING_LP
                demoted = True
                lp_delta = -raw_loss
            else:
                lp_delta = -lp
                lp = 0
        else:
            lp = new_lp
            lp_delta = -raw_loss
    else:
        draws += 1
        raw_delta = 5
        lp += raw_delta
        while lp >= PROMOTION_LP and linear_index < MAX_LINEAR_INDEX:
            lp -= PROMOTION_LP
            linear_index += 1
            promoted = True
        lp_delta = raw_delta

    after_ti, after_div = from_linear_index(linear_index)
    peak_idx = max(before["peak_linear_index"], linear_index)
    after = enrich_rank_state(
        {
            "tier_index": after_ti,
            "division": after_div,
            "lp": lp,
            "wins": wins,
            "losses": losses,
            "draws": draws,
            "win_streak": win_streak,
            "peak_linear_index": peak_idx,
        }
    )
    return {
        "outcome": outcome,
        "before": before,
        "after": after,
        "lp_delta": lp_delta,
        "promoted": promoted,
        "demoted": demoted,
        "win_streak": win_streak,
    }
