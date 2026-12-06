from __future__ import annotations

import argparse
import logging
import secrets
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from collections.abc import Sequence
from pathlib import Path

import uvicorn

_REPO_ROOT = Path(__file__).resolve().parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from app.api.app import create_app  # noqa: E402
from app.api.container import AppContainer  # noqa: E402
from app.engine.paths import resolve_user_katago_paths  # noqa: E402


def _configure_logging() -> Path:
    paths = resolve_user_katago_paths()
    paths.logs_dir.mkdir(parents=True, exist_ok=True)
    log_file = paths.logs_dir / "launcher.log"
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
        handlers=[
            logging.FileHandler(log_file, encoding="utf-8"),
            logging.StreamHandler(sys.stdout),
        ],
    )
    return log_file


def _find_free_port(preferred: int = 8000, host: str = "127.0.0.1") -> int:
    for port in (preferred, *range(preferred + 1, preferred + 20), 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind((host, port))
                return int(sock.getsockname()[1])
            except OSError:
                continue
    return preferred


def _wait_for_server(url: str, timeout: float = 15.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/status", timeout=1.5) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Rogue Go Arena desktop launcher")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-katago", action="store_true")
    parser.add_argument("--cpu", action="store_true")
    parser.add_argument("--browser", action="store_true", help="Open system browser instead of webview")
    args, _unknown = parser.parse_known_args(argv)

    log_file = _configure_logging()
    repo_root = Path(__file__).resolve().parent
    port = _find_free_port(args.port, args.host)
    url = f"http://127.0.0.1:{port}"
    control_token = secrets.token_urlsafe(24)

    server_ref: dict[str, uvicorn.Server | None] = {"server": None}
    window_ref: dict[str, object | None] = {"window": None}
    stop_event = threading.Event()

    def _request_shutdown() -> dict[str, object]:
        stop_event.set()
        srv = server_ref.get("server")
        if srv is not None:
            srv.should_exit = True
        win = window_ref.pop("window", None)
        if win is not None:
            destroy = getattr(win, "destroy", None)
            if callable(destroy):
                try:
                    destroy()
                except Exception:
                    pass
        return {"ok": True}

    def _on_window_closed() -> None:
        window_ref["window"] = None
        _request_shutdown()

    container = AppContainer(
        repo_root=repo_root,
        host=args.host,
        port=port,
        no_katago=bool(args.no_katago),
        cpu_mode=bool(args.cpu),
        control_token=control_token,
        shutdown_callback=_request_shutdown,
    )
    app = create_app(container)
    config = uvicorn.Config(app, host=args.host, port=port, log_level="warning")
    server = uvicorn.Server(config)
    server_ref["server"] = server

    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    if not _wait_for_server(url):
        logging.error("Backend server did not become ready in time (see %s)", log_file)
        _request_shutdown()
        return 1

    logging.info("Rogue Go Arena listening on %s (log: %s)", url, log_file)
    if not args.browser:
        try:
            import webview  # type: ignore[import-untyped]

            window = webview.create_window("Rogue Go Arena", url, width=1280, height=820, min_size=(840, 600))
            window_ref["window"] = window
            window.events.closed += _on_window_closed
            webview.start()
            window_ref["window"] = None
            _request_shutdown()
            thread.join(timeout=5)
            return 0
        except Exception as exc:
            logging.info("pywebview unavailable (%s); falling back to default browser", exc)

    webbrowser.open(url)
    try:
        while not stop_event.wait(0.5) and thread.is_alive():
            pass
    except KeyboardInterrupt:
        _request_shutdown()
    thread.join(timeout=5)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
