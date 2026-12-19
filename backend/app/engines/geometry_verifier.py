"""2D and 3D geometric invariant verification engine using NumPy.

Validates JSXGraph 2D and React Three Fiber 3D scene snapshots against declarative
geometric invariants: collinearity, parallelism, perpendicularity, distance, midpoint,
point-on-line, point-at, area, volume, coplanarity, and vector equations (linear
combinations, dot product, cross product, norm).
"""

from __future__ import annotations

from typing import Any, Literal

import numpy as np

from app.engines.contracts import DiagnosticItem, VerificationResult

GeometryMode = Literal["geometry_2d", "geometry_3d"]

DEFAULT_TOLERANCE = 1e-2
MIN_VECTOR_NORM = 1e-6


class GeometryInputError(ValueError):
    """Raised when a geometry snapshot or check spec is malformed."""


def _as_vec(raw: Any, dim: int, label: str) -> np.ndarray:
    """Validate and convert a coordinate sequence into a finite float64 NumPy vector."""
    if not isinstance(raw, (list, tuple)) or len(raw) != dim:
        raise GeometryInputError(
            f"Element „{label}” musi mieć dokładnie {dim} współrzędne liczbowe."
        )
    try:
        arr = np.array([float(v) for v in raw], dtype=np.float64)
    except (TypeError, ValueError) as exc:
        raise GeometryInputError(f"Nieprawidłowe współrzędne elementu „{label}”.") from exc
    if not np.all(np.isfinite(arr)):
        raise GeometryInputError(f"Współrzędne elementu „{label}” muszą być skończone.")
    return arr


def _resolve_point(spec: Any, snapshot: dict[str, Any], dim: int) -> np.ndarray:
    """Resolve a point name or raw coordinate array against snapshot['points']."""
    if isinstance(spec, str):
        points = snapshot.get("points")
        if not isinstance(points, dict) or spec not in points:
            raise GeometryInputError(f"Brak punktu „{spec}” na planszy geometrycznej.")
        return _as_vec(points[spec], dim, spec)
    if isinstance(spec, (list, tuple)):
        return _as_vec(spec, dim, "punkt")
    raise GeometryInputError(f"Nieprawidłowa specyfikacja punktu: {spec!r}.")


def _resolve_vector(spec: Any, snapshot: dict[str, Any], dim: int) -> np.ndarray:
    """Resolve a vector from snapshot['vectors'], ['lines'], ['segments'], or point pair."""
    if isinstance(spec, str):
        vectors = snapshot.get("vectors")
        if isinstance(vectors, dict) and spec in vectors:
            entry = vectors[spec]
            if isinstance(entry, dict) and "from" in entry and "to" in entry:
                p_from = _resolve_point(entry["from"], snapshot, dim)
                p_to = _resolve_point(entry["to"], snapshot, dim)
                return p_to - p_from
            return _as_vec(entry, dim, spec)

        for collection_key in ("lines", "segments"):
            collection = snapshot.get(collection_key)
            if isinstance(collection, dict) and spec in collection:
                entry = collection[spec]
                if isinstance(entry, dict):
                    if "points" in entry and isinstance(entry["points"], (list, tuple)):
                        pts = entry["points"]
                        if len(pts) >= 2:
                            return _resolve_point(pts[1], snapshot, dim) - _resolve_point(
                                pts[0], snapshot, dim
                            )
                    if "p1" in entry and "p2" in entry:
                        return _resolve_point(entry["p2"], snapshot, dim) - _resolve_point(
                            entry["p1"], snapshot, dim
                        )
        raise GeometryInputError(f"Brak wektora lub prostej „{spec}” na planszy.")

    if isinstance(spec, dict):
        if "from" in spec and "to" in spec:
            return _resolve_point(spec["to"], snapshot, dim) - _resolve_point(
                spec["from"], snapshot, dim
            )
        if "vector" in spec:
            return _resolve_vector(spec["vector"], snapshot, dim)
        if "coords" in spec:
            return _as_vec(spec["coords"], dim, "wektor")
        raise GeometryInputError("Nieprawidłowy słownik opisujący wektor.")

    if isinstance(spec, (list, tuple)):
        if len(spec) == 2 and isinstance(spec[0], str) and isinstance(spec[1], str):
            return _resolve_point(spec[1], snapshot, dim) - _resolve_point(spec[0], snapshot, dim)
        if len(spec) == dim and all(isinstance(v, (int, float)) for v in spec):
            return _as_vec(spec, dim, "wektor")

    raise GeometryInputError(f"Nieprawidłowa specyfikacja wektora: {spec!r}.")


