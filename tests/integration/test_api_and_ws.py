from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.api.app import create_app
from app.api.container import AppContainer


def _make_client() -> TestClient:
    repo_root = Path(__file__).resolve().parents[2]
    container = AppContainer(repo_root=repo_root, no_katago=True, control_token="test-token")
    app = create_app(container)
    return TestClient(app)


def test_http_endpoints_and_loopback_guards() -> None:
    with _make_client() as client:
        status = client.get("/status")
        assert status.status_code == 200
        body = status.json()
        assert body["no_katago"] is True
        assert body["katago_ready"] is False
        assert body["features"] == {"ultimate": False}

        ranks = client.get("/ranks")
        assert ranks.status_code == 200
        assert any(r["id"] == "standard" for r in ranks.json()["ranks"])

        gpu = client.get("/gpu")
        assert gpu.status_code == 200
        assert "tier_label" in gpu.json()

        cfg = client.get("/api/card-config")
        assert cfg.status_code == 200
        assert len(cfg.json()["config"]["cards"]["rogue"]) == 40

        bal = client.get("/api/balance")
        assert bal.status_code == 200
        assert len(bal.json()["tunables"]) >= 90

        editor = client.get("/card-editor")
        assert editor.status_code == 200


def test_ws_two_player_rogue_full_lifecycle_without_katago() -> None:
    with _make_client() as client:
        with client.websocket_connect("/ws/test-game-1") as ws:
            # Ultimate mode is explicitly rejected
            ws.send_json({"action": "new_game", "ultimate": True})
            err = ws.receive_json()
            assert err["type"] == "error"
            assert err["key"] == "error.setup.ultimate_archived"

            # Start 9x9 Two Players + Rogue
            ws.send_json({"action": "new_game", "size": 9, "two_player": True, "rogue": True})
            start_msg = ws.receive_json()
            assert start_msg["type"] == "game_start"
            assert start_msg["size"] == 9
            assert start_msg["two_player"] is True

            offer_msg = ws.receive_json()
            assert offer_msg["type"] == "rogue_offer"
            assert len(offer_msg["cards"]) == 3
            picked_id = offer_msg["cards"][0]["id"]

            ws.send_json({"action": "rogue_select_card", "card_id": picked_id})
            selected_msg = ws.receive_json()
            # Some cards (e.g. blackhole / joseki_ocd) emit an intro rogue_event before rogue_card_selected
            while selected_msg["type"] == "rogue_event":
                selected_msg = ws.receive_json()
            assert selected_msg["type"] == "rogue_card_selected"
            assert selected_msg["card_id"] == picked_id

            # Wait if card was seal -> pick 3 seal points if waiting_seal
            if selected_msg.get("waiting_seal"):
                for sx, sy in ((0, 0), (1, 1), (2, 2)):
                    ws.send_json({"action": "rogue_seal_point", "x": sx, "y": sy})
                    upd = ws.receive_json()
                    assert upd["type"] == "rogue_seal_update"
                done = ws.receive_json()
                assert done["type"] == "rogue_seal_done"

            # Play Black at (3,3), then try occupied point
            ws.send_json({"action": "play", "x": 3, "y": 3})
            state = ws.receive_json()
            while state["type"] in {"rogue_event", "card_impact", "card_evolved"}:
                state = ws.receive_json()
            assert state["type"] == "game_state"
            assert state["board"][3][3] == 1
            assert state["current_player"] == "W"

            ws.send_json({"action": "play", "x": 3, "y": 3})
            occupied_err = ws.receive_json()
            assert occupied_err["type"] == "error"
            assert occupied_err["key"] == "error.move.occupied"

            # Play White at (4,4) and then undo
            ws.send_json({"action": "play", "x": 4, "y": 4})
            state2 = ws.receive_json()
            while state2["type"] in {"rogue_event", "card_impact", "card_evolved"}:
                state2 = ws.receive_json()
            assert state2["board"][4][4] == 2

            # Undo works unless card is no_regret / quickthink
            ws.send_json({"action": "undo"})
            undo_resp = ws.receive_json()
            if picked_id in {"no_regret", "quickthink"}:
                assert undo_resp["type"] == "error"
            else:
                assert undo_resp["type"] == "game_state"
                assert undo_resp["board"][4][4] == 0

            # Resign finishes cleanly
            ws.send_json({"action": "resign"})
            over = ws.receive_json()
            assert over["type"] == "game_over"
            assert over["reason"] == "resign"

        sgf = client.get("/sgf/test-game-1")
        assert sgf.status_code == 200
        assert "SZ[9]" in sgf.text
