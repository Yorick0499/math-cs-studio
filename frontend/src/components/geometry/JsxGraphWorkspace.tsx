import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import JXG from "jsxgraph";
import { Compass, Grid2x2, RotateCcw } from "lucide-react";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import type { GeometrySnapshot } from "../../types/curriculum";

interface FixedPointSpec {
  name: string;
  coords: [number, number];
  color?: string;
}

interface DraggablePointSpec {
  name: string;
  initial: [number, number];
  color?: string;
}

interface LineOrSegmentSpec {
  name?: string;
  points: [string, string];
  dashed?: boolean;
  color?: string;
}

interface Vector2DSpec {
  name: string;
  from: string;
  to: string;
  color?: string;
}

interface Polygon2DSpec {
  name: string;
  points: string[];
  color?: string;
}

interface ParsedWorkspace2D {
  boundingBox: [number, number, number, number];
  snapSize: number;
  fixedPoints: FixedPointSpec[];
  draggablePoints: DraggablePointSpec[];
  lines: LineOrSegmentSpec[];
  segments: LineOrSegmentSpec[];
  vectors: Vector2DSpec[];
  polygons: Polygon2DSpec[];
}

interface JsxGraphWorkspaceProps {
  exerciseKey: string;
  workspace?: Record<string, unknown> | null;
  onSnapshotChange: (snapshot: GeometrySnapshot) => void;
}

function parseWorkspace2D(raw?: Record<string, unknown> | null): ParsedWorkspace2D {
  const cfg = raw ?? {};
  const bb = Array.isArray(cfg.bounding_box) && cfg.bounding_box.length === 4
    ? (cfg.bounding_box.map(Number) as [number, number, number, number])
    : ([-6, 6, 6, -6] as [number, number, number, number]);

  const snapSize = typeof cfg.snap_size === "number" ? cfg.snap_size : 0.5;
  const fixedPoints = Array.isArray(cfg.fixed_points)
    ? (cfg.fixed_points as FixedPointSpec[])
    : [
        { name: "A", coords: [0, 0] as [number, number] },
        { name: "B", coords: [3, 0] as [number, number] },
      ];
  const draggablePoints = Array.isArray(cfg.draggable_points)
    ? (cfg.draggable_points as DraggablePointSpec[])
    : [{ name: "C", initial: [1, 2] as [number, number] }];
  const lines = Array.isArray(cfg.lines) ? (cfg.lines as LineOrSegmentSpec[]) : [];
  const segments = Array.isArray(cfg.segments) ? (cfg.segments as LineOrSegmentSpec[]) : [];
  const vectors = Array.isArray(cfg.vectors) ? (cfg.vectors as Vector2DSpec[]) : [];
  const polygons = Array.isArray(cfg.polygons) ? (cfg.polygons as Polygon2DSpec[]) : [];

  return {
    boundingBox: bb,
    snapSize,
    fixedPoints,
    draggablePoints,
    lines,
    segments,
    vectors,
    polygons,
  };
}

