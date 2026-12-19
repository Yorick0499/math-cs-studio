#!/usr/bin/env python3
"""Compile declarative curriculum files under content/ into content/manifest.json."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import yaml

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONTENT_DIR = ROOT_DIR / "content"

SECTION_METADATA: dict[str, dict[str, dict[str, Any]]] = {
    "math": {
        "foundations": {"title": "Podstawy i logika (Foundations)", "order": 1},
        "algebra": {"title": "Algebra i funkcje (Algebra)", "order": 2},
        "linear-algebra": {"title": "Algebra liniowa (Linear Algebra)", "order": 3},
        "calculus": {"title": "Analiza matematyczna (Calculus)", "order": 4},
        "geometry": {"title": "Geometria 2D i 3D (Geometry)", "order": 5},
        "probability": {"title": "Rachunek prawdopodobieństwa (Probability)", "order": 6},
        "discrete": {"title": "Matematyka dyskretna (Discrete Math)", "order": 7},
    },
    "programming": {
        "python": {"title": "Python i obliczenia naukowe", "order": 1},
        "data-science": {"title": "Data Science i wizualizacja", "order": 2},
        "algorithms": {"title": "Algorytmy, C++ i SQL", "order": 3},
    },
}


def _count_tiers(exercises_path: Path) -> tuple[int, dict[str, int]]:
    tiers = {"1": 0, "2": 0, "3": 0, "4": 0}
    if not exercises_path.exists():
        return 0, tiers
    raw = yaml.safe_load(exercises_path.read_text(encoding="utf-8")) or {}
    exercises = raw.get("exercises", [])
    for item in exercises:
        diff = str(item.get("difficulty", ""))
        if diff in tiers:
            tiers[diff] += 1
    return len(exercises), tiers


def build_manifest(content_dir: Path = DEFAULT_CONTENT_DIR) -> dict[str, Any]:
    """Scan content_dir and build a deterministic curriculum manifest dictionary."""
    topics: list[dict[str, Any]] = []
    tier_totals = {"1": 0, "2": 0, "3": 0, "4": 0}
    total_exercises = 0

    for meta_path in sorted(content_dir.rglob("meta.yaml")):
        topic_dir = meta_path.parent
        meta = yaml.safe_load(meta_path.read_text(encoding="utf-8")) or {}
        rel_dir = topic_dir.relative_to(content_dir).as_posix()
        ex_count, tiers = _count_tiers(topic_dir / "exercises.yaml")
        total_exercises += ex_count
        for k, v in tiers.items():
            tier_totals[k] += v

        proofs_dir = topic_dir / "proofs"
        has_lean = proofs_dir.is_dir() and any(proofs_dir.glob("*.lean"))

        topics.append(
            {
                "id": meta["id"],
                "title": meta["title"],
                "domain": meta["domain"],
                "section": meta["section"],
                "order": int(meta.get("order", 1)),
                "summary": meta.get("summary", ""),
                "prerequisites": list(meta.get("prerequisites", [])),
                "estimated_minutes": int(meta.get("estimated_minutes", 30)),
                "tags": list(meta.get("tags", [])),
                "path": rel_dir,
                "exercise_count": ex_count,
                "tiers": tiers,
                "has_lean_proofs": has_lean,
            }
        )

    topics.sort(
        key=lambda t: (
            0 if t["domain"] == "math" else 1,
            SECTION_METADATA.get(t["domain"], {}).get(t["section"], {}).get("order", 99),
            t["order"],
            t["id"],
        )
    )

    sections: list[dict[str, Any]] = []
    for domain, sec_map in SECTION_METADATA.items():
        for sec_slug, sec_info in sorted(sec_map.items(), key=lambda kv: kv[1]["order"]):
            sec_topics = [
                t for t in topics if t["domain"] == domain and t["section"] == sec_slug
            ]
            sec_tiers = {"1": 0, "2": 0, "3": 0, "4": 0}
            for t in sec_topics:
                for k, v in t["tiers"].items():
                    sec_tiers[k] += v
            sections.append(
                {
                    "domain": domain,
                    "slug": sec_slug,
                    "title": sec_info["title"],
                    "order": sec_info["order"],
                    "topic_count": len(sec_topics),
                    "exercise_count": sum(t["exercise_count"] for t in sec_topics),
                    "tiers": sec_tiers,
                }
            )

    return {
        "schema_version": 1,
        "sections": sections,
        "topics": topics,
        "stats": {
            "total_topics": len(topics),
            "total_exercises": total_exercises,
            "tier_totals": tier_totals,
        },
    }


def write_manifest(
    content_dir: Path = DEFAULT_CONTENT_DIR, output_path: Path | None = None
) -> Path:
    """Compile and write content/manifest.json."""
    target = output_path or (content_dir / "manifest.json")
    manifest = build_manifest(content_dir)
    target.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return target


def main() -> int:
    target = write_manifest(DEFAULT_CONTENT_DIR)
    manifest = json.loads(target.read_text(encoding="utf-8"))
    stats = manifest["stats"]
    print(
        f"Built {target.relative_to(ROOT_DIR)}: "
        f"{stats['total_topics']} topics, {stats['total_exercises']} exercises."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
