"""Persistent player profile storing Rogue Ranked Ladder progress & card levels."""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

from app.engine.paths import user_data_dir
from app.gameplay.card_upgrades import MAX_CARD_LEVEL, level_from_total_xp, xp_for_trigger
from app.gameplay.ranked_ladder import apply_ranked_result, enrich_rank_state

PROFILE_SCHEMA_VERSION = 1


def resolve_player_profile_path() -> Path:
    explicit = os.environ.get("ROGUE_GO_PROFILE_PATH")
    if explicit:
        return Path(explicit)
    local_appdata = os.environ.get("LOCALAPPDATA")
    if local_appdata:
        return Path(local_appdata) / "rogue-go-arena" / "player_profile.json"
    return Path(user_data_dir("rogue-go-arena")) / "player_profile.json"


def _default_profile() -> dict[str, Any]:
    return {
        "schema_version": PROFILE_SCHEMA_VERSION,
        "rank": {
            "tier_index": 0,
            "division": 4,
            "lp": 0,
            "wins": 0,
            "losses": 0,
            "draws": 0,
            "win_streak": 0,
            "peak_linear_index": 0,
        },
        "cards": {},
        "recent_matches": [],
    }


class PlayerProfileService:
    """Thread-safe disk-backed store for Ranked Rogue MMR/LP and persistent card XP."""

    def __init__(self, path: Path | None = None) -> None:
        self._path = path or resolve_player_profile_path()
        self._lock = threading.RLock()
        self._data = self._load()

    @property
    def path(self) -> Path:
        return self._path

    def _load(self) -> dict[str, Any]:
        if not self._path.exists():
            return _default_profile()
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return _default_profile()
            base = _default_profile()
            if isinstance(raw.get("rank"), dict):
                base["rank"].update(raw["rank"])
            if isinstance(raw.get("cards"), dict):
                base["cards"] = {
                    str(k): {
                        "total_xp": max(0, int(v.get("total_xp", 0) or 0)),
                        "total_triggers": max(0, int(v.get("total_triggers", 0) or 0)),
                    }
                    for k, v in raw["cards"].items()
                    if isinstance(v, dict)
                }
            if isinstance(raw.get("recent_matches"), list):
                base["recent_matches"] = list(raw["recent_matches"][-20:])
            return base
        except Exception:
            return _default_profile()

    def _save_locked(self) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self._path)

    def _format_card_progress(self, card_id: str, entry: dict[str, Any] | None) -> dict[str, Any]:
        total_xp = max(0, int((entry or {}).get("total_xp", 0) or 0))
        total_triggers = max(0, int((entry or {}).get("total_triggers", 0) or 0))
        level, xp, next_xp = level_from_total_xp(total_xp)
        return {
            "card_id": card_id,
            "level": level,
            "xp": xp,
            "next_xp": next_xp,
            "total_xp": total_xp,
            "max_level": MAX_CARD_LEVEL,
            "total_triggers": total_triggers,
        }

    def get_card_progress(self, card_id: str) -> dict[str, Any]:
        with self._lock:
            return self._format_card_progress(card_id, self._data["cards"].get(card_id))

    def get_card_level(self, card_id: str) -> int:
        return int(self.get_card_progress(card_id)["level"])

    def record_card_trigger(self, card_id: str, xp_gain: int | None = None) -> dict[str, Any]:
        gain = xp_for_trigger(card_id) if xp_gain is None else max(0, int(xp_gain))
        with self._lock:
            entry = self._data["cards"].setdefault(
                card_id, {"total_xp": 0, "total_triggers": 0}
            )
            before_lv, _, _ = level_from_total_xp(entry["total_xp"])
            entry["total_xp"] = max(0, int(entry["total_xp"]) + gain)
            entry["total_triggers"] = max(0, int(entry["total_triggers"]) + 1)
            self._save_locked()
            progress = self._format_card_progress(card_id, entry)
            return {
                **progress,
                "xp_gained": gain,
                "leveled_up": progress["level"] > before_lv,
                "previous_level": before_lv,
            }

    def record_ranked_match(
        self,
        outcome: str,
        *,
        card_id: str | None = None,
        score: str | None = None,
        reason: str | None = None,
        size: int = 19,
    ) -> dict[str, Any]:
        with self._lock:
            update = apply_ranked_result(self._data.get("rank"), outcome)
            after = update["after"]
            self._data["rank"] = {
                "tier_index": after["tier_index"],
                "division": after["division"],
                "lp": after["lp"],
                "wins": after["wins"],
                "losses": after["losses"],
                "draws": after["draws"],
                "win_streak": after["win_streak"],
                "peak_linear_index": after["peak_linear_index"],
            }
            history = list(self._data.get("recent_matches") or [])
            history.append(
                {
                    "outcome": outcome,
                    "card_id": card_id,
                    "score": score,
                    "reason": reason,
                    "size": size,
                    "lp_delta": update["lp_delta"],
                    "tier_id": after["tier_id"],
                    "division": after["division"],
                    "lp": after["lp"],
                }
            )
            self._data["recent_matches"] = history[-20:]
            self._save_locked()
            return update

    def get_profile_payload(self) -> dict[str, Any]:
        with self._lock:
            cards_out = {
                cid: self._format_card_progress(cid, entry)
                for cid, entry in self._data.get("cards", {}).items()
            }
            return {
                "schema_version": PROFILE_SCHEMA_VERSION,
                "rank": enrich_rank_state(self._data.get("rank")),
                "cards": cards_out,
                "recent_matches": list(self._data.get("recent_matches") or []),
                "profile_path": str(self._path),
            }

    def reset_profile(self) -> dict[str, Any]:
        with self._lock:
            self._data = _default_profile()
            self._save_locked()
            return self.get_profile_payload()
