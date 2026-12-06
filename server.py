from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import uvicorn

_REPO_ROOT = Path(__file__).resolve().parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from app.api.app import create_app  # noqa: E402
from app.api.container import AppContainer  # noqa: E402


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Rogue Go Arena server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-katago", action="store_true", help="Start server without KataGo engine")
    parser.add_argument("--cpu", action="store_true", help="Force CPU KataGo config")
    parser.add_argument("--open-browser", action="store_true", help="Print local & LAN URLs on startup")
    return parser.parse_args(argv)


def build_container(args: argparse.Namespace) -> AppContainer:
    repo_root = Path(__file__).resolve().parent
    return AppContainer(
        repo_root=repo_root,
        host=args.host,
        port=args.port,
        no_katago=bool(args.no_katago),
        cpu_mode=bool(args.cpu),
        control_token=os.environ.get("ROGUE_GO_CONTROL_TOKEN") or None,
    )


def create_server_app(argv: Sequence[str] | None = None) -> Any:
    return create_app(build_container(parse_args(argv)))


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    container = build_container(args)
    app = create_app(container)
    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        log_level="info",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
