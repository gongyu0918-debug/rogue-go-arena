from __future__ import annotations

import json
import threading
import time

from app.domain.coordinates import coord_to_gtp
from app.domain.game_state import GoGame
from app.engine.katago_analysis import (
    KataGoAnalysisEngine,
    build_analysis_query,
    parse_analysis_response,
)


def test_build_analysis_query_reconstructs_ko_and_restrictions() -> None:
    game = GoGame(9, 7.5, 0, "B", "standard", two_player=False)
    for x, y in ((1, 0), (0, 1), (1, 2)):
        game.place_stone(x, y, "B")
    for x, y in ((2, 0), (3, 1), (2, 2), (1, 1)):
        game.place_stone(x, y, "W")

    gtp = coord_to_gtp(2, 1, 9)
    assert gtp == "C8"
    assert game.place_stone(2, 1, "B") == 1
    game.moves.append(("B", gtp))

    query = build_analysis_query(
        game,
        to_move="W",
        visits=120,
        time_limit=2.5,
        include_ownership=True,
        avoid_points=[(0, 0), (2, 1)],  # (2, 1) is occupied so must be filtered out
    )
    assert query["initialPlayer"] == "B"
    assert query["moves"] == [["B", "C8"]]
    assert query["maxVisits"] == 120
    assert query["includeOwnership"] is True
    assert query["overrideSettings"] == {"maxTime": 2.5}
    # (1, 1) = B8 was restored into initialStones for White before ["B", "C8"]
    assert ["W", "B8"] in query["initialStones"]
    assert ["B", "C8"] not in query["initialStones"]
    assert query["avoidMoves"] == [{"player": "W", "moves": ["A9"], "untilDepth": 1}]


def test_parse_analysis_response_black_perspective() -> None:
    raw = {
        "id": "q_1",
        "rootInfo": {"winrate": 0.62345, "scoreLead": 2.345, "visits": 200},
        "moveInfos": [
            {"move": "D4", "visits": 120, "winrate": 0.63, "scoreLead": 2.5, "order": 0, "prior": 0.4},
            {"move": "G7", "visits": 80, "winrate": 0.61, "scoreLead": 1.8, "order": 1, "prior": 0.3},
            {"move": "pass", "visits": 2, "winrate": 0.10, "scoreLead": -20.0, "order": 2, "prior": 0.01},
        ],
        "ownership": [0.1] * (9 * 9),
    }
    parsed = parse_analysis_response(raw, 9)
    assert parsed["analysis_ready"] is True
    assert parsed["winrate"] == 0.6234
    assert parsed["score"] == 2.35
    assert len(parsed["top_moves"]) == 3
    assert parsed["top_moves"][0]["move"] == "D4"
    assert parsed["top_moves"][2] == {
        "move": "pass",
        "gtp": "pass",
        "x": None,
        "y": None,
        "winrate": 0.1,
        "score": -20.0,
        "visits": 2,
        "order": 2,
        "prior": 0.01,
        "pv": [],
    }
    assert len(parsed["ownership"]) == 9
    assert len(parsed["ownership"][0]) == 9


def test_engine_json_lines_future_routing() -> None:
    engine = KataGoAnalysisEngine()

    class _PipeWriter:
        def __init__(self, on_write):
            self._on_write = on_write
            self.closed = False

        def write(self, text: str) -> int:
            self._on_write(text)
            return len(text)

        def flush(self) -> None:
            pass

        def close(self) -> None:
            self.closed = True

    class _DummyProcess:
        def __init__(self) -> None:
            self._responses = threading.Event()
            self.stdout_lines: list[str] = []
            self.stdin = _PipeWriter(self._handle_write)
            self.stderr = iter(())

        def _handle_write(self, line: str) -> None:
            req = json.loads(line)
            resp = json.dumps({"id": req["id"], "rootInfo": {"winrate": 0.55, "scoreLead": 0.8}})
            self.stdout_lines.append(resp + "\n")
            self._responses.set()

        @property
        def stdout(self):
            while not self._responses.is_set():
                time.sleep(0.01)
            while self.stdout_lines:
                yield self.stdout_lines.pop(0)

        def poll(self):
            return None

    proc = _DummyProcess()
    engine.process = proc  # type: ignore[assignment]
    reader = threading.Thread(target=engine._read_stdout_loop, daemon=True)
    reader.start()
    result = engine.query_sync({"id": "req_42", "boardXSize": 9}, timeout=2.0)
    assert result["id"] == "req_42"
    assert result["rootInfo"]["winrate"] == 0.55
    engine.terminate_sync()
