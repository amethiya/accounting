"""Loads the shared fixture the Phase 1 stub routes serve.

Reading the SAME file `packages/shared/fixtures/parser-sample.json` that the
Node-side contract test reads means the stub responses and the Python
contract test can never drift from each other by construction (see
tests/test_contract.py and packages/shared/src/parser-contract.test.ts).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

# This file lives at services/parser/app/fixtures.py; the repo root is three
# directories up from app/.
_REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURE_PATH = _REPO_ROOT / "packages" / "shared" / "fixtures" / "parser-sample.json"


@lru_cache
def load_sample_fixture() -> dict[str, Any]:
    """Load and cache the shared fixture.

    Fails loudly if the fixture is missing rather than serving invented
    data — called once at application startup (see app.main.create_app),
    so a missing fixture is a startup failure, not a per-request 500.
    """
    if not FIXTURE_PATH.is_file():
        raise RuntimeError(
            f"Shared parser fixture not found at {FIXTURE_PATH}. The stub "
            "endpoints have no other source of data — see HANDOFF.md §6.4 "
            "and packages/shared/fixtures/parser-sample.json."
        )
    with FIXTURE_PATH.open("r", encoding="utf-8") as handle:
        return json.load(handle)  # type: ignore[no-any-return]


def sample_statement_response() -> dict[str, Any]:
    """The `statementResponse` half of the shared fixture."""
    return load_sample_fixture()["statementResponse"]  # type: ignore[no-any-return]


def sample_receipt_response() -> dict[str, Any]:
    """The `receiptResponse` half of the shared fixture."""
    return load_sample_fixture()["receiptResponse"]  # type: ignore[no-any-return]
