"""Tests for the receipt stub endpoint and request-shape rejection.

T-0401 replaced the statement stub with real extraction (its tests are deferred while
tests are paused). The receipt endpoint is still a stub and must return 200 with a valid
response. A body that carries neither or both of filePath/fileUrl is a malformed request:
400 INVALID_REQUEST (was FastAPI's default 422 before T-0401).
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.models import ExtractReceiptResponse

client = TestClient(app)


def test_extract_receipt_stub_returns_a_valid_response() -> None:
    response = client.post(
        "/v1/extract/receipt",
        json={"filePath": "receipts/vendor-01.jpg", "fileType": "image"},
    )
    assert response.status_code == 200
    ExtractReceiptResponse.model_validate(response.json())


def test_extract_statement_rejects_both_file_path_and_file_url() -> None:
    response = client.post(
        "/v1/extract/statement",
        json={
            "filePath": "statements/hdfc-apr.pdf",
            "fileUrl": "https://example.test/x.pdf",
            "fileType": "pdf",
        },
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_extract_statement_rejects_neither_file_path_nor_file_url() -> None:
    response = client.post("/v1/extract/statement", json={"fileType": "pdf"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_extract_receipt_rejects_both_file_path_and_file_url() -> None:
    response = client.post(
        "/v1/extract/receipt",
        json={
            "filePath": "receipts/vendor-01.jpg",
            "fileUrl": "https://example.test/x.jpg",
            "fileType": "image",
        },
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_REQUEST"


def test_extract_receipt_rejects_neither_file_path_nor_file_url() -> None:
    response = client.post("/v1/extract/receipt", json={"fileType": "image"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_REQUEST"
