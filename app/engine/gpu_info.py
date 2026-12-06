from __future__ import annotations

import platform
import re
import subprocess
import sys
from collections.abc import Awaitable, Callable, Sequence
from typing import Any

from app.config.gpu_tiers import GPU_TIER_PATTERNS, GPU_TIERS

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
ExecutorFn = Callable[..., Awaitable[Any]]


def default_gpu_info() -> dict[str, Any]:
    return {
        "name": "Unknown",
        "vram_mb": 0,
        "tier": 1,
        "default_rank": "3k",
        "slow_from": "1k",
        "tier_label": "未知",
    }


def classify_gpu_tier(
    gpu_name: str,
    vram_mb: int,
    *,
    tier_patterns: Sequence[tuple[str, int]] = GPU_TIER_PATTERNS,
) -> int:
    for pattern, tier in tier_patterns:
        if re.search(pattern, gpu_name, re.IGNORECASE):
            return tier
    if vram_mb >= 10000:
        return 4
    if vram_mb >= 6000:
        return 3
    if vram_mb >= 3000:
        return 2
    return 1


def detect_gpu_info(
    *,
    check_output_fn: Callable[..., bytes] = subprocess.check_output,
    tier_patterns: Sequence[tuple[str, int]] = GPU_TIER_PATTERNS,
    tiers: dict[int, tuple[str, str, str]] = GPU_TIERS,
) -> dict[str, Any]:
    """Detect Metal (Apple Silicon), NVIDIA CUDA/OpenCL GPU, or CPU fallback."""
    result = default_gpu_info()
    if sys.platform == "darwin" and platform.machine() == "arm64":
        chip_name = "Apple Silicon Metal"
        try:
            brand = (
                check_output_fn(["sysctl", "-n", "machdep.cpu.brand_string"], timeout=3)
                .decode("utf-8", errors="replace")
                .strip()
            )
            if brand:
                chip_name = f"{brand} (Metal)"
        except Exception:
            pass
        rank, slow_from, _ = tiers[3]
        result.update(
            {
                "name": chip_name,
                "vram_mb": 8192,
                "tier": 3,
                "default_rank": rank,
                "slow_from": slow_from,
                "tier_label": "Apple Metal",
            }
        )
        return result

    try:
        out = (
            check_output_fn(
                ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                timeout=8,
                creationflags=_CREATE_NO_WINDOW,
            )
            .decode("utf-8", errors="replace")
            .strip()
        )
        if not out:
            return result
        parts = out.split("\n")[0].split(",")
        gpu_name = parts[0].strip()
        vram = int(float(parts[1].strip())) if len(parts) > 1 else 0
        tier = classify_gpu_tier(gpu_name, vram, tier_patterns=tier_patterns)
        rank, slow_from, label = tiers[tier]
        result.update(
            {
                "name": gpu_name,
                "vram_mb": vram,
                "tier": tier,
                "default_rank": rank,
                "slow_from": slow_from,
                "tier_label": label,
            }
        )
    except Exception:
        pass
    return result


class CachedGpuInfo:
    def __init__(self, detect_fn: Callable[[], dict[str, Any]] = detect_gpu_info) -> None:
        self._detect_fn = detect_fn
        self._cache: dict[str, Any] = {}

    def detect(self) -> dict[str, Any]:
        if not self._cache:
            self._cache.update(self._detect_fn())
        return self._cache

    def clear(self) -> None:
        self._cache.clear()


def apply_runtime_gpu_overrides(
    gpu_info: dict[str, Any],
    *,
    cpu_mode: bool,
    large_model: bool,
) -> dict[str, Any]:
    result = dict(gpu_info)
    result["cpu_mode"] = cpu_mode
    result["large_model"] = large_model
    if cpu_mode:
        result["default_rank"] = "5k"
        result["slow_from"] = "1k"
        result["tier_label"] = "CPU模式"
    return result


async def runtime_gpu_info_payload(
    *,
    detector: CachedGpuInfo,
    run_in_executor: ExecutorFn,
    cpu_mode_fn: Callable[[], bool],
    large_model_fn: Callable[[], bool],
) -> dict[str, Any]:
    info = await run_in_executor(detector.detect)
    return apply_runtime_gpu_overrides(
        info,
        cpu_mode=cpu_mode_fn(),
        large_model=large_model_fn(),
    )
