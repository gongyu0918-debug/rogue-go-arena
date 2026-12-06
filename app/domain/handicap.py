"""Standard Go handicap stone placement coordinates (matching GTP fixed_handicap)."""

from __future__ import annotations


def fixed_handicap_points(size: int, handicap: int) -> list[tuple[int, int]]:
    """Return 0-indexed (x, y) handicap points for standard 9x9, 13x13, and 19x19 boards."""
    if handicap < 2 or size not in (9, 13, 19):
        return []
    offset = 2 if size == 9 else 3
    low = offset
    mid = size // 2
    high = size - 1 - offset

    # GTP standard order: top-right, bottom-left, bottom-right, top-left,
    # then center (odd >= 5), left/right sides, top/bottom sides.
    tr = (high, low)
    bl = (low, high)
    br = (high, high)
    tl = (low, low)
    center = (mid, mid)
    left = (low, mid)
    right = (high, mid)
    top = (mid, low)
    bottom = (mid, high)

    layouts: dict[int, list[tuple[int, int]]] = {
        2: [tr, bl],
        3: [tr, bl, br],
        4: [tr, bl, br, tl],
        5: [tr, bl, br, tl, center],
        6: [tr, bl, br, tl, left, right],
        7: [tr, bl, br, tl, left, right, center],
        8: [tr, bl, br, tl, left, right, top, bottom],
        9: [tr, bl, br, tl, left, right, top, bottom, center],
    }
    return layouts.get(min(9, handicap), [])
