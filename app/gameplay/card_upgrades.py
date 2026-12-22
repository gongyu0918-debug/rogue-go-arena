"""Persistent per-card upgrade curves (Lv.1 → Lv.5) for Rogue cards."""

from __future__ import annotations

from typing import Any

MAX_CARD_LEVEL = 5
# XP needed inside each tier: Lv.1→2 (3), Lv.2→3 (6), Lv.3→4 (10), Lv.4→5 (15).
CARD_LEVEL_XP_THRESHOLDS: tuple[int, ...] = (3, 6, 10, 15)
CUMULATIVE_LEVEL_XP: tuple[int, ...] = (0, 3, 9, 19, 34)

# Cards that normally fire once (or at most twice) per match earn 2 XP per trigger.
ONE_SHOT_XP_CARDS: frozenset[str] = frozenset(
    {
        "opening_vanguard",
        "grand_opening",
        "sanrensei",
        "corner_enclosure",
        "territory_focus",
        "influence_focus",
        "last_stand",
        "lethal_trap",
        "god_hand",
        "joseki_ocd",
        "twin",
        "coach_mode",
        "seal",
        "blackhole",
        "golden_corner",
    }
)


def xp_for_trigger(card_id: str) -> int:
    return 2 if card_id in ONE_SHOT_XP_CARDS else 1


def clamp_level(level: int | None) -> int:
    if level is None:
        return 1
    return max(1, min(MAX_CARD_LEVEL, int(level)))


def level_from_total_xp(total_xp: int) -> tuple[int, int, int | None]:
    """Return (level, xp_in_level, next_xp_needed_or_None) from cumulative *total_xp*."""
    xp = max(0, int(total_xp or 0))
    remaining = xp
    for idx, req in enumerate(CARD_LEVEL_XP_THRESHOLDS):
        if remaining < req:
            return idx + 1, remaining, req
        remaining -= req
    return MAX_CARD_LEVEL, 0, None


def _pick(seq: tuple[Any, ...], level: int) -> Any:
    return seq[clamp_level(level) - 1]


