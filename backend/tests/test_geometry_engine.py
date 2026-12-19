"""Unit tests for the 2D/3D Geometry Verification Engine and /api/verify/geometry API."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.db.database import init_db
from app.engines.geometry_verifier import verify_geometry
from app.main import app


def test_collinear_2d_pass_and_fail() -> None:
    expected = {"type": "collinear", "points": ["A", "B", "C"], "tolerance": 0.05}
    pass_res = verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [2, 4], "C": [-1, -2]}},
        expected,
    )
    assert pass_res.passed is True
    assert pass_res.engine == "geometry"
    assert pass_res.status == "ok"

    fail_res = verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [2, 4], "C": [1, 0]}},
        expected,
    )
    assert fail_res.passed is False
    assert fail_res.status == "failed"

    # Degenerate coincident points must fail by default
    degenerate_res = verify_geometry(
        "geometry_2d",
        {"points": {"A": [1, 1], "B": [1, 1], "C": [3, 5]}},
        expected,
    )
    assert degenerate_res.passed is False


def test_parallel_and_perpendicular_2d() -> None:
    par_expected = {"type": "parallel", "a": ["A", "B"], "b": ["C", "D"], "tolerance": 0.02}
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [2, 1], "C": [1, 3], "D": [5, 5]}},
        par_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [2, 1], "C": [1, 3], "D": [2, 5]}},
        par_expected,
    ).passed is False

    # Same direction requirement
    same_dir_expected = {
        "type": "parallel",
        "a": "u",
        "b": "v",
        "same_direction": True,
        "tolerance": 0.02,
    }
    assert verify_geometry(
        "geometry_2d", {"vectors": {"u": [2, 4], "v": [1, 2]}}, same_dir_expected
    ).passed is True
    assert verify_geometry(
        "geometry_2d", {"vectors": {"u": [2, 4], "v": [-1, -2]}}, same_dir_expected
    ).passed is False

    # Perpendicular
    perp_expected = {"type": "perpendicular", "a": ["A", "B"], "b": ["A", "C"], "tolerance": 0.02}
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [3, 1], "C": [-1, 3]}},
        perp_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [3, 1], "C": [1, 3]}},
        perp_expected,
    ).passed is False


def test_area_2d_polygon_and_vectors() -> None:
    tri_expected = {"type": "area", "points": ["A", "B", "C"], "target": 6.0, "tolerance": 0.05}
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [4, 0], "C": [0, 3]}},
        tri_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [4, 0], "C": [0, 4]}},
        tri_expected,
    ).passed is False

    # Parallelogram from vectors
    para_expected = {
        "type": "area",
        "vectors": ["u", "v"],
        "shape": "parallelogram",
        "target": 10.0,
        "tolerance": 0.05,
    }
    assert verify_geometry(
        "geometry_2d",
        {"vectors": {"u": [2, 0], "v": [1, 5]}},
        para_expected,
    ).passed is True


def test_distance_midpoint_point_on_line_and_point_at() -> None:
    snap = {"points": {"A": [0, 0], "B": [6, 8], "M": [3, 4], "P": [2, 5]}}
    assert verify_geometry(
        "geometry_2d",
        snap,
        {"type": "distance", "p1": "A", "p2": "B", "target": 10.0, "tolerance": 0.01},
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        snap,
        {"type": "midpoint", "point": "M", "p1": "A", "p2": "B", "tolerance": 0.01},
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        snap,
        {"type": "point_at", "point": "P", "target": [2, 5], "tolerance": 0.01},
    ).passed is True
    # Line 2x - y + 1 = 0 passes through P=(2, 5)
    assert verify_geometry(
        "geometry_2d",
        snap,
        {"type": "point_on_line", "point": "P", "coefficients": [2, -1, 1], "tolerance": 0.01},
    ).passed is True
    assert verify_geometry(
        "geometry_2d",
        snap,
        {"type": "point_on_line", "point": "M", "coefficients": [2, -1, 1], "tolerance": 0.01},
    ).passed is False


def test_3d_volume_cross_product_coplanar_and_vector_equation() -> None:
    # Parallelepiped volume = |det([[2,0,0],[0,3,0],[0,0,4]])| = 24
    vol_para = {
        "type": "volume",
        "vectors": ["u", "v", "w"],
        "shape": "parallelepiped",
        "target": 24.0,
        "tolerance": 0.05,
    }
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [2, 0, 0], "v": [0, 3, 0], "w": [0, 0, 4]}},
        vol_para,
    ).passed is True
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [2, 0, 0], "v": [0, 3, 0], "w": [1, 1, 0]}},
        vol_para,
    ).passed is False

    # Tetrahedron volume = 24 / 6 = 4
    vol_tet = {
        "type": "volume",
        "points": ["O", "A", "B", "C"],
        "shape": "tetrahedron",
        "target": 4.0,
        "tolerance": 0.05,
    }
    assert verify_geometry(
        "geometry_3d",
        {"points": {"O": [0, 0, 0], "A": [2, 0, 0], "B": [0, 3, 0], "C": [0, 0, 4]}},
        vol_tet,
    ).passed is True

    # Cross product & perpendicularity in 3D
    cross_expected = {"type": "cross_product", "a": "u", "b": "v", "result": "n", "tolerance": 0.05}
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [1, 0, 0], "v": [0, 2, 0], "n": [0, 0, 2]}},
        cross_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [1, 0, 0], "v": [0, 2, 0], "n": [0, 0, -2]}},
        cross_expected,
    ).passed is False

    # Coplanar 3D points
    cop_expected = {"type": "coplanar", "points": ["A", "B", "C", "D"], "tolerance": 0.02}
    assert verify_geometry(
        "geometry_3d",
        {"points": {"A": [0, 0, 1], "B": [2, 0, 1], "C": [0, 3, 1], "D": [5, -2, 1]}},
        cop_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_3d",
        {"points": {"A": [0, 0, 1], "B": [2, 0, 1], "C": [0, 3, 1], "D": [5, -2, 2]}},
        cop_expected,
    ).passed is False

    # Vector equation: w = 2u - v
    veq_expected = {
        "type": "vector_equation",
        "lhs": "w",
        "rhs": [{"coef": 2, "vector": "u"}, {"coef": -1, "vector": "v"}],
        "tolerance": 0.02,
    }
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [1, 2, 0], "v": [0, 1, 3], "w": [2, 3, -3]}},
        veq_expected,
    ).passed is True
    assert verify_geometry(
        "geometry_3d",
        {"vectors": {"u": [1, 2, 0], "v": [0, 1, 3], "w": [2, 3, 3]}},
        veq_expected,
    ).passed is False


def test_multi_check_and_error_handling() -> None:
    expected = {
        "tolerance": 0.05,
        "checks": [
            {"type": "perpendicular", "a": ["A", "B"], "b": ["A", "C"], "label": "Kąt prosty"},
            {"type": "area", "points": ["A", "B", "C"], "target": 6.0, "label": "Pole = 6"},
        ],
    }
    ok_res = verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [4, 0], "C": [0, 3]}},
        expected,
    )
    assert ok_res.passed is True
    assert ok_res.details["checks_passed"] == 2

    partial_res = verify_geometry(
        "geometry_2d",
        {"points": {"A": [0, 0], "B": [4, 0], "C": [0, 5]}},
        expected,
    )
    assert partial_res.passed is False
    assert partial_res.details["checks_passed"] == 1
    assert len(partial_res.diagnostics) == 1

    # Missing point produces clean error result
    err_res = verify_geometry("geometry_2d", {"points": {"A": [0, 0]}}, expected)
    assert err_res.passed is False
    assert err_res.status == "error"


def test_verify_geometry_endpoint(tmp_path: Path, monkeypatch) -> None:
    db_file = tmp_path / "test_geom.db"
    init_db(db_file)
    monkeypatch.setattr("app.routes.verify.DB_PATH", db_file)

    client = TestClient(app)
    resp = client.post(
        "/api/verify/geometry",
        json={
            "mode": "geometry_2d",
            "snapshot": {"points": {"A": [0, 0], "B": [3, 0], "C": [0, 4]}},
            "expected": {
                "checks": [
                    {"type": "perpendicular", "a": ["A", "B"], "b": ["A", "C"]},
                    {"type": "area", "points": ["A", "B", "C"], "target": 6.0},
                ]
            },
            "record_attempt": False,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["engine"] == "geometry"
    assert data["passed"] is True
    assert data["details"]["checks_passed"] == 2


def test_verify_geometry_exercise_records_progress(tmp_path: Path, monkeypatch) -> None:
    db_file = tmp_path / "test_geom_progress.db"
    init_db(db_file)
    monkeypatch.setattr("app.routes.verify.DB_PATH", db_file)
    monkeypatch.setattr("app.routes.progress.DB_PATH", db_file)

    client = TestClient(app)
    resp = client.post(
        "/api/verify/geometry",
        json={
            "topic_id": "math/geometry/vectors-2d-3d",
            "exercise_id": "geom-02",
            "snapshot": {"points": {"A": [0, 0], "B": [4, 0], "C": [0, 3]}},
            "record_attempt": True,
        },
    )
    assert resp.status_code == 200
    assert resp.json()["passed"] is True

    prog = client.get("/api/progress").json()
    topic_prog = prog["topics"]["math/geometry/vectors-2d-3d"]
    assert "geom-02" in topic_prog["solved_exercise_ids"]
    assert topic_prog["tiers"]["2"]["solved"] == 1


def test_frontend_gpu_restraint_and_lazy_loading_guardrails() -> None:
    """Verify M3 hardware/resource guardrails on 3D Canvas & lazy boundaries."""
    repo_root = Path(__file__).resolve().parents[2]
    scene3d_canvas = (
        repo_root / "frontend" / "src" / "components" / "geometry" / "Scene3DCanvas.tsx"
    ).read_text(encoding="utf-8")
    assert 'frameloop="demand"' in scene3d_canvas
    assert "dpr={[1, 1.5]}" in scene3d_canvas
    assert "enableDamping = false" in scene3d_canvas
    assert "dispose()" in scene3d_canvas

    scene3d_wrapper = (
        repo_root / "frontend" / "src" / "components" / "geometry" / "Scene3D.tsx"
    ).read_text(encoding="utf-8")
    assert "lazy(" in scene3d_wrapper

    workbench = (
        repo_root / "frontend" / "src" / "components" / "workbench" / "ExerciseWorkbench.tsx"
    ).read_text(encoding="utf-8")
    assert "JsxGraphWorkspace = lazy(" in workbench
    assert "Geometry3DWorkspace = lazy(" in workbench
    assert "MathLiveInput = lazy(" in workbench
