"""The Python half of the parser contract test.

`packages/shared/src/parser-contract.test.ts` validates the SAME shared
fixture against the Zod definitions. Both must pass — this is the
CI-enforced half of the contract-drift defence described in HANDOFF.md
§6.4 and §10 (rule 14: never change the contract on one side only).
"""

from __future__ import annotations

import copy

import pytest
from pydantic import ValidationError

from app.fixtures import load_sample_fixture
from app.models import (
    ExtractReceiptResponse,
    ExtractStatementRequest,
    ExtractStatementResponse,
)


def test_accepts_the_shared_sample_statement_response() -> None:
    fixture = load_sample_fixture()
    ExtractStatementResponse.model_validate(fixture["statementResponse"])


def test_accepts_the_shared_sample_receipt_response() -> None:
    fixture = load_sample_fixture()
    ExtractReceiptResponse.model_validate(fixture["receiptResponse"])


def test_rejects_a_money_value_sent_as_a_number_rather_than_a_decimal_string() -> None:
    fixture = load_sample_fixture()
    broken = copy.deepcopy(fixture["statementResponse"])
    broken["rows"][0]["debit"] = 18500  # JSON number, not a decimal string

    with pytest.raises(ValidationError):
        ExtractStatementResponse.model_validate(broken)


def test_requires_exactly_one_of_file_path_or_file_url() -> None:
    with pytest.raises(ValidationError):
        ExtractStatementRequest.model_validate({"fileType": "pdf"})

    with pytest.raises(ValidationError):
        ExtractStatementRequest.model_validate(
            {
                "fileType": "pdf",
                "filePath": "statements/hdfc-apr.pdf",
                "fileUrl": "https://example.test/x.pdf",
            }
        )

    # Should not raise.
    ExtractStatementRequest.model_validate(
        {"fileType": "pdf", "filePath": "statements/hdfc-apr.pdf"}
    )
