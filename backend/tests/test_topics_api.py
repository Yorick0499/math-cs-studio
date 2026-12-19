"""Tests for GET /api/topics/{topic_id:path} and path-traversal protection."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.routes.topics import resolve_safe_topic_dir


def test_get_seed_topic_endpoint() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/topics/math/algebra/functions-intro")
        assert resp.status_code == 200
        payload = resp.json()
        assert payload["id"] == "math/algebra/functions-intro"
        assert payload["meta"]["domain"] == "math"
        assert payload["meta"]["section"] == "algebra"
        assert "<Motivation" in payload["theory_mdx"]
        assert "<FormalDef" in payload["theory_mdx"]
        summary = payload["exercises_summary"]
        assert summary["total"] >= 2
        assert sum(summary["tiers"].values()) == summary["total"]


def test_get_linked_dependent_topic_endpoint() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/topics/math/calculus/limits-intro")
        assert resp.status_code == 200
        payload = resp.json()
        assert payload["id"] == "math/calculus/limits-intro"
        assert "math/algebra/functions-intro" in payload["meta"]["prerequisites"]


def test_get_missing_topic_returns_404() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/topics/math/calculus/does-not-exist")
        assert resp.status_code == 404


@pytest.mark.parametrize(
    "malicious_id",
    [
        "../backend/app/config.py",
        "math/../../etc/passwd",
        "math/algebra/..%2f..%2fREADME.md",
        "math\\algebra\\functions-intro",
        "secret/algebra/functions-intro",
        "math/algebra",
        "math/algebra/functions-intro/extra",
        "math/algebra/UPPERCASE",
    ],
)
def test_resolve_safe_topic_dir_blocks_traversal_and_invalid_ids(
    malicious_id: str, tmp_path: Path
) -> None:
    with pytest.raises(HTTPException) as exc_info:
        resolve_safe_topic_dir(malicious_id, content_dir=tmp_path)
    assert exc_info.value.status_code == 400


def test_http_endpoint_blocks_encoded_traversal() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/topics/math/algebra/%2e%2e/%2e%2e/README.md")
        assert resp.status_code == 400


def test_symlink_escape_blocked(tmp_path: Path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    content_root = tmp_path / "content"
    section_dir = content_root / "math" / "algebra"
    section_dir.mkdir(parents=True)
    escape_link = section_dir / "escape-topic"
    escape_link.symlink_to(outside)

    with pytest.raises(HTTPException) as exc_info:
        resolve_safe_topic_dir("math/algebra/escape-topic", content_dir=content_root)
    assert exc_info.value.status_code == 400
