"""Tests for GET /health."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_the_exact_documented_shape() -> None:
    response = client.get("/health")
    assert response.status_code == 200

    body = response.json()
    assert set(body.keys()) == {"status", "version", "contract", "ocrEngine"}
    assert body["status"] == "ok"
    assert body["contract"] == "v1"
    assert isinstance(body["version"], str) and body["version"]
    assert isinstance(body["ocrEngine"], str) and body["ocrEngine"]
