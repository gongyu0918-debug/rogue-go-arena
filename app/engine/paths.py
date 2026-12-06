from __future__ import annotations

import json
import os
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

try:
    from platformdirs import user_data_dir
except ImportError:  # pragma: no cover - stdlib fallback for minimal embedded Python
    def user_data_dir(appname: str, appauthor: str | bool | None = None) -> str:
        del appauthor
        if sys.platform == "darwin":
            return str(Path.home() / "Library" / "Application Support" / appname)
        if sys.platform == "win32":
            base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
            return str(Path(base) / appname)
        base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
        return str(Path(base) / appname)

APP_DIR_NAME = "rogue-go-arena"
DEFAULT_IDLE_TIMEOUT_SECONDS = 300.0
ENV_IDLE_TIMEOUT_SECONDS = "ROGUE_GO_ENGINE_IDLE_TIMEOUT_SECONDS"
ENV_DATA_DIR = "ROGUE_GO_DATA_DIR"
ENV_KATAGO_MODEL = "ROGUE_GO_KATAGO_MODEL"
SETTINGS_KEY = "engine_idle_timeout_seconds"


@dataclass(frozen=True)
class UserKataGoPaths:
    data_dir: Path
    katago_dir: Path
    home_dir: Path
    runtime_config_dir: Path
    settings_path: Path
    logs_dir: Path


def resolve_user_katago_paths() -> UserKataGoPaths:
    override = os.environ.get(ENV_DATA_DIR, "").strip()
    data_dir = Path(override) if override else Path(user_data_dir(APP_DIR_NAME, appauthor=False))
    return UserKataGoPaths(
        data_dir=data_dir,
        katago_dir=data_dir / "katago",
        home_dir=data_dir / "katago_home",
        runtime_config_dir=data_dir / "katago_runtime",
        settings_path=data_dir / "settings.json",
        logs_dir=data_dir / "logs",
    )


def ensure_user_katago_dirs(paths: UserKataGoPaths) -> None:
    for path in (
        paths.data_dir,
        paths.katago_dir,
        paths.home_dir,
        paths.runtime_config_dir,
        paths.logs_dir,
    ):
        path.mkdir(parents=True, exist_ok=True)


def write_runtime_analysis_config(source_config: Path, paths: UserKataGoPaths) -> Path:
    ensure_user_katago_dirs(paths)
    runtime_path = paths.runtime_config_dir / f"{source_config.stem}_runtime.cfg"
    content = source_config.read_text(encoding="utf-8", errors="ignore")
    home_dir = paths.home_dir.as_posix()
    if re.search(r"(?m)^\s*#?\s*homeDataDir\s*=", content):
        content = re.sub(
            r"(?m)^\s*#?\s*homeDataDir\s*=.*$",
            f"homeDataDir = {home_dir}",
            content,
            count=1,
        )
    else:
        content = content.rstrip() + f"\n\nhomeDataDir = {home_dir}\n"
    runtime_path.write_text(content, encoding="utf-8")
    return runtime_path


