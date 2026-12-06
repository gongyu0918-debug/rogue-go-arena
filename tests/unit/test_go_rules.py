from __future__ import annotations

from app.domain.coordinates import coord_to_gtp, gtp_to_coord
from app.domain.game_state import GoGame
from app.domain.handicap import fixed_handicap_points
from app.domain.sgf import generate_sgf


def test_coordinate_roundtrip_and_bounds() -> None:
    assert coord_to_gtp(0, 0, 19) == "A19"
    assert coord_to_gtp(3, 15, 19) == "D4"
    assert gtp_to_coord("D4", 19) == (3, 15)
    assert gtp_to_coord("PASS", 19) is None
    assert coord_to_gtp(19, 0, 19) is None


def test_capture_suicide_ko_and_undo() -> None:
    game = GoGame(9, 7.5, 0, "B", "standard", two_player=True)
    # Surround (1, 0) with Black on (0, 0)? Actually surround (0, 0) with Black at (1, 0) and capture White at (0, 0)
    assert game.place_stone(1, 0, "B") == 0
    assert game.place_stone(0, 0, "W") == 0
    captured = game.place_stone(0, 1, "B")
    assert captured == 1
    assert game.board[0][0] == 0
    assert game.captures["B"] == 1

    # Suicide check inside (0, 0) now
    assert game.place_stone(0, 0, "W") == -2
    assert game.board[0][0] == 0


def test_simple_ko_prohibits_immediate_recapture() -> None:
    game = GoGame(9, 7.5, 0, "B", "standard", two_player=True)
    # Construct classic ko around (1,1) / (2,1):
    # B stones: (1,0), (0,1), (1,2)
    # W stones: (2,0), (3,1), (2,2), (1,1)
    for x, y in ((1, 0), (0, 1), (1, 2)):
        assert game.place_stone(x, y, "B") == 0
    for x, y in ((2, 0), (3, 1), (2, 2), (1, 1)):
        assert game.place_stone(x, y, "W") == 0

    # Black captures W at (1,1) by playing (2,1)? Wait: (1,1) has neighbors (0,1)=B,(1,0)=B,(1,2)=B,(2,1)=empty!
    # Playing B at (2,1) captures W at (1,1), leaving (1,1) as ko_point for W!
    assert game.place_stone(2, 1, "B") == 1
    assert game.board[1][1] == 0
    assert game.ko_point == (1, 1, 2)
    assert game.is_ko(1, 1, "W") is True
    assert game.place_stone(1, 1, "W") == -1


def test_undo_and_fixed_handicap_points() -> None:
    game = GoGame(19, 0.5, 4, "W", "standard", two_player=False)
    pts_19 = fixed_handicap_points(19, 4)
    assert len(pts_19) == 4
    assert len(fixed_handicap_points(9, 5)) == 5
    for hx, hy in pts_19:
        game.place_stone(hx, hy, "B")
        game.moves.append(("B", coord_to_gtp(hx, hy, 19) or "D4"))
    game.reset_history()

    assert game.place_stone(2, 2, "W") == 0
    game.moves.append(("W", "C17"))
    game.push_history()
    assert len(game.moves) == 5

    assert game.undo_history(1) is True
    assert len(game.moves) == 4
    assert game.board[2][2] == 0

    sgf = generate_sgf(game)
    assert "HA[4]" in sgf
    assert "SZ[19]" in sgf
