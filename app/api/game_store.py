from __future__ import annotations

import threading
import time
from typing import Any


class ActiveGameStore:
    """Thread-safe in-memory store for active GoGame sessions with TTL expiry."""

    def __init__(self, ttl_seconds: float = 3600.0, max_games: int = 128) -> None:
        self._ttl = ttl_seconds
        self._max_games = max_games
        self._lock = threading.RLock()
        self._items: dict[str, tuple[Any, float]] = {}

    def get(self, game_id: str, *, touch: bool = False) -> Any | None:
        with self._lock:
            self.prune()
            entry = self._items.get(game_id)
            if entry is None:
                return None
            game, _ = entry
            if touch:
                self._items[game_id] = (game, time.monotonic())
            return game

    def set(self, game_id: str, game: Any) -> None:
        with self._lock:
            self.prune()
            if game_id not in self._items and len(self._items) >= self._max_games:
                oldest_id = min(self._items, key=lambda gid: self._items[gid][1])
                self._items.pop(oldest_id, None)
            self._items[game_id] = (game, time.monotonic())

    def remove(self, game_id: str) -> None:
        with self._lock:
            self._items.pop(game_id, None)

    def prune(self) -> None:
        cutoff = time.monotonic() - self._ttl
        with self._lock:
            expired = [gid for gid, (_, ts) in self._items.items() if ts < cutoff]
            for gid in expired:
                self._items.pop(gid, None)

    def count(self) -> int:
        with self._lock:
            self.prune()
            return len(self._items)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()