def card_level_stats(card_id: str, level: int = 1) -> dict[str, Any]:
    """Return the exact level-scaled tuning parameters for *card_id* at *level* (1..5)."""
    lv = clamp_level(level)

    if card_id == "opening_vanguard":
        return {
            "opening_stones": _pick((1, 1, 2, 2, 3), lv),
            "midgame_stones": _pick((0, 1, 0, 1, 0), lv),
            "opening_trigger_move": 5,
            "midgame_trigger_move": 24,
        }
    if card_id == "grand_opening":
        return {
            "opening_stones": _pick((1, 1, 2, 2, 3), lv),
            "midgame_stones": _pick((0, 1, 0, 1, 0), lv),
            "opening_trigger_move": 6,
            "midgame_trigger_move": 20,
        }
    if card_id == "sanrensei":
        return {
            "bonus_stones": _pick((1, 2, 2, 3, 3), lv),
            "delayed_extra": _pick((0, 0, 1, 0, 0), lv),
            "delayed_move": 12,
        }
    if card_id == "corner_enclosure":
        return {
            "max_corners": _pick((1, 1, 2, 2, 3), lv),
            "delay_moves": _pick((4, 3, 3, 3, 2), lv),
            "extra_local_stones": _pick((0, 1, 0, 1, 0), lv),
            "opening_window_moves": 3,
        }
    if card_id == "joseki_ocd":
        target_count = _pick((4, 5, 6, 6, 7), lv)
        required_hits = _pick((3, 3, 4, 3, 4), lv)
        return {
            "target_count": target_count,
            "required_hits": required_hits,
            "reward_stones": max(1, target_count - required_hits),
        }
    if card_id == "master_resonance":
        return {
            "hits_required": _pick((4, 4, 3, 3, 3), lv),
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "top_k": 3,
            "radius": 2,
        }
    if card_id in {"territory_focus", "influence_focus"}:
        return {
            "trigger_move": _pick((20, 18, 16, 14, 12), lv),
            "stones": _pick((1, 2, 2, 3, 3), lv),
        }
    if card_id == "corner_helper":
        return {
            "trigger_stones": _pick((4, 4, 3, 3, 3), lv),
            "max_corners": _pick((2, 3, 3, 4, 4), lv),
            "bonus_first_global": _pick((0, 0, 0, 0, 1), lv),
        }
    if card_id == "sprout":
        return {
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "radius": _pick((2, 2, 3, 3, 3), lv),
        }
    if card_id == "foolish_wisdom":
        return {
            "max_triggers": _pick((2, 2, 3, 4, 5), lv),
            "radius": _pick((2, 2, 2, 3, 3), lv),
        }
    if card_id == "iron_wall":
        return {
            "streak": _pick((4, 4, 3, 3, 3), lv),
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "radius": 2,
        }
    if card_id == "momentum":
        return {
            "streak": _pick((4, 4, 3, 3, 3), lv),
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "radius": 2,
        }
    if card_id == "capture_chain":
        return {
            "stones_per_trigger": 1,
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "radius": 2,
        }
    if card_id == "five_in_row":
        return {
            "stones_per_trigger": 1,
            "max_triggers": _pick((2, 3, 3, 4, 5), lv),
            "radius": 2,
        }
    if card_id == "erosion":
        return {
            "max_triggers": _pick((2, 3, 4, 5, 6), lv),
        }
    if card_id == "capture_foul":
        return {
            "threshold": _pick((5, 4, 4, 3, 3), lv),
        }
    if card_id == "sansan_trap":
        return {
            "max_triggers": _pick((2, 3, 4, 4, 4), lv),
            "stones": _pick((1, 1, 1, 1, 2), lv),
            "radius": 2,
        }
    if card_id == "lethal_trap":
        return {
            "stones": _pick((1, 2, 2, 3, 3), lv),
            "trigger_radius": _pick((0, 0, 0, 1, 1), lv),
            "spawn_radius": 2,
        }
    if card_id == "god_hand":
        return {
            "radius": _pick((2, 2, 3, 3, 4), lv),
            "stones": _pick((1, 2, 2, 3, 3), lv),
        }
    if card_id == "last_stand":
        return {
            "threshold": _pick((0.24, 0.27, 0.30, 0.33, 0.36), lv),
            "clear_count": _pick((1, 1, 1, 2, 2), lv),
            "spawn_count": _pick((1, 1, 2, 2, 3), lv),
        }

    # Forbidden-point cards (scale forbidden point counts!)
    if card_id == "seal":
        return {"point_count": _pick((3, 4, 5, 6, 8), lv)}
    if card_id == "blackhole":
        return {"point_count": _pick((9, 13, 17, 21, 25), lv)}
    if card_id == "golden_corner":
        return {"point_count": _pick((9, 16, 20, 25, 30), lv)}
    if card_id == "fog":
        return {
            "early_moves": _pick((8, 11, 14, 16, 20), lv),
            "mask_radius": _pick((1, 1, 1, 2, 2), lv),
            "post_points": _pick((1, 2, 3, 4, 5), lv),
            "best_chance": _pick((0.40, 0.55, 0.70, 0.85, 0.95), lv),
        }

    # Probability cards (scale trigger chances!)
    if card_id == "mirror":
        return {"chance": _pick((0.12, 0.18, 0.24, 0.30, 0.38), lv)}
    if card_id == "slip":
        return {"chance": _pick((0.10, 0.15, 0.20, 0.26, 0.32), lv)}
    if card_id == "dice":
        return {"chance": _pick((0.05, 0.08, 0.11, 0.15, 0.20), lv)}
    if card_id == "shadow":
        return {"chance": _pick((0.14, 0.20, 0.26, 0.34, 0.42), lv)}
    if card_id == "no_regret":
        return {"chance": _pick((0.06, 0.09, 0.12, 0.16, 0.22), lv)}

    # Active skill cards
    if card_id == "twin":
        return {"uses": _pick((1, 1, 2, 2, 3), lv)}
    if card_id == "puppet":
        return {"uses": _pick((1, 2, 2, 3, 3), lv)}
    if card_id == "exchange":
        return {"uses": _pick((1, 2, 2, 3, 3), lv)}
    if card_id == "coach_mode":
        return {
            "base_turns": _pick((6, 8, 10, 12, 14), lv),
            "bonus_turns": _pick((3, 4, 4, 5, 6), lv),
        }

    return {"level": lv}
