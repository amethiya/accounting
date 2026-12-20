"""Resolves a request's `filePath` (a storage KEY) to a file under FILE_STORAGE_PATH.

Everything that is not a plain relative key inside the root returns `FILE_NOT_FOUND`
with one identical message, so a caller cannot probe which paths exist.
"""

from __future__ import annotations

from pathlib import Path, PurePosixPath, PureWindowsPath

from app.config import get_settings
from app.errors import ParserError

_NOT_FOUND = "The file could not be found in storage."


def resolve_storage_path(key: str) -> Path:
    if "\x00" in key:
        raise ParserError("FILE_NOT_FOUND", _NOT_FOUND)
    posix = PurePosixPath(key)
    windows = PureWindowsPath(key)
    if posix.is_absolute() or windows.is_absolute() or windows.drive or key.startswith("\\"):
        raise ParserError("FILE_NOT_FOUND", _NOT_FOUND)
    if ".." in posix.parts or ".." in windows.parts:
        raise ParserError("FILE_NOT_FOUND", _NOT_FOUND)

    root = get_settings().file_storage_root
    try:
        candidate = (root / key).resolve()
    except (OSError, RuntimeError, ValueError) as exc:
        raise ParserError("FILE_NOT_FOUND", _NOT_FOUND) from exc
    if not candidate.is_relative_to(root) or not candidate.is_file():
        raise ParserError("FILE_NOT_FOUND", _NOT_FOUND)
    return candidate
