"""The extractor protocol every file-type extractor implements.

An extractor turns one file on local disk into extracted statement data. It
knows nothing about companies, ledgers, parties, or vouchers — only bytes in,
structured rows out (HANDOFF.md §2.1). `app/banks/registry.py` selects which
extractor/bank-parser combination handles a given file.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from app.models import ExtractStatementResponse


@runtime_checkable
class Extractor(Protocol):
    """A callable that extracts statement rows from a single local file."""

    def extract(
        self,
        file_path: str,
        *,
        bank_hint: str | None = None,
        password: str | None = None,
    ) -> ExtractStatementResponse:
        """Extract transaction rows from `file_path`.

        Raises NotImplementedError in every Phase 1 implementation — see
        digital_pdf.py, scanned.py and spreadsheet.py. Real implementations
        land in Phase 4 (HANDOFF.md §8).
        """
        ...