function roundCoord(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function JsxGraphWorkspace({
  exerciseKey,
  workspace,
  onSnapshotChange,
}: JsxGraphWorkspaceProps) {
  const isDark = useIsDarkTheme();
  const rawId = useId();
  const boardDomId = useMemo(
    () => `jxg-board-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [rawId],
  );
  const config = useMemo(() => parseWorkspace2D(workspace), [workspace]);

  const [snapEnabled, setSnapEnabled] = useState(config.snapSize > 0);
  const [resetTick, setResetTick] = useState(0);
  const [coordsReadout, setCoordsReadout] = useState<Record<string, [number, number]>>({});
  const boardRef = useRef<JXG.Board | null>(null);
  const pointsMapRef = useRef<Record<string, JXG.Point>>({});
  const onSnapshotRef = useRef(onSnapshotChange);
  onSnapshotRef.current = onSnapshotChange;

  const emitSnapshot = useCallback(() => {
    const ptsObj: Record<string, number[]> = {};
    const readout: Record<string, [number, number]> = {};
    for (const [name, pt] of Object.entries(pointsMapRef.current)) {
      const x = roundCoord(pt.X());
      const y = roundCoord(pt.Y());
      ptsObj[name] = [x, y];
      readout[name] = [x, y];
    }

    const vectorsObj: Record<string, number[]> = {};
    for (const v of config.vectors) {
      const pFrom = ptsObj[v.from];
      const pTo = ptsObj[v.to];
      if (pFrom && pTo) {
        vectorsObj[v.name] = [roundCoord(pTo[0] - pFrom[0]), roundCoord(pTo[1] - pFrom[1])];
      }
    }

    const linesObj: Record<string, { points: [string, string] }> = {};
    for (const l of config.lines) {
      if (l.name) linesObj[l.name] = { points: l.points };
    }

    const segmentsObj: Record<string, { points: [string, string] }> = {};
    for (const s of config.segments) {
      if (s.name) segmentsObj[s.name] = { points: s.points };
    }

    const polygonsObj: Record<string, string[]> = {};
    for (const p of config.polygons) {
      polygonsObj[p.name] = p.points;
    }

    setCoordsReadout(readout);
    onSnapshotRef.current({
      points: ptsObj,
      vectors: vectorsObj,
      lines: linesObj,
      segments: segmentsObj,
      polygons: polygonsObj,
    });
  }, [config]);

  useEffect(() => {
    const container = document.getElementById(boardDomId);
    if (!container) return;

    const axisColor = isDark ? "#94a3b8" : "#475569";
    const gridColor = isDark ? "#1e293b" : "#e2e8f0";
    const labelColor = isDark ? "#e2e8f0" : "#0f172a";
    const fixedColor = isDark ? "#38bdf8" : "#0284c7";
    const dragColor = isDark ? "#fb7185" : "#e11d48";
    const lineColor = isDark ? "#818cf8" : "#4f46e5";
    const polyColor = isDark ? "#34d399" : "#059669";

    const board = JXG.JSXGraph.initBoard(boardDomId, {
      boundingbox: config.boundingBox,
      axis: true,
      grid: true,
      showCopyright: false,
      showNavigation: false,
      keepaspectratio: true,
      pan: { enabled: true, needShift: true },
      zoom: { wheel: false, pinchHorizontal: false, pinchVertical: false },
      defaultAxes: {
        x: {
          strokeColor: axisColor,
          ticks: {
            strokeColor: gridColor,
            label: { strokeColor: axisColor, fontSize: 11 },
          },
        },
        y: {
          strokeColor: axisColor,
          ticks: {
            strokeColor: gridColor,
            label: { strokeColor: axisColor, fontSize: 11 },
          },
        },
      },
    });
    boardRef.current = board;

    const ptMap: Record<string, JXG.Point> = {};
    const step = snapEnabled ? Math.max(0.25, config.snapSize || 0.5) : 0;

    for (const fp of config.fixedPoints) {
      ptMap[fp.name] = board.create("point", fp.coords, {
        name: fp.name,
        fixed: true,
        size: 4,
        fillColor: fp.color ?? fixedColor,
        strokeColor: fp.color ?? fixedColor,
        label: { strokeColor: labelColor, fontSize: 13, offset: [8, 8] },
      }) as JXG.Point;
    }

    for (const dp of config.draggablePoints) {
      ptMap[dp.name] = board.create("point", dp.initial, {
        name: dp.name,
        fixed: false,
        size: 6,
        snapToGrid: step > 0,
        snapSizeX: step > 0 ? step : 1,
        snapSizeY: step > 0 ? step : 1,
        fillColor: dp.color ?? dragColor,
        strokeColor: isDark ? "#ffffff" : "#0f172a",
        strokeWidth: 2,
        label: { strokeColor: labelColor, fontSize: 13, offset: [10, 10] },
      }) as JXG.Point;
    }

    for (const poly of config.polygons) {
      const verts = poly.points.map((name) => ptMap[name]).filter(Boolean);
      if (verts.length >= 3) {
        board.create("polygon", verts, {
          fillColor: poly.color ?? polyColor,
          fillOpacity: isDark ? 0.2 : 0.16,
          borders: { strokeColor: poly.color ?? polyColor, strokeWidth: 2 },
        });
      }
    }

    for (const ln of config.lines) {
      const p1 = ptMap[ln.points[0]];
      const p2 = ptMap[ln.points[1]];
      if (p1 && p2) {
        board.create("line", [p1, p2], {
          name: ln.name ?? "",
          strokeColor: ln.color ?? lineColor,
          strokeWidth: 2,
          dash: ln.dashed ? 2 : 0,
          label: { strokeColor: labelColor },
        });
      }
    }

    for (const seg of config.segments) {
      const p1 = ptMap[seg.points[0]];
      const p2 = ptMap[seg.points[1]];
      if (p1 && p2) {
        board.create("segment", [p1, p2], {
          name: seg.name ?? "",
          strokeColor: seg.color ?? lineColor,
          strokeWidth: 2.2,
          dash: seg.dashed ? 2 : 0,
        });
      }
    }

    for (const vec of config.vectors) {
      const p1 = ptMap[vec.from];
      const p2 = ptMap[vec.to];
      if (p1 && p2) {
        board.create("arrow", [p1, p2], {
          name: vec.name,
          strokeColor: vec.color ?? lineColor,
          strokeWidth: 2.5,
          label: { strokeColor: labelColor, fontSize: 12 },
        });
      }
    }

    pointsMapRef.current = ptMap;
    board.on("update", emitSnapshot);
    emitSnapshot();

    return () => {
      board.off("update", emitSnapshot);
      JXG.JSXGraph.freeBoard(board);
      boardRef.current = null;
      pointsMapRef.current = {};
    };
  }, [boardDomId, config, exerciseKey, isDark, snapEnabled, resetTick, emitSnapshot]);

  const handleCoordinateInput = (name: string, axisIdx: 0 | 1, nextVal: number) => {
    const pt = pointsMapRef.current[name];
    if (!pt || !Number.isFinite(nextVal)) return;
    const x = axisIdx === 0 ? nextVal : pt.X();
    const y = axisIdx === 1 ? nextVal : pt.Y();
    pt.moveTo([x, y], 0);
    boardRef.current?.update();
    emitSnapshot();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
          <Compass className="h-3.5 w-3.5 text-indigo-500" />
          <span>Przeciągnij czerwone punkty na planszy JSXGraph 2D</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSnapEnabled((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              snapEnabled
                ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            <Grid2x2 className="h-3 w-3" />
            <span>Przyciąganie ({config.snapSize || 0.5})</span>
          </button>
          <button
            type="button"
            onClick={() => setResetTick((t) => t + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetuj</span>
          </button>
        </div>
      </div>

      {/* JSXGraph Board Container */}
      <div
        id={boardDomId}
        className="jxgbox h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0b1220]"
      />

      {/* Live Coordinates + Keyboard Fine-Tuning for Draggable Points */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          Aktualne współrzędne punktów
        </div>
        <div className="flex flex-wrap gap-2">
          {config.fixedPoints.map((fp) => {
            const c = coordsReadout[fp.name] ?? fp.coords;
            return (
              <span
                key={fp.name}
                className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-2.5 py-1 font-mono text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
              >
                {fp.name} = ({c[0].toFixed(1)}, {c[1].toFixed(1)})
              </span>
            );
          })}
          {config.draggablePoints.map((dp) => {
            const c = coordsReadout[dp.name] ?? dp.initial;
            return (
              <div
                key={dp.name}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 py-1 font-mono text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
              >
                <span className="font-bold">{dp.name} = (</span>
                <input
                  type="number"
                  step={0.5}
                  aria-label={`Współrzędna x punktu ${dp.name}`}
                  value={c[0]}
                  onChange={(e) => handleCoordinateInput(dp.name, 0, Number(e.target.value))}
                  className="w-14 rounded border border-rose-300/80 bg-white px-1 py-0.5 text-center text-xs text-slate-900 dark:border-rose-500/40 dark:bg-slate-950 dark:text-slate-100"
                />
                <span>,</span>
                <input
                  type="number"
                  step={0.5}
                  aria-label={`Współrzędna y punktu ${dp.name}`}
                  value={c[1]}
                  onChange={(e) => handleCoordinateInput(dp.name, 1, Number(e.target.value))}
                  className="w-14 rounded border border-rose-300/80 bg-white px-1 py-0.5 text-center text-xs text-slate-900 dark:border-rose-500/40 dark:bg-slate-950 dark:text-slate-100"
                />
                <span className="font-bold">)</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
