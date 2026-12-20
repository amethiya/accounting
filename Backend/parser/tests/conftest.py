"""Test-only environment setup.

`app.main` validates FILE_STORAGE_PATH/OCR_ENGINE/LOG_LEVEL at import time
and fails loudly if they're missing (see app/config.py) — that's the
correct behaviour for a real run, but tests need *some* valid values
present before anything imports `app.main`. `conftest.py` is collected by
pytest before test modules, so setting defaults here (only when the
variable isn't already set) makes the suite runnable standalone while still
letting a developer override them via the environment.
"""

from __future__ import annotations

import os

os.environ.setdefault("FILE_STORAGE_PATH", "/tmp/booksERP-parser-tests")
os.environ.setdefault("OCR_ENGINE", "paddle")
os.environ.setdefault("LOG_LEVEL", "INFO")
