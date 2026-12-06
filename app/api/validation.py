from __future__ import annotations

import ipaddress
import math
from typing import Any

VALID_BOARD_SIZES = {9, 13, 19}
VALID_HANDICAPS = {0, 2, 3, 4, 5, 6, 7, 8, 9}


def payload_int(value: Any, default: int) -> int:
    if isinstance(value, bool):
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def normalize_komi(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        komi = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(komi) or abs(komi) > 200.0:
        return None
    return round(komi * 2.0) / 2.0


def normalize_rules(value: Any) -> str:
    raw = str(value or "chinese").strip().lower()
    return "japanese" if raw == "japanese" else "chinese"


def normalize_color(value: Any) -> str | None:
    raw = str(value or "").strip().upper()
    if raw in {"B", "BLACK"}:
        return "B"
    if raw in {"W", "WHITE"}:
        return "W"
    return None


def board_point_from_data(data: dict[str, Any], size: int) -> tuple[int, int] | None:
    x = data.get("x")
    y = data.get("y")
    if isinstance(x, bool) or isinstance(y, bool):
        return None
    try:
        px = int(x)
        py = int(y)
    except (TypeError, ValueError):
        return None
    if not (0 <= px < size and 0 <= py < size):
        return None
    return px, py


def is_loopback_client(host: str | None) -> bool:
    if not host:
        return False
    lower = host.strip().lower()
    if lower in {"localhost", "testclient"}:
        return True
    try:
        return ipaddress.ip_address(lower).is_loopback
    except ValueError:
        return False
