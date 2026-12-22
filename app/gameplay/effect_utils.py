from __future__ import annotations

import random
import time
from collections.abc import Callable, Iterable
from typing import Any


def player_non_pass_coords(
    game: Any,
    color: str,
    gtp_to_coord: Callable[[str, int], tuple[int, int] | None],
    *,
    limit: int | None = None,
) -> list[tuple[int, int]]:
    coords = []
    for move_color, gtp in game.moves:
        if move_color != color or gtp.upper() == "PASS":
            continue
        coord = gtp_to_coord(gtp, game.size)
        if coord:
            coords.append(coord)
        if limit is not None and len(coords) >= limit:
            break
    return coords


def get_star_points(size: int) -> list[tuple[int, int]]:
    if size == 19:
        return [
            (3, 3), (9, 3), (15, 3), (3, 9), (9, 9), (15, 9),
            (3, 15), (9, 15), (15, 15),
        ]
    if size == 13:
        return [
            (3, 3), (6, 3), (9, 3), (3, 6), (6, 6), (9, 6),
            (3, 9), (6, 9), (9, 9),
        ]
    if size == 9:
        return [
            (2, 2), (4, 2), (6, 2), (2, 4), (4, 4), (6, 4),
            (2, 6), (4, 6), (6, 6),
        ]
    c = size // 2
    return [(c, c)]


def get_blackhole_points(size: int, count: int | None = None) -> list[tuple[int, int]]:
    c = size // 2
    if count is None:
        pts = []
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if abs(dx) + abs(dy) <= 2:
                    nx, ny = c + dx, c + dy
                    if 0 <= nx < size and 0 <= ny < size:
                        pts.append((nx, ny))
        return pts
    target = min(int(count), 13 if size <= 9 else int(count))
    all_pts = [(x, y) for y in range(size) for x in range(size)]
    all_pts.sort(key=lambda p: (abs(p[0] - c) + abs(p[1] - c), (p[0] - c) ** 2 + (p[1] - c) ** 2, p[1], p[0]))
    return all_pts[:max(1, target)]


def get_golden_corner_points(
    size: int,
    corner: int,
    span: int = 5,
    count: int | None = None,
) -> list[tuple[int, int]]:
    if count is None:
        pts = []
        for dy in range(span):
            for dx in range(span):
                if corner == 0:
                    pts.append((dx, dy))
                elif corner == 1:
                    pts.append((size - 1 - dx, dy))
                elif corner == 2:
                    pts.append((dx, size - 1 - dy))
                else:
                    pts.append((size - 1 - dx, size - 1 - dy))
        return pts
    target = min(int(count), 16 if size <= 9 else int(count))
    vx = 0 if corner in (0, 2) else size - 1
    vy = 0 if corner in (0, 1) else size - 1
    all_pts = [(x, y) for y in range(size) for x in range(size)]
    all_pts.sort(key=lambda p: (max(abs(p[0] - vx), abs(p[1] - vy)), (p[0] - vx) ** 2 + (p[1] - vy) ** 2, abs(p[0] - vx) + abs(p[1] - vy)))
    return all_pts[:max(1, target)]


def get_sansan_points(size: int) -> list[tuple[int, int]]:
    return [(2, 2), (size - 3, 2), (2, size - 3), (size - 3, size - 3)]


def pick_joseki_targets(size: int, n: int = 8) -> list[tuple[int, int]]:
    rng = random.Random(time.time_ns())
    offsets = [(2, 2), (2, 3), (3, 2), (3, 3), (2, 4), (4, 2), (3, 4), (4, 3)]
    candidates = []
    for bx in (0, size - 1):
        for by in (0, size - 1):
            for ox, oy in offsets:
                x = ox if bx == 0 else size - 1 - ox
                y = oy if by == 0 else size - 1 - oy
                if 0 <= x < size and 0 <= y < size:
                    candidates.append((x, y))
    candidates = list(dict.fromkeys(candidates))
    rng.shuffle(candidates)
    return candidates[:n]


def is_lowline(x: int, y: int, size: int) -> bool:
    edge_distance = min(x, y, size - 1 - x, size - 1 - y)
    return edge_distance in {1, 2}