def _resolve_linear_combination(
    expr: Any, snapshot: dict[str, Any], dim: int
) -> np.ndarray:
    """Evaluate a linear combination of vectors or a single vector specification."""
    if isinstance(expr, list):
        if len(expr) == dim and all(isinstance(v, (int, float)) for v in expr):
            return _as_vec(expr, dim, "wektor")
        if len(expr) == 2 and all(isinstance(v, str) for v in expr):
            return _resolve_vector(expr, snapshot, dim)
        total = np.zeros(dim, dtype=np.float64)
        for term in expr:
            if not isinstance(term, dict):
                raise GeometryInputError("Każdy składnik kombinacji liniowej musi być obiektem.")
            coef = float(term.get("coef", 1.0))
            if "vector" in term:
                vec = _resolve_vector(term["vector"], snapshot, dim)
            elif "coords" in term:
                vec = _as_vec(term["coords"], dim, "składnik")
            elif "from" in term and "to" in term:
                vec = _resolve_vector(term, snapshot, dim)
            else:
                raise GeometryInputError("Składnik kombinacji liniowej wymaga pola 'vector'.")
            total = total + coef * vec
        return total
    return _resolve_vector(expr, snapshot, dim)


def _cross_magnitude(u: np.ndarray, v: np.ndarray) -> float:
    """Return ||u x v|| in both 2D (scalar cross product) and 3D."""
    if u.shape[0] == 2:
        return float(abs(u[0] * v[1] - u[1] * v[0]))
    return float(np.linalg.norm(np.cross(u, v)))