def find_katago_candidates(
    repo_root: Path,
    paths: UserKataGoPaths | None = None,
    *,
    cpu_only: bool = False,
) -> list[tuple[str, Path, Path]]:
    """Return ordered `(backend_label, binary_path, analysis_cfg_path)` candidates."""
    user_paths = paths or resolve_user_katago_paths()
    gpu_cfg = repo_root / "katago" / "analysis.cfg"
    cpu_cfg = repo_root / "katago" / "analysis_cpu.cfg"
    if not cpu_cfg.exists():
        cpu_cfg = gpu_cfg
    preferred_cfg = cpu_cfg if cpu_only else gpu_cfg

    raw: list[tuple[str, Path, Path]] = []
    if sys.platform == "win32":
        search_dirs = [repo_root / "katago", user_paths.katago_dir]
        specs = (
            [("CPU", "katago_cpu.exe", cpu_cfg), ("KataGo", "katago.exe", cpu_cfg)]
            if cpu_only
            else [
                ("CUDA", "katago_cuda.exe", gpu_cfg),
                ("OpenCL", "katago_opencl.exe", gpu_cfg),
                ("CPU", "katago_cpu.exe", cpu_cfg),
                ("KataGo", "katago.exe", gpu_cfg),
            ]
        )
        for base in search_dirs:
            for backend, name, cfg in specs:
                raw.append((backend, base / name, cfg))
    else:
        backend_label = "CPU" if cpu_only else ("Metal" if sys.platform == "darwin" else "KataGo")
        which_bin = shutil.which("katago")
        if which_bin:
            raw.append((backend_label, Path(which_bin), preferred_cfg))
        for candidate in (
            Path("/opt/homebrew/bin/katago"),
            Path("/usr/local/bin/katago"),
            repo_root / "katago" / "katago",
            user_paths.katago_dir / "katago",
        ):
            raw.append((backend_label, candidate, preferred_cfg))

    seen: set[Path] = set()
    candidates: list[tuple[str, Path, Path]] = []
    for backend, binary, cfg in raw:
        if not binary.exists() or not binary.is_file() or not cfg.exists():
            continue
        resolved = binary.resolve()
        if resolved in seen:
            continue
        seen.add(resolved)
        candidates.append((backend, binary, cfg))
    return candidates


def _list_models(repo_root: Path, user_paths: UserKataGoPaths) -> list[Path]:
    dirs = [repo_root / "katago", user_paths.katago_dir]
    if sys.platform == "darwin":
        dirs.extend([Path("/opt/homebrew/share/katago"), Path("/usr/local/share/katago")])
    found: list[Path] = []
    seen: set[Path] = set()
    for folder in dirs:
        if not folder.exists():
            continue
        for item in sorted(folder.glob("*.bin.gz")):
            if not item.is_file() or item.stat().st_size < 100_000:
                continue
            resolved = item.resolve()
            if resolved in seen:
                continue
            seen.add(resolved)
            found.append(item)
    return found


def find_katago_model(
    repo_root: Path,
    paths: UserKataGoPaths | None = None,
) -> Path | None:
    env_model = os.environ.get(ENV_KATAGO_MODEL, "").strip()
    if env_model:
        candidate = Path(env_model)
        if candidate.is_file():
            return candidate

    user_paths = paths or resolve_user_katago_paths()
    models = _list_models(repo_root, user_paths)
    if not models:
        return None
    for preferred_name in ("model.bin.gz",):
        for item in models:
            if item.name == preferred_name:
                return item
    # Prefer the largest valid neural network weights when multiple exist.
    return max(models, key=lambda p: p.stat().st_size)


def has_large_model(repo_root: Path, paths: UserKataGoPaths | None = None) -> bool:
    user_paths = paths or resolve_user_katago_paths()
    for model in _list_models(repo_root, user_paths):
        lower = model.name.lower()
        if any(tag in lower for tag in ("b18", "b28", "b40", "large")) or model.stat().st_size >= 60_000_000:
            return True
    return False


def normalize_idle_timeout_seconds(value: Any) -> float:
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return DEFAULT_IDLE_TIMEOUT_SECONDS
    if seconds <= 0:
        return 0.0
    return min(24 * 60 * 60, max(1.0, seconds))


def load_idle_timeout_seconds(settings_path: Path) -> float:
    env_value = os.environ.get(ENV_IDLE_TIMEOUT_SECONDS)
    if env_value is not None:
        return normalize_idle_timeout_seconds(env_value)
    try:
        payload = json.loads(settings_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return DEFAULT_IDLE_TIMEOUT_SECONDS
    return normalize_idle_timeout_seconds(payload.get(SETTINGS_KEY))


def save_idle_timeout_seconds(settings_path: Path, value: Any) -> float:
    seconds = normalize_idle_timeout_seconds(value)
    try:
        payload = json.loads(settings_path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            payload = {}
    except (OSError, json.JSONDecodeError):
        payload = {}
    payload[SETTINGS_KEY] = seconds
    settings_path.parent.mkdir(parents=True, exist_ok=True)
    settings_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True),
        encoding="utf-8",
    )
    return seconds