def mirror_coord(x: int, y: int, size: int) -> tuple[int, int]:
    return size - 1 - x, size - 1 - y


def adjacent_points(x: int, y: int, size: int) -> list[tuple[int, int]]:
    pts = []
    for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
        nx, ny = x + dx, y + dy
        if 0 <= nx < size and 0 <= ny < size:
            pts.append((nx, ny))
    return pts


def adjacent8_points(x: int, y: int, size: int) -> list[tuple[int, int]]:
    pts = []
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            nx, ny = x + dx, y + dy
            if 0 <= nx < size and 0 <= ny < size:
                pts.append((nx, ny))
    return pts


def diamond_points(
    cx: int,
    cy: int,
    radius: int,
    size: int,
    *,
    boundary_only: bool = False,
    include_center: bool = True,
) -> list[tuple[int, int]]:
    pts = []
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            dist = abs(dx) + abs(dy)
            if dist > radius:
                continue
            if boundary_only and dist != radius:
                continue
            if not include_center and dist == 0:
                continue
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < size and 0 <= ny < size:
                pts.append((nx, ny))
    return pts


def get_square_points(cx: int, cy: int, radius: int, size: int) -> list[tuple[int, int]]:
    pts = []
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < size and 0 <= ny < size:
                pts.append((nx, ny))
    return pts


def random_hidden_center(size: int, radius: int, rng: random.Random) -> tuple[int, int]:
    low = max(radius, 0)
    high = max(low, size - radius - 1)
    return rng.randint(low, high), rng.randint(low, high)


def line_key(points: list[tuple[int, int]] | tuple[tuple[int, int], ...]) -> tuple[tuple[int, int], ...]:
    return tuple(sorted(points))


