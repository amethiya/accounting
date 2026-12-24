"""Service configuration, read from the environment and validated at startup.

Only these variables are recognised here (HANDOFF.md §11, "Parser env
vars"; OCR_MODEL_DIR is optional, T-1502): FILE_STORAGE_PATH, OCR_ENGINE, LOG_LEVEL.
The service must fail loudly and immediately if a required one is missing or malformed — never
fall back to a silently guessed default for something that changes runtime
behaviour.

No database URL, queue URL, or credential of any kind is read here. If one
ever needs to be, that is the boundary rule being violated (HANDOFF.md
§2.1) and the change should be rejected, not made.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError, field_validator

_VALID_OCR_ENGINES = {"paddle", "tesseract", "none"}
_VALID_LOG_LEVELS = {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}

# app/config.py -> app -> parser -> Backend -> <repo root>. Same anchor fixtures.py uses.
REPO_ROOT = Path(__file__).resolve().parents[3]

#: Statement limits (T-0401). Constants, not env vars: the service recognises only
#: the three environment variables above.
STATEMENT_MAX_PAGES = 500
STATEMENT_MAX_ROWS = 50_000

#: Receipt limits (T-1502).
RECEIPT_READ_PAGES = 3
RECEIPT_MAX_PAGES = 10


class Settings(BaseModel):
    """Validated environment configuration for the running process.

    file_storage_path: local directory both Node and the parser read files
        from. Node passes a path (or key) into that directory, never file
        bytes (HANDOFF §6.4). Unused by the Phase 1 stub endpoints, but
        still validated at startup so a missing value is caught early
        rather than when the first real extractor needs it in Phase 4.
    ocr_engine: name of the OCR engine reported on /health (e.g. "paddle",
        "tesseract"). The engine itself is not wired up until Phase 4;
        this only labels the stub.
    log_level: stdlib logging level name, case-insensitive on input.
    """

    file_storage_path: str = Field(min_length=1)
    ocr_engine: str = Field(min_length=1)
    log_level: str = "INFO"
    #: Optional directory of local OCR model files (T-1502 D3). Nothing is downloaded
    #: while serving a request.
    ocr_model_dir: str | None = None

    @property
    def file_storage_root(self) -> Path:
        """Absolute storage root. A relative FILE_STORAGE_PATH resolves against the
        repo root, never the process cwd (M2-D12)."""
        configured = Path(self.file_storage_path).expanduser()
        if not configured.is_absolute():
            configured = REPO_ROOT / configured
        return configured.resolve()

    @field_validator("ocr_engine")
    @classmethod
    def _valid_engine(cls, value: str) -> str:
        normalised = value.strip().lower()
        if normalised not in _VALID_OCR_ENGINES:
            raise ValueError(f"OCR_ENGINE must be one of {sorted(_VALID_OCR_ENGINES)}")
        return normalised

    @field_validator("log_level")
    @classmethod
    def _normalise_log_level(cls, value: str) -> str:
        normalised = value.strip().upper()
        if normalised not in _VALID_LOG_LEVELS:
            raise ValueError(f"LOG_LEVEL must be one of {sorted(_VALID_LOG_LEVELS)}, got {value!r}")
        return normalised


def _load_settings() -> Settings:
    try:
        return Settings(
            file_storage_path=os.environ.get("FILE_STORAGE_PATH", ""),
            ocr_engine=os.environ.get("OCR_ENGINE", ""),
            log_level=os.environ.get("LOG_LEVEL", "INFO"),
            ocr_model_dir=os.environ.get("OCR_MODEL_DIR") or None,
        )
    except ValidationError as exc:
        raise RuntimeError(
            f"Invalid parser service configuration — check FILE_STORAGE_PATH, "
            f"OCR_ENGINE and LOG_LEVEL in the environment:\n{exc}"
        ) from exc


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide validated settings, loading them once."""
    return _load_settings()
