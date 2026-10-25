"""Load a local .env file so ZT_* settings work without manual shell exports.

Looks (in order, first found wins per variable, real environment always wins)
for: ./.env  ·  backend/.env  ·  <repo-root>/.env
Uses python-dotenv if installed, otherwise a tiny built-in parser — V1 must
never fail to start just because a .env could not be read.
"""
from __future__ import annotations
import os
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent          # backend/
_REPO_ROOT = _BACKEND_DIR.parent                               # project root

def candidate_paths() -> list[Path]:
    return [Path.cwd() / ".env", _BACKEND_DIR / ".env", _REPO_ROOT / ".env"]

def _parse(path: Path) -> None:
    try:
        from dotenv import load_dotenv
        load_dotenv(path, override=False)
        return
    except Exception:
        pass
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key, value = key.strip(), value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass

def load_env_files(paths: list[Path] | None = None) -> list[str]:
    """Load the first existing .env found; return list of loaded file paths."""
    for p in (paths if paths is not None else candidate_paths()):
        if p.is_file():
            _parse(p)
            return [str(p)]
    return []
