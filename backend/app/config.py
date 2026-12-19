"""Application configuration and resource-efficiency limits."""

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
DB_PATH = DATA_DIR / "progress.db"
CONTENT_DIR = ROOT_DIR / "content"
MANIFEST_PATH = CONTENT_DIR / "manifest.json"
LEAN_WORKSPACE_DIR = ROOT_DIR / "lean-workspace"

# Hardware & execution guardrails (Intel i5-11th Gen, RTX 3050 Ti Mobile, 32 GB RAM)
SUBPROCESS_SEMAPHORE_LIMIT = 2
SANDBOX_TIMEOUT_SECONDS = 8
SANDBOX_DEFAULT_MEMORY_MB = 512
SANDBOX_MAX_MEMORY_MB = 1024
SANDBOX_MAX_STDOUT_BYTES = 65_536