def _check_collinear(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    point_specs = spec.get("points")
    if not isinstance(point_specs, list) or len(point_specs) < 3:
        raise GeometryInputError("Test współliniowości wymaga co najmniej 3 punktów.")

    pts = [_resolve_point(p, snapshot, dim) for p in point_specs]
    require_distinct = bool(spec.get("require_distinct", True))
    min_dist = float(spec.get("min_distance", max(tol, 1e-3)))

    if require_distinct:
        for i in range(len(pts)):
            for j in range(i + 1, len(pts)):
                if float(np.linalg.norm(pts[i] - pts[j])) < min_dist:
                    return (
                        False,
                        "Punkty muszą być rozróżnialne (nie mogą się pokrywać).",
                        {"type": "collinear", "degenerate": True},
                    )

    # Pick the farthest pair as the reference line for numerical stability
    best_i, best_j, max_len = 0, 1, -1.0
    for i in range(len(pts)):
        for j in range(i + 1, len(pts)):
            d = float(np.linalg.norm(pts[j] - pts[i]))
            if d > max_len:
                best_i, best_j, max_len = i, j, d

    if max_len <= MIN_VECTOR_NORM:
        return (
            False,
            "Punkty są zbyt blisko siebie, aby jednoznacznie wyznaczyć prostą.",
            {"type": "collinear", "degenerate": True},
        )

    base = pts[best_i]
    direction = pts[best_j] - base
    max_deviation = 0.0
    for idx, pt in enumerate(pts):
        if idx in (best_i, best_j):
            continue
        dist = _cross_magnitude(pt - base, direction) / max_len
        max_deviation = max(max_deviation, dist)

    passed = max_deviation <= tol
    feedback = (
        "Punkty są współliniowe (leżą na jednej prostej)."
        if passed
        else (
            f"Punkty nie są współliniowe (maksymalne odchylenie od prostej wynosi "
            f"{max_deviation:.3f}, dopuszczalna tolerancja: {tol:.3f})."
        )
    )
    return passed, feedback, {
        "type": "collinear",
        "max_deviation": round(max_deviation, 6),
        "tolerance": tol,
    }


def _check_parallel(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    u = _resolve_vector(spec.get("a"), snapshot, dim)
    v = _resolve_vector(spec.get("b"), snapshot, dim)
    nu = float(np.linalg.norm(u))
    nv = float(np.linalg.norm(v))
    if nu <= MIN_VECTOR_NORM or nv <= MIN_VECTOR_NORM:
        return (
            False,
            "Wektor lub odcinek ma zerową długość — nie można sprawdzić równoległości.",
            {"type": "parallel", "degenerate": True},
        )

    sin_angle = _cross_magnitude(u, v) / (nu * nv)
    same_direction = bool(spec.get("same_direction", False))
    dot_val = float(np.dot(u, v))
    direction_ok = (not same_direction) or (dot_val > 0)
    passed = (sin_angle <= tol) and direction_ok

    if passed:
        feedback = "Obiekty są równoległe."
    elif sin_angle <= tol and not direction_ok:
        feedback = "Wektory są równoległe, ale mają przeciwne zwroty."
    else:
        angle_deg = float(np.degrees(np.arcsin(min(1.0, sin_angle))))
        feedback = (
            f"Obiekty nie są równoległe (odchylenie kątowe wynosi {angle_deg:.2f}°)."
        )
    return passed, feedback, {
        "type": "parallel",
        "sin_angle": round(sin_angle, 6),
        "tolerance": tol,
    }


def _check_perpendicular(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    u = _resolve_vector(spec.get("a"), snapshot, dim)
    v = _resolve_vector(spec.get("b"), snapshot, dim)
    nu = float(np.linalg.norm(u))
    nv = float(np.linalg.norm(v))
    if nu <= MIN_VECTOR_NORM or nv <= MIN_VECTOR_NORM:
        return (
            False,
            "Wektor lub odcinek ma zerową długość — nie można sprawdzić prostopadłości.",
            {"type": "perpendicular", "degenerate": True},
        )

    cos_angle = abs(float(np.dot(u, v))) / (nu * nv)
    passed = cos_angle <= tol
    angle_deg = float(np.degrees(np.arccos(min(1.0, cos_angle))))
    feedback = (
        "Obiekty są prostopadłe (kąt 90°)."
        if passed
        else f"Obiekty nie są prostopadłe (zmierzony kąt: {angle_deg:.2f}°)."
    )
    return passed, feedback, {
        "type": "perpendicular",
        "cos_angle": round(cos_angle, 6),
        "angle_deg": round(angle_deg, 3),
        "tolerance": tol,
    }


def _check_distance(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    p1 = _resolve_point(spec.get("p1"), snapshot, dim)
    p2 = _resolve_point(spec.get("p2"), snapshot, dim)
    target = float(spec["target"])
    measured = float(np.linalg.norm(p2 - p1))
    err = abs(measured - target)
    passed = err <= tol
    feedback = (
        f"Odległość jest poprawna ({measured:.3f})."
        if passed
        else f"Niepoprawna odległość: zmierzono {measured:.3f}, oczekiwano {target:.3f}."
    )
    return passed, feedback, {
        "type": "distance",
        "measured": round(measured, 6),
        "target": target,
        "error": round(err, 6),
    }


def _check_point_at(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    pt = _resolve_point(spec.get("point"), snapshot, dim)
    target = _as_vec(spec.get("target"), dim, "target")
    err = float(np.linalg.norm(pt - target))
    passed = err <= tol
    feedback = (
        "Położenie punktu jest poprawne."
        if passed
        else f"Punkt znajduje się w odległości {err:.3f} od oczekiwanego położenia."
    )
    return passed, feedback, {
        "type": "point_at",
        "measured": [round(float(c), 4) for c in pt],
        "target": [round(float(c), 4) for c in target],
        "error": round(err, 6),
    }


def _check_midpoint(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    mid = _resolve_point(spec.get("point"), snapshot, dim)
    p1 = _resolve_point(spec.get("p1"), snapshot, dim)
    p2 = _resolve_point(spec.get("p2"), snapshot, dim)
    expected_mid = 0.5 * (p1 + p2)
    err = float(np.linalg.norm(mid - expected_mid))
    passed = err <= tol
    feedback = (
        "Punkt leży dokładnie w środku odcinka."
        if passed
        else f"Punkt nie jest środkiem odcinka (odchylenie wynosi {err:.3f})."
    )
    return passed, feedback, {
        "type": "midpoint",
        "error": round(err, 6),
        "tolerance": tol,
    }


def _check_point_on_line(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    pt = _resolve_point(spec.get("point"), snapshot, dim)

    if "coefficients" in spec:
        if dim != 2:
            raise GeometryInputError("Postać ogólna ax + by + c = 0 dotyczy tylko trybu 2D.")
        coeffs = spec["coefficients"]
        if not isinstance(coeffs, (list, tuple)) or len(coeffs) != 3:
            raise GeometryInputError("Pole 'coefficients' musi zawierać [a, b, c].")
        a, b, c = float(coeffs[0]), float(coeffs[1]), float(coeffs[2])
        denom = float(np.hypot(a, b))
        if denom <= MIN_VECTOR_NORM:
            raise GeometryInputError(
                "Współczynniki prostej (a, b) nie mogą być jednocześnie zerem."
            )
        dist = abs(a * float(pt[0]) + b * float(pt[1]) + c) / denom
    else:
        line_spec = spec.get("line")
        if isinstance(line_spec, str):
            lines = snapshot.get("lines") or {}
            entry = lines.get(line_spec)
            if not isinstance(entry, dict):
                raise GeometryInputError(f"Brak prostej „{line_spec}” na planszy.")
            if "points" in entry:
                p1 = _resolve_point(entry["points"][0], snapshot, dim)
                p2 = _resolve_point(entry["points"][1], snapshot, dim)
            else:
                p1 = _resolve_point(entry["p1"], snapshot, dim)
                p2 = _resolve_point(entry["p2"], snapshot, dim)
        elif isinstance(line_spec, (list, tuple)) and len(line_spec) == 2:
            p1 = _resolve_point(line_spec[0], snapshot, dim)
            p2 = _resolve_point(line_spec[1], snapshot, dim)
        else:
            raise GeometryInputError("Wymagana specyfikacja prostej ('line' lub 'coefficients').")

        direction = p2 - p1
        norm_dir = float(np.linalg.norm(direction))
        if norm_dir <= MIN_VECTOR_NORM:
            return (
                False,
                "Punkty wyznaczające prostą pokrywają się.",
                {"type": "point_on_line", "degenerate": True},
            )
        dist = _cross_magnitude(pt - p1, direction) / norm_dir

    passed = dist <= tol
    feedback = (
        "Punkt leży na zadanej prostej."
        if passed
        else f"Punkt nie leży na prostej (odległość: {dist:.3f}, tolerancja: {tol:.3f})."
    )
    return passed, feedback, {
        "type": "point_on_line",
        "distance": round(dist, 6),
        "tolerance": tol,
    }


def _check_area(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    target = float(spec["target"])

    if "vectors" in spec:
        vecs = spec["vectors"]
        if not isinstance(vecs, list) or len(vecs) != 2:
            raise GeometryInputError("Pole obszaru z wektorów wymaga dokładnie 2 wektorów.")
        u = _resolve_vector(vecs[0], snapshot, dim)
        v = _resolve_vector(vecs[1], snapshot, dim)
        shape = str(spec.get("shape", "parallelogram"))
        cross_norm = _cross_magnitude(u, v)
        measured = 0.5 * cross_norm if shape == "triangle" else cross_norm
    else:
        raw_pts: Any = spec.get("points")
        if raw_pts is None and "polygon" in spec:
            polygons = snapshot.get("polygons") or {}
            poly_name = str(spec["polygon"])
            if poly_name not in polygons:
                raise GeometryInputError(f"Brak wielokąta „{poly_name}” na planszy.")
            raw_pts = polygons[poly_name]

        if not isinstance(raw_pts, list) or len(raw_pts) < 3:
            raise GeometryInputError("Obliczenie pola wymaga co najmniej 3 wierzchołków.")
        pts = [_resolve_point(p, snapshot, dim) for p in raw_pts]

        if dim == 2:
            xs = np.array([p[0] for p in pts], dtype=np.float64)
            ys = np.array([p[1] for p in pts], dtype=np.float64)
            measured = 0.5 * float(abs(np.dot(xs, np.roll(ys, -1)) - np.dot(ys, np.roll(xs, -1))))
        else:
            # Fan triangulation from pts[0] for 3D planar polygons / triangles
            total_area = 0.0
            for idx in range(1, len(pts) - 1):
                total_area += 0.5 * _cross_magnitude(pts[idx] - pts[0], pts[idx + 1] - pts[0])
            measured = total_area

    err = abs(measured - target)
    passed = err <= tol
    feedback = (
        f"Pole figury jest poprawne (P = {measured:.3f})."
        if passed
        else f"Niepoprawne pole figury: zmierzono P = {measured:.3f}, oczekiwano P = {target:.3f}."
    )
    return passed, feedback, {
        "type": "area",
        "measured": round(measured, 6),
        "target": target,
        "error": round(err, 6),
    }


def _check_volume(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    if dim != 3:
        raise GeometryInputError("Weryfikacja objętości (volume) wymaga trybu geometry_3d.")
    target = float(spec["target"])

    if "vectors" in spec:
        vecs = spec["vectors"]
        if not isinstance(vecs, list) or len(vecs) != 3:
            raise GeometryInputError("Objętość z wektorów wymaga dokładnie 3 wektorów w R^3.")
        u = _resolve_vector(vecs[0], snapshot, 3)
        v = _resolve_vector(vecs[1], snapshot, 3)
        w = _resolve_vector(vecs[2], snapshot, 3)
        shape = str(spec.get("shape", "parallelepiped"))
    elif "points" in spec:
        pts_spec = spec["points"]
        if not isinstance(pts_spec, list) or len(pts_spec) != 4:
            raise GeometryInputError("Objętość z punktów wymaga dokładnie 4 punktów w R^3.")
        p0, p1, p2, p3 = (_resolve_point(p, snapshot, 3) for p in pts_spec)
        u, v, w = p1 - p0, p2 - p0, p3 - p0
        shape = str(spec.get("shape", "tetrahedron"))
    else:
        raise GeometryInputError("Test objętości wymaga pola 'vectors' (3) lub 'points' (4).")

    det_abs = float(abs(np.linalg.det(np.vstack([u, v, w]))))
    if shape == "tetrahedron":
        measured = det_abs / 6.0
    elif shape == "parallelepiped":
        measured = det_abs
    else:
        raise GeometryInputError(f"Nieobsługiwany kształt bryły: {shape!r}.")

    err = abs(measured - target)
    passed = err <= tol
    feedback = (
        f"Objętość bryły jest poprawna (V = {measured:.3f})."
        if passed
        else f"Niepoprawna objętość: zmierzono V = {measured:.3f}, oczekiwano V = {target:.3f}."
    )
    return passed, feedback, {
        "type": "volume",
        "shape": shape,
        "measured": round(measured, 6),
        "target": target,
        "error": round(err, 6),
    }


def _check_vector_equation(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    if "lhs" in spec:
        lhs = _resolve_linear_combination(spec["lhs"], snapshot, dim)
        if "rhs" in spec:
            rhs = _resolve_linear_combination(spec["rhs"], snapshot, dim)
        elif "target" in spec:
            rhs = _as_vec(spec["target"], dim, "target")
        else:
            rhs = np.zeros(dim, dtype=np.float64)
    elif "terms" in spec:
        lhs = _resolve_linear_combination(spec["terms"], snapshot, dim)
        rhs = (
            _as_vec(spec["target"], dim, "target")
            if "target" in spec
            else np.zeros(dim, dtype=np.float64)
        )
    else:
        raise GeometryInputError("Równanie wektorowe wymaga pola 'lhs' lub 'terms'.")

    diff = lhs - rhs
    err = float(np.linalg.norm(diff))
    passed = err <= tol
    feedback = (
        "Równanie wektorowe jest spełnione."
        if passed
        else (
            f"Równanie wektorowe nie jest spełnione (norma różnicy: {err:.3f}, "
            f"tolerancja: {tol:.3f})."
        )
    )
    return passed, feedback, {
        "type": "vector_equation",
        "lhs": [round(float(c), 4) for c in lhs],
        "rhs": [round(float(c), 4) for c in rhs],
        "error": round(err, 6),
    }


def _check_dot_product(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    u = _resolve_vector(spec.get("a"), snapshot, dim)
    v = _resolve_vector(spec.get("b"), snapshot, dim)
    target = float(spec["target"])
    measured = float(np.dot(u, v))
    err = abs(measured - target)
    passed = err <= tol
    feedback = (
        f"Iloczyn skalarny jest poprawny (u·v = {measured:.3f})."
        if passed
        else f"Niepoprawny iloczyn skalarny: zmierzono {measured:.3f}, oczekiwano {target:.3f}."
    )
    return passed, feedback, {
        "type": "dot_product",
        "measured": round(measured, 6),
        "target": target,
        "error": round(err, 6),
    }


def _check_cross_product(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    if dim != 3:
        raise GeometryInputError("Iloczyn wektorowy (cross_product) wymaga trybu geometry_3d.")
    u = _resolve_vector(spec.get("a"), snapshot, 3)
    v = _resolve_vector(spec.get("b"), snapshot, 3)
    actual_cross = np.cross(u, v)

    if "result" in spec:
        expected_cross = _resolve_vector(spec["result"], snapshot, 3)
    elif "target" in spec:
        expected_cross = _as_vec(spec["target"], 3, "target")
    else:
        raise GeometryInputError("Test iloczynu wektorowego wymaga pola 'result' lub 'target'.")

    err = float(np.linalg.norm(actual_cross - expected_cross))
    passed = err <= tol
    feedback = (
        "Iloczyn wektorowy u × v jest poprawny."
        if passed
        else f"Iloczyn wektorowy różni się od oczekiwanego (błąd normy: {err:.3f})."
    )
    return passed, feedback, {
        "type": "cross_product",
        "measured": [round(float(c), 4) for c in actual_cross],
        "target": [round(float(c), 4) for c in expected_cross],
        "error": round(err, 6),
    }


def _check_norm(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    u = _resolve_vector(spec.get("vector"), snapshot, dim)
    target = float(spec["target"])
    measured = float(np.linalg.norm(u))
    err = abs(measured - target)
    passed = err <= tol
    feedback = (
        f"Długość (norma) wektora jest poprawna (||v|| = {measured:.3f})."
        if passed
        else f"Niepoprawna długość wektora: zmierzono {measured:.3f}, oczekiwano {target:.3f}."
    )
    return passed, feedback, {
        "type": "norm",
        "measured": round(measured, 6),
        "target": target,
        "error": round(err, 6),
    }


def _check_coplanar(
    spec: dict[str, Any], snapshot: dict[str, Any], dim: int, tol: float
) -> tuple[bool, str, dict[str, Any]]:
    if dim != 3:
        raise GeometryInputError("Test współpłaszczyznowości wymaga trybu geometry_3d.")
    point_specs = spec.get("points")
    if not isinstance(point_specs, list) or len(point_specs) < 4:
        raise GeometryInputError("Test współpłaszczyznowości wymaga co najmniej 4 punktów w R^3.")
    pts = [_resolve_point(p, snapshot, 3) for p in point_specs]

    # Find three points forming the largest triangle normal
    best_normal: np.ndarray | None = None
    best_origin = pts[0]
    best_norm = -1.0
    for i in range(len(pts)):
        for j in range(i + 1, len(pts)):
            for k in range(j + 1, len(pts)):
                n = np.cross(pts[j] - pts[i], pts[k] - pts[i])
                nn = float(np.linalg.norm(n))
                if nn > best_norm:
                    best_norm = nn
                    best_normal = n
                    best_origin = pts[i]

    if best_normal is None or best_norm <= MIN_VECTOR_NORM:
        # All points are collinear -> automatically coplanar unless require_non_collinear
        if bool(spec.get("require_non_collinear", False)):
            return (
                False,
                "Punkty są współliniowe — nie wyznaczają jednoznacznej płaszczyzny.",
                {"type": "coplanar", "degenerate": True},
            )
        return True, "Punkty są współpłaszczyznowe.", {"type": "coplanar", "max_deviation": 0.0}

    unit_normal = best_normal / best_norm
    max_dev = max(abs(float(np.dot(p - best_origin, unit_normal))) for p in pts)
    passed = max_dev <= tol
    feedback = (
        "Punkty są współpłaszczyznowe (leżą w jednej płaszczyźnie)."
        if passed
        else f"Punkty nie leżą w jednej płaszczyźnie (maksymalne odchylenie: {max_dev:.3f})."
    )
    return passed, feedback, {
        "type": "coplanar",
        "max_deviation": round(max_dev, 6),
        "tolerance": tol,
    }


_INVARIANT_HANDLERS = {
    "collinear": _check_collinear,
    "parallel": _check_parallel,
    "perpendicular": _check_perpendicular,
    "distance": _check_distance,
    "point_at": _check_point_at,
    "midpoint": _check_midpoint,
    "point_on_line": _check_point_on_line,
    "area": _check_area,
    "volume": _check_volume,
    "vector_equation": _check_vector_equation,
    "dot_product": _check_dot_product,
    "cross_product": _check_cross_product,
    "norm": _check_norm,
    "coplanar": _check_coplanar,
}


def verify_geometry(
    mode: GeometryMode,
    snapshot: dict[str, Any],
    expected: dict[str, Any],
) -> VerificationResult:
    """Verify a 2D or 3D geometry snapshot against one or more expected invariants."""
    dim = 2 if mode == "geometry_2d" else 3
    default_tol = float(expected.get("tolerance", DEFAULT_TOLERANCE))

    raw_checks: list[dict[str, Any]]
    if "checks" in expected and isinstance(expected["checks"], list):
        raw_checks = [dict(c) for c in expected["checks"]]
    elif "check" in expected and isinstance(expected["check"], dict):
        raw_checks = [dict(expected["check"])]
    elif "type" in expected:
        raw_checks = [dict(expected)]
    else:
        return VerificationResult(
            engine="geometry",
            mode=mode,
            status="error",
            passed=False,
            feedback="Brak zdefiniowanych niezmienników geometrycznych w konfiguracji zadania.",
        )

    if not raw_checks:
        return VerificationResult(
            engine="geometry",
            mode=mode,
            status="error",
            passed=False,
            feedback="Lista warunków geometrycznych jest pusta.",
        )

    check_details: list[dict[str, Any]] = []
    diagnostics: list[DiagnosticItem] = []
    passed_count = 0

    for idx, check in enumerate(raw_checks, start=1):
        check_type = str(check.get("type", ""))
        handler = _INVARIANT_HANDLERS.get(check_type)
        if handler is None:
            return VerificationResult(
                engine="geometry",
                mode=mode,
                status="error",
                passed=False,
                feedback=f"Nieobsługiwany niezmiennik geometryczny: '{check_type}'.",
            )

        tol = float(check.get("tolerance", default_tol))
        try:
            ok, msg, detail = handler(check, snapshot, dim, tol)
        except GeometryInputError as exc:
            return VerificationResult(
                engine="geometry",
                mode=mode,
                status="error",
                passed=False,
                feedback=str(exc),
                diagnostics=[DiagnosticItem(severity="error", message=str(exc))],
            )
        except (KeyError, TypeError, ValueError) as exc:
            return VerificationResult(
                engine="geometry",
                mode=mode,
                status="error",
                passed=False,
                feedback=f"Błąd parametrów warunku #{idx}: {exc}",
            )

        label = str(check.get("label", f"Warunek #{idx}"))
        detail["passed"] = ok
        detail["label"] = label
        detail["feedback"] = msg
        check_details.append(detail)
        if ok:
            passed_count += 1
        else:
            diagnostics.append(DiagnosticItem(severity="error", message=f"{label}: {msg}"))

    all_passed = passed_count == len(raw_checks)
    if all_passed:
        summary = (
            check_details[0]["feedback"]
            if len(check_details) == 1
            else (
                "Wszystkie warunki geometryczne zostały spełnione "
                f"({passed_count}/{len(raw_checks)})."
            )
        )
    else:
        first_fail = next((d["feedback"] for d in check_details if not d["passed"]), "")
        summary = (
            first_fail
            if len(check_details) == 1
            else f"Spełniono {passed_count}/{len(raw_checks)} warunków. {first_fail}"
        )

    return VerificationResult(
        engine="geometry",
        mode=mode,
        status="ok" if all_passed else "failed",
        passed=all_passed,
        feedback=summary,
        diagnostics=diagnostics,
        details={
            "checks_passed": passed_count,
            "checks_total": len(raw_checks),
            "checks": check_details,
        },
    )
