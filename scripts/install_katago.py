"""Cross-platform KataGo & neural net downloader for rogue-go-arena."""

from __future__ import annotations

import platform
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
KATAGO_DIR = ROOT / "katago"
KATAGO_VERSION = "v1.16.4"
KATAGO_RELEASE_BASE = f"https://github.com/lightvector/KataGo/releases/download/{KATAGO_VERSION}"

MODEL_URLS = [
    ("kata1-b18c384nbt (~100MB, balanced)", "https://media.katago.org/kata1-b18c384nbt-s9996604160-d4316597426.bin.gz"),
    ("kata1-b28c512nbt (backup)", "https://media.katago.org/kata1-b28c512nbt-s8334800896-d3994671872.bin.gz"),
]


def _progress(count: int, block_size: int, total_size: int) -> None:
    if total_size <= 0:
        print(f"\r  Downloaded {count * block_size // (1024 * 1024)} MB...", end="", flush=True)
        return
    pct = min(100, count * block_size * 100 // total_size)
    mb = count * block_size // (1024 * 1024)
    total_mb = total_size // (1024 * 1024)
    print(f"\r  [{pct:3d}%] {mb}/{total_mb} MB", end="", flush=True)


def _download(url: str, dest: Path, label: str) -> bool:
    print(f"\nDownloading {label}:\n  {url}")
    try:
        urllib.request.urlretrieve(url, dest, reporthook=_progress)
        print()
        return True
    except Exception as exc:
        print(f"\nDownload failed: {exc}")
        dest.unlink(missing_ok=True)
        return False


def ensure_engine() -> bool:
    system = platform.system()
    if system == "Darwin":
        if shutil.which("katago") or (KATAGO_DIR / "katago").exists():
            print(f"KataGo binary found: {shutil.which('katago') or (KATAGO_DIR / 'katago')}")
            return True
        print("macOS detected: install KataGo via Homebrew for native Apple Silicon Metal acceleration:")
        print("  brew install katago")
        return False

    if system == "Linux":
        if shutil.which("katago") or (KATAGO_DIR / "katago").exists():
            print(f"KataGo binary found: {shutil.which('katago') or (KATAGO_DIR / 'katago')}")
            return True
        print("Linux detected: install `katago` via your package manager or place the binary in katago/katago")
        return False

    if system == "Windows":
        assets = [
            ("KataGo OpenCL (Windows x64)", f"{KATAGO_RELEASE_BASE}/katago-{KATAGO_VERSION}-opencl-windows-x64.zip", "katago_opencl.exe"),
            ("KataGo CPU Eigen (Windows x64)", f"{KATAGO_RELEASE_BASE}/katago-{KATAGO_VERSION}-eigen-windows-x64.zip", "katago_cpu.exe"),
        ]
        ok = True
        for label, url, exe_name in assets:
            exe_path = KATAGO_DIR / exe_name
            if exe_path.exists():
                print(f"Found {exe_name}")
                continue
            zip_path = KATAGO_DIR / f"{exe_name}.zip"
            if not _download(url, zip_path, label):
                ok = False
                continue
            staging = KATAGO_DIR / "_extract_tmp"
            shutil.rmtree(staging, ignore_errors=True)
            staging.mkdir(parents=True, exist_ok=True)
            try:
                with zipfile.ZipFile(zip_path) as zf:
                    zf.extractall(staging)
                for item in staging.rglob("*"):
                    if not item.is_file():
                        continue
                    if item.name == "katago.exe":
                        shutil.move(str(item), str(KATAGO_DIR / exe_name))
                    elif item.suffix.lower() == ".dll" or item.name in {"cacert.pem", "README.txt", "README.md"}:
                        shutil.move(str(item), str(KATAGO_DIR / item.name))
            finally:
                shutil.rmtree(staging, ignore_errors=True)
                zip_path.unlink(missing_ok=True)
            ok = ok and exe_path.exists()
        return ok

    print(f"Unsupported OS for automated binary download: {system}", file=sys.stderr)
    return False


def ensure_model() -> bool:
    model_file = KATAGO_DIR / "model.bin.gz"
    if model_file.exists() and model_file.stat().st_size > 1_000_000:
        print(f"Found model: {model_file}")
        return True
    for label, url in MODEL_URLS:
        tmp = KATAGO_DIR / "model.bin.gz.tmp"
        if _download(url, tmp, label):
            shutil.move(str(tmp), str(model_file))
            print(f"Saved model: {model_file}")
            return True
    return False


def main() -> int:
    KATAGO_DIR.mkdir(parents=True, exist_ok=True)
    engine_ok = ensure_engine()
    model_ok = ensure_model()
    return 0 if (engine_ok and model_ok) else 1


if __name__ == "__main__":
    raise SystemExit(main())