def shape_center(shape: tuple[tuple[int, int], ...]) -> tuple[int, int]:
    xs = [x for x, _ in shape]
    ys = [y for _, y in shape]
    return ((min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2)


def find_new_fool_shapes(
    game: Any,
    color: str,
    seen_shapes: set[tuple[tuple[int, int], ...]],
) -> list[tuple[tuple[int, int], ...]]:
    cv = 1 if color == "B" else 2
    found = []
    found_keys = set()
    orientations = [
        ((1, 0), (0, 1)),
        ((-1, 0), (0, 1)),
        ((1, 0), (0, -1)),
        ((-1, 0), (0, -1)),
    ]

    for y in range(game.size):
        for x in range(game.size):
            if game.board[y][x] != cv:
                continue
            for (ax, ay), (bx, by) in orientations:
                p1 = (x + ax, y + ay)
                p2 = (x + bx, y + by)
                if not (0 <= p1[0] < game.size and 0 <= p1[1] < game.size):
                    continue
                if not (0 <= p2[0] < game.size and 0 <= p2[1] < game.size):
                    continue
                if game.board[p1[1]][p1[0]] != cv or game.board[p2[1]][p2[0]] != cv:
                    continue
                diag = (x + ax + bx, y + ay + by)
                if 0 <= diag[0] < game.size and 0 <= diag[1] < game.size:
                    if game.board[diag[1]][diag[0]] == cv:
                        continue
                shape = line_key([(x, y), p1, p2])
                if shape in seen_shapes or shape in found_keys:
                    continue
                loosely_isolated = True
                shape_set = set(shape)
                for sx, sy in shape:
                    for nx, ny in adjacent_points(sx, sy, game.size):
                        if (nx, ny) in shape_set:
                            continue
                        if game.board[ny][nx] == cv:
                            loosely_isolated = False
                            break
                    if not loosely_isolated:
                        break
                if not loosely_isolated:
                    continue
                found.append(shape)
                found_keys.add(shape)

    return found


def find_exact_five_lines(game: Any, color: str) -> list[tuple[tuple[int, int], ...]]:
    cv = 1 if color == "B" else 2
    lines = []
    seen = set()
    directions = [(1, 0), (0, 1), (1, 1), (1, -1)]
    for y in range(game.size):
        for x in range(game.size):
            if game.board[y][x] != cv:
                continue
            for dx, dy in directions:
                px, py = x - dx, y - dy
                if 0 <= px < game.size and 0 <= py < game.size and game.board[py][px] == cv:
                    continue
                run = []
                cx, cy = x, y
                while 0 <= cx < game.size and 0 <= cy < game.size and game.board[cy][cx] == cv:
                    run.append((cx, cy))
                    cx += dx
                    cy += dy
                if len(run) != 5:
                    continue
                key = line_key(run)
                if key in seen:
                    continue
                seen.add(key)
                lines.append(key)
    return lines


def find_five_or_more_lines(game: Any, color: str) -> list[tuple[tuple[int, int], ...]]:
    """Find contiguous straight lines of 5 or more same-color stones."""
    cv = 1 if color == "B" else 2
    lines: list[tuple[tuple[int, int], ...]] = []
    seen: set[tuple[tuple[int, int], ...]] = set()
    directions = [(1, 0), (0, 1), (1, 1), (1, -1)]
    for y in range(game.size):
        for x in range(game.size):
            if game.board[y][x] != cv:
                continue
            for dx, dy in directions:
                px, py = x - dx, y - dy
                if 0 <= px < game.size and 0 <= py < game.size and game.board[py][px] == cv:
                    continue
                run: list[tuple[int, int]] = []
                cx, cy = x, y
                while 0 <= cx < game.size and 0 <= cy < game.size and game.board[cy][cx] == cv:
                    run.append((cx, cy))
                    cx += dx
                    cy += dy
                if len(run) < 5:
                    continue
                key = tuple(run)
                if key not in seen:
                    seen.add(key)
                    lines.append(key)
    return lines


def line_five_windows(line: tuple[tuple[int, int], ...]) -> list[tuple[tuple[int, int], ...]]:
    """Return every sorted 5-stone contiguous window inside *line*."""
    if len(line) < 5:
        return []
    return [line_key(line[i : i + 5]) for i in range(len(line) - 4)]


def get_box_4x4_points(anchor: tuple[int, int], dx: int, dy: int, size: int) -> list[tuple[int, int]]:
    """Return valid board coordinates inside a 4x4 region anchored near *anchor* oriented along (dx, dy)."""
    ax, ay = anchor
    xs = range(ax - 1, ax + 3) if dx >= 0 else range(ax - 2, ax + 2)
    ys = range(ay - 1, ay + 3) if dy >= 0 else range(ay - 2, ay + 2)
    return [
        (px, py)
        for py in ys
        for px in xs
        if 0 <= px < size and 0 <= py < size
    ]


def komoku_shimari_candidates(size: int) -> dict[tuple[int, int], list[tuple[int, int]]]:
    """Map every 3-4 komoku point on *size* boards to its preferred corner enclosure points."""
    if size < 9:
        return {}
    mapping: dict[tuple[int, int], list[tuple[int, int]]] = {}
    corners = (
        (0, 0, 1, 1),
        (size - 1, 0, -1, 1),
        (0, size - 1, 1, -1),
        (size - 1, size - 1, -1, -1),
    )
    for bx, by, sx, sy in corners:
        # 3-4 horizontally oriented (4th from x-edge, 3rd from y-edge):
        kx1, ky1 = bx + sx * 3, by + sy * 2
        mapping[(kx1, ky1)] = [
            (bx + sx * 2, by + sy * 4),  # primary knight's-move enclosure
            (bx + sx * 2, by + sy * 5),  # large knight's-move fallback
            (bx + sx * 3, by + sy * 4),  # high one-space fallback
            (bx + sx * 2, by + sy * 3),  # close diagonal fallback
        ]
        # Symmetric 3-4 vertically oriented (3rd from x-edge, 4th from y-edge):
        kx2, ky2 = bx + sx * 2, by + sy * 3
        mapping[(kx2, ky2)] = [
            (bx + sx * 4, by + sy * 2),
            (bx + sx * 5, by + sy * 2),
            (bx + sx * 4, by + sy * 3),
            (bx + sx * 3, by + sy * 2),
        ]
    return mapping


def is_isolated_from_all_stones(
    game: Any,
    x: int,
    y: int,
    extra_occupied: Iterable[tuple[int, int]] = (),
) -> bool:
    """Return True if (x, y) is empty and no stone exists in its 3x3 neighborhood."""
    if not (0 <= x < game.size and 0 <= y < game.size):
        return False
    if game.board[y][x] != 0:
        return False
    extra = list(extra_occupied)
    for ex, ey in extra:
        if abs(ex - x) <= 1 and abs(ey - y) <= 1:
            return False
    for py in range(max(0, y - 1), min(game.size, y + 2)):
        for px in range(max(0, x - 1), min(game.size, x + 2)):
            if game.board[py][px] != 0:
                return False
    return True


def pick_isolated_zone_points(
    game: Any,
    color: str,
    *,
    mode: str,
    count: int,
    forbidden: set[tuple[int, int]],
    rng: random.Random,
) -> list[tuple[int, int]]:
    """Pick up to *count* isolated empty points in territory (<=3rd line) or influence (>=5th line)."""
    size = int(game.size)
    primary_pts: list[tuple[int, int]] = []
    fallback_pts: list[tuple[int, int]] = []
    for y in range(size):
        for x in range(size):
            edge_dist = min(x, y, size - 1 - x, size - 1 - y)
            if mode == "territory":
                if 1 <= edge_dist <= 2:
                    primary_pts.append((x, y))
                elif edge_dist == 0:
                    fallback_pts.append((x, y))
            else:
                if edge_dist >= 4:
                    primary_pts.append((x, y))
                elif edge_dist == 3:
                    fallback_pts.append((x, y))

    chosen: list[tuple[int, int]] = []
    # Prefer strict 3x3 isolation first, then orthogonal-neighbor isolation on crowded boards.
    for strict_3x3 in (True, False):
        for pool in (primary_pts, fallback_pts):
            shuffled = list(pool)
            rng.shuffle(shuffled)
            for px, py in shuffled:
                if len(chosen) >= count:
                    return chosen
                if (px, py) in chosen or not is_safe_bonus_point(game, px, py, color, forbidden):
                    continue
                if strict_3x3:
                    if not is_isolated_from_all_stones(game, px, py, chosen):
                        continue
                else:
                    if any(abs(ex - px) + abs(ey - py) <= 1 for ex, ey in chosen):
                        continue
                    if any(game.board[ny][nx] != 0 for nx, ny in adjacent_points(px, py, size)):
                        continue
                chosen.append((px, py))
    return chosen


def line_endpoints(
    line: tuple[tuple[int, int], ...],
) -> tuple[tuple[int, int] | None, tuple[int, int] | None]:
    if len(line) != 5:
        return None, None
    sorted_line = sorted(line)
    x1, y1 = sorted_line[0]
    x2, y2 = sorted_line[1]
    dx, dy = x2 - x1, y2 - y1
    return (x1 - dx, y1 - dy), (sorted_line[-1][0] + dx, sorted_line[-1][1] + dy)


def line_points_between(x1: int, y1: int, x2: int, y2: int) -> list[tuple[int, int]]:
    pts: list[tuple[int, int]] = []
    dx = abs(x2 - x1)
    dy = abs(y2 - y1)
    sx = 1 if x1 < x2 else -1
    sy = 1 if y1 < y2 else -1
    err = dx - dy
    x, y = x1, y1
    while True:
        pts.append((x, y))
        if x == x2 and y == y2:
            break
        e2 = err * 2
        if e2 > -dy:
            err -= dy
            x += sx
        if e2 < dx:
            err += dx
            y += sy
    return pts


def count_stones(game: Any, color_val: int) -> int:
    return sum(cell == color_val for row in game.board for cell in row)


def set_points_to_color(game: Any, points: list[tuple[int, int]], color: str) -> list[tuple[int, int]]:
    return apply_magic_points(game, points, color, overwrite_enemy=True)


def apply_magic_points(
    game: Any,
    points: list[tuple[int, int]],
    color: str,
    *,
    overwrite_enemy: bool,
) -> list[tuple[int, int]]:
    """Place card stones one at a time, each resolved like a real move.

    Enemy groups left without liberties are captured; a stone that would leave
    its own group without liberties is taken back instead. Card effects
    therefore never wipe out the owner's existing stones, e.g. when a burst
    fills the last empty points of a small board.
    """
    cv = 1 if color == "B" else 2
    ov = 3 - cv
    touched = []
    seen = set()
    for x, y in points:
        if (x, y) in seen:
            continue
        seen.add((x, y))
        if not (0 <= x < game.size and 0 <= y < game.size):
            continue
        cell = game.board[y][x]
        if cell == cv:
            continue
        if cell == ov and not overwrite_enemy:
            continue
        if cell not in (0, ov):
            continue
        game.board[y][x] = cv
        neighbours = list(game.neighbors(x, y))
        captured = _remove_dead_groups(game, neighbours, ov)
        own_group = game.get_group(x, y)
        if not game.has_liberty(own_group):
            game.board[y][x] = cell
            for gx, gy in captured:
                game.board[gy][gx] = ov
            continue
        touched.append((x, y))

    if not touched:
        return []

    game.ko_point = None
    return [(x, y) for x, y in touched if game.board[y][x] == cv]


def try_spawn_bonus_stone(game: Any, x: int, y: int, color: str) -> bool:
    if not (0 <= x < game.size and 0 <= y < game.size):
        return False
    if game.board[y][x] != 0:
        return False

    cv = 1 if color == "B" else 2
    ov = 3 - cv
    game.board[y][x] = cv

    for nx, ny in game.neighbors(x, y):
        if game.board[ny][nx] != ov:
            continue
        grp = game.get_group(nx, ny)
        if not game.has_liberty(grp):
            for gx, gy in grp:
                game.board[gy][gx] = 0

    own_group = game.get_group(x, y)
    if not own_group or not game.has_liberty(own_group):
        game.board[y][x] = 0
        game.ko_point = None
        return False
    game.ko_point = None
    return True


def is_safe_bonus_point(
    game: Any,
    x: int,
    y: int,
    color: str,
    forbidden: set[tuple[int, int]] | frozenset[tuple[int, int]] = frozenset(),
) -> bool:
    """A gifted stone here would not capture, would not self-atari and is not forbidden."""
    if (x, y) in forbidden or game.board[y][x] != 0 or game.is_ko(x, y, color):
        return False
    board_before = [row[:] for row in game.board]
    captures_before = dict(game.captures)
    ko_before = game.ko_point
    captured_points_before = list(game.last_captured_points)
    ok = False
    try:
        captured = game.place_stone(x, y, color)
        if captured == 0:
            group = game.get_group(x, y)
            liberties = {
                (nx, ny)
                for gx, gy in group
                for nx, ny in game.neighbors(gx, gy)
                if game.board[ny][nx] == 0
            }
            ok = len(liberties) >= 2
    finally:
        game.board = board_before
        game.captures = captures_before
        game.ko_point = ko_before
        game.last_captured_points = captured_points_before
    return ok


def spawn_bonus_points(game: Any, points: list[tuple[int, int]], color: str) -> list[tuple[int, int]]:
    return apply_magic_points(game, points, color, overwrite_enemy=False)


def spawn_random_owned_stones(
    game: Any,
    color: str,
    count: int,
    rng: random.Random,
    *,
    area: list[tuple[int, int]] | None = None,
    forbidden: set[tuple[int, int]] | None = None,
) -> list[tuple[int, int]]:
    forbidden = forbidden or set()
    candidates = list(area) if area is not None else [
        (x, y)
        for y in range(game.size)
        for x in range(game.size)
    ]
    unique = []
    seen = set()
    for point in candidates:
        if point in seen or point in forbidden:
            continue
        seen.add(point)
        x, y = point
        if game.board[y][x] == 0:
            unique.append(point)
    rng.shuffle(unique)
    return spawn_bonus_points(game, unique[:count], color)


def clear_random_enemy_stones(
    game: Any,
    color: str,
    count: int,
    rng: random.Random,
    *,
    area: list[tuple[int, int]] | None = None,
) -> list[tuple[int, int]]:
    ov = 2 if color == "B" else 1
    candidates = list(area) if area is not None else [
        (x, y)
        for y in range(game.size)
        for x in range(game.size)
    ]
    enemies = []
    seen = set()
    for point in candidates:
        if point in seen:
            continue
        seen.add(point)
        x, y = point
        if game.board[y][x] == ov:
            enemies.append(point)
    rng.shuffle(enemies)
    cleared = enemies[:count]
    for x, y in cleared:
        game.board[y][x] = 0
    if cleared:
        game.ko_point = None
    return cleared


def get_corner_square_points(size: int, corner: int, span: int) -> list[tuple[int, int]]:
    pts = []
    for dy in range(span):
        for dx in range(span):
            if corner == 0:
                pts.append((dx, dy))
            elif corner == 1:
                pts.append((size - span + dx, dy))
            elif corner == 2:
                pts.append((dx, size - span + dy))
            else:
                pts.append((size - span + dx, size - span + dy))
    return pts


def get_corner_helper_spawn_points(size: int, corner: int, span: int = 5) -> list[tuple[int, int]]:
    inner = span - 1
    min_line = 2
    pts = []
    if corner == 0:
        pts.extend((x, inner) for x in range(min_line, span))
        pts.extend((inner, y) for y in range(min_line, span - 1))
    elif corner == 1:
        pts.extend((x, inner) for x in range(size - span, size - min_line))
        pts.extend((size - span, y) for y in range(min_line, span - 1))
    elif corner == 2:
        pts.extend((x, size - span) for x in range(min_line, span))
        pts.extend((inner, y) for y in range(size - span + 1, size - min_line))
    else:
        pts.extend((x, size - span) for x in range(size - span, size - min_line))
        pts.extend((size - span, y) for y in range(size - span + 1, size - min_line))
    return list(dict.fromkeys(pts))


def get_corner_boundary_points(size: int, corner: int, span: int) -> list[tuple[int, int]]:
    pts = []
    for x, y in get_corner_square_points(size, corner, span):
        min_x = 0 if corner in (0, 2) else size - span
        max_x = span - 1 if corner in (0, 2) else size - 1
        min_y = 0 if corner in (0, 1) else size - span
        max_y = span - 1 if corner in (0, 1) else size - 1
        if x in (min_x, max_x) or y in (min_y, max_y):
            pts.append((x, y))
    return pts


def find_corner_with_min_stones(
    game: Any,
    color: str,
    span: int,
    count: int,
    exclude: list[int] | None = None,
) -> int | None:
    cv = 1 if color == "B" else 2
    excluded = set(exclude or [])
    for corner in range(4):
        if corner in excluded:
            continue
        own = sum(
            1
            for x, y in get_corner_square_points(game.size, corner, span)
            if game.board[y][x] == cv
        )
        if own >= count:
            return corner
    return None


def collect_joseki_burst_points(
    game: Any,
    anchors: list[tuple[int, int]],
    color: str,
    count: int,
    rng: random.Random,
) -> list[tuple[int, int]]:
    cv = 1 if color == "B" else 2
    nearby = []
    seen = set()
    for ax, ay in anchors:
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                nx, ny = ax + dx, ay + dy
                if 0 <= nx < game.size and 0 <= ny < game.size:
                    if (nx, ny) in seen or game.board[ny][nx] == cv:
                        continue
                    seen.add((nx, ny))
                    nearby.append((nx, ny))
    rng.shuffle(nearby)
    chosen = nearby[:count]
    if len(chosen) < count:
        leftovers = [
            (x, y)
            for y in range(game.size)
            for x in range(game.size)
            if game.board[y][x] != cv and (x, y) not in seen
        ]
        rng.shuffle(leftovers)
        chosen.extend(leftovers[: count - len(chosen)])
    return chosen


def _remove_dead_groups(game: Any, seeds: list[tuple[int, int]], color_value: int) -> list[tuple[int, int]]:
    removed = []
    seen = set()
    for x, y in seeds:
        if not (0 <= x < game.size and 0 <= y < game.size):
            continue
        if game.board[y][x] != color_value or (x, y) in seen:
            continue
        grp = game.get_group(x, y)
        seen.update(grp)
        if grp and not game.has_liberty(grp):
            for gx, gy in grp:
                game.board[gy][gx] = 0
                removed.append((gx, gy))
    return removed
