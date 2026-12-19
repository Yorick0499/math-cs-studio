import { useEffect, useMemo, useState } from "react";
import { Box, Cpu, RotateCcw } from "lucide-react";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import type { GeometrySnapshot } from "../../types/curriculum";
import { Scene3DCanvas, type Scene3DPoint, type Scene3DVector, type Vec3Tuple } from "./Scene3DCanvas";

interface FixedVec3Spec {
  name: string;
  coords: Vec3Tuple;
  color?: string;
}

interface DraggableVec3Spec {
  name: string;
  initial: Vec3Tuple;
  min?: number;
  max?: number;
  step?: number;
  color?: string;
}

interface ParsedWorkspace3D {
  fixedVectors: FixedVec3Spec[];
  draggableVectors: DraggableVec3Spec[];
  fixedPoints: FixedVec3Spec[];
  draggablePoints: DraggableVec3Spec[];
  shape?: "parallelepiped" | "tetrahedron";
}

interface Geometry3DWorkspaceProps {
  exerciseKey: string;
  workspace?: Record<string, unknown> | null;
  onSnapshotChange: (snapshot: GeometrySnapshot) => void;
}

function parseWorkspace3D(raw?: Record<string, unknown> | null): ParsedWorkspace3D {
  const cfg = raw ?? {};
  const fixedVectors = Array.isArray(cfg.fixed_vectors)
    ? (cfg.fixed_vectors as FixedVec3Spec[])
    : [];
  const draggableVectors = Array.isArray(cfg.draggable_vectors)
    ? (cfg.draggable_vectors as DraggableVec3Spec[])
    : [];
  const fixedPoints = Array.isArray(cfg.fixed_points)
    ? (cfg.fixed_points as FixedVec3Spec[])
    : [];
  const draggablePoints = Array.isArray(cfg.draggable_points)
    ? (cfg.draggable_points as DraggableVec3Spec[])
    : [];
  const shape =
    cfg.shape === "parallelepiped" || cfg.shape === "tetrahedron" ? cfg.shape : undefined;

  if (
    fixedVectors.length === 0 &&
    draggableVectors.length === 0 &&
    fixedPoints.length === 0 &&
    draggablePoints.length === 0
  ) {
    return {
      fixedVectors: [
        { name: "u", coords: [2, 0, 0], color: "#6366f1" },
        { name: "v", coords: [0, 2, 0], color: "#10b981" },
      ],
      draggableVectors: [{ name: "w", initial: [1, 1, 1], min: -4, max: 4, step: 0.5, color: "#f43f5e" }],
      fixedPoints: [],
      draggablePoints: [],
      shape: "parallelepiped",
    };
  }

  return { fixedVectors, draggableVectors, fixedPoints, draggablePoints, shape };
}

export function Geometry3DWorkspace({
  exerciseKey,
  workspace,
  onSnapshotChange,
}: Geometry3DWorkspaceProps) {
  const isDark = useIsDarkTheme();
  const config = useMemo(() => parseWorkspace3D(workspace), [workspace]);

  const initialVecState = useMemo(() => {
    const out: Record<string, Vec3Tuple> = {};
    for (const v of config.draggableVectors) out[v.name] = [...v.initial];
    return out;
  }, [config.draggableVectors]);

  const initialPtState = useMemo(() => {
    const out: Record<string, Vec3Tuple> = {};
    for (const p of config.draggablePoints) out[p.name] = [...p.initial];
    return out;
  }, [config.draggablePoints]);

  const [dragVectors, setDragVectors] = useState<Record<string, Vec3Tuple>>(initialVecState);
  const [dragPoints, setDragPoints] = useState<Record<string, Vec3Tuple>>(initialPtState);
  const [resetCameraCount, setResetCameraCount] = useState(0);

  // Reset state whenever exercise changes
  useEffect(() => {
    setDragVectors(initialVecState);
    setDragPoints(initialPtState);
  }, [exerciseKey, initialVecState, initialPtState]);

  // Build snapshot & notify ExerciseWorkbench
  const { snapshot, sceneVectors, scenePoints, parallelepiped, tetrahedron } = useMemo(() => {
    const vectorsMap: Record<string, number[]> = {};
    const pointsMap: Record<string, number[]> = {};
    const sVecs: Scene3DVector[] = [];
    const sPts: Scene3DPoint[] = [];

    for (const fv of config.fixedVectors) {
      vectorsMap[fv.name] = [...fv.coords];
      sVecs.push({ to: fv.coords, color: fv.color ?? (isDark ? "#818cf8" : "#4f46e5"), label: fv.name });
    }
    for (const dv of config.draggableVectors) {
      const coords = dragVectors[dv.name] ?? dv.initial;
      vectorsMap[dv.name] = [...coords];
      sVecs.push({ to: coords, color: dv.color ?? (isDark ? "#fb7185" : "#e11d48"), label: dv.name });
    }
    for (const fp of config.fixedPoints) {
      pointsMap[fp.name] = [...fp.coords];
      sPts.push({ position: fp.coords, color: fp.color ?? (isDark ? "#38bdf8" : "#0284c7"), label: fp.name });
    }
    for (const dp of config.draggablePoints) {
      const coords = dragPoints[dp.name] ?? dp.initial;
      pointsMap[dp.name] = [...coords];
      sPts.push({ position: coords, color: dp.color ?? (isDark ? "#fb7185" : "#e11d48"), label: dp.name });
    }

    let para: [Vec3Tuple, Vec3Tuple, Vec3Tuple] | undefined;
    let tet: [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple] | undefined;
    const allVecVals = Object.values(vectorsMap) as Vec3Tuple[];
    const allPtVals = Object.values(pointsMap) as Vec3Tuple[];

    if (config.shape === "parallelepiped" && allVecVals.length >= 3) {
      para = [allVecVals[0], allVecVals[1], allVecVals[2]];
    } else if (config.shape === "tetrahedron" && allPtVals.length >= 4) {
      tet = [allPtVals[0], allPtVals[1], allPtVals[2], allPtVals[3]];
    }

    return {
      snapshot: { points: pointsMap, vectors: vectorsMap } as GeometrySnapshot,
      sceneVectors: sVecs,
      scenePoints: sPts,
      parallelepiped: para,
      tetrahedron: tet,
    };
  }, [config, dragVectors, dragPoints, isDark]);

  useEffect(() => {
    onSnapshotChange(snapshot);
  }, [snapshot, onSnapshotChange]);

  const updateVecAxis = (name: string, axis: 0 | 1 | 2, val: number) => {
    setDragVectors((prev) => {
      const cur = prev[name] ?? [0, 0, 0];
      const next: Vec3Tuple = [...cur];
      next[axis] = val;
      return { ...prev, [name]: next };
    });
  };

  const updatePtAxis = (name: string, axis: 0 | 1 | 2, val: number) => {
    setDragPoints((prev) => {
      const cur = prev[name] ?? [0, 0, 0];
      const next: Vec3Tuple = [...cur];
      next[axis] = val;
      return { ...prev, [name]: next };
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
          <Box className="h-3.5 w-3.5 text-indigo-500" />
          <span>Scena 3D (obracaj myszą, dostosuj współrzędne poniżej)</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 font-mono text-[10px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <Cpu className="h-3 w-3" />
            <span>frameloop=&quot;demand&quot;</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setDragVectors(initialVecState);
              setDragPoints(initialPtState);
              setResetCameraCount((c) => c + 1);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetuj</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Scene3DCanvas
          height={310}
          isDark={isDark}
          vectors={sceneVectors}
          points={scenePoints}
          parallelepiped={parallelepiped}
          tetrahedron={tetrahedron}
          resetCounter={resetCameraCount}
        />
      </div>

      {/* Fixed references */}
      {(config.fixedVectors.length > 0 || config.fixedPoints.length > 0) && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {config.fixedVectors.map((fv) => (
            <span
              key={fv.name}
              className="rounded-md border border-indigo-200/80 bg-indigo-50/70 px-2 py-0.5 font-mono text-[11px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
            >
              {fv.name} = ({fv.coords.join(", ")})
            </span>
          ))}
          {config.fixedPoints.map((fp) => (
            <span
              key={fp.name}
              className="rounded-md border border-sky-200/80 bg-sky-50/70 px-2 py-0.5 font-mono text-[11px] text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
            >
              {fp.name} = ({fp.coords.join(", ")})
            </span>
          ))}
        </div>
      )}

      {/* Draggable vector / point sliders */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
        {config.draggableVectors.map((dv) => {
          const vals = dragVectors[dv.name] ?? dv.initial;
          return (
            <div key={dv.name} className="space-y-1.5">
              <div className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
                Wektor {dv.name} = ({vals[0].toFixed(1)}, {vals[1].toFixed(1)}, {vals[2].toFixed(1)})
              </div>
              {(["x", "y", "z"] as const).map((axisLabel, axisIdx) => (
                <label
                  key={axisLabel}
                  className="flex items-center gap-3 font-mono text-xs text-slate-700 dark:text-slate-300"
                >
                  <span className="w-12 shrink-0">
                    {dv.name}_{axisLabel} = {vals[axisIdx].toFixed(1)}
                  </span>
                  <input
                    type="range"
                    min={dv.min ?? -4}
                    max={dv.max ?? 4}
                    step={dv.step ?? 0.5}
                    value={vals[axisIdx]}
                    onChange={(e) =>
                      updateVecAxis(dv.name, axisIdx as 0 | 1 | 2, Number(e.target.value))
                    }
                    className="h-1.5 flex-1 accent-rose-600"
                  />
                </label>
              ))}
            </div>
          );
        })}

        {config.draggablePoints.map((dp) => {
          const vals = dragPoints[dp.name] ?? dp.initial;
          return (
            <div key={dp.name} className="space-y-1.5">
              <div className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
                Punkt {dp.name} = ({vals[0].toFixed(1)}, {vals[1].toFixed(1)}, {vals[2].toFixed(1)})
              </div>
              {(["x", "y", "z"] as const).map((axisLabel, axisIdx) => (
                <label
                  key={axisLabel}
                  className="flex items-center gap-3 font-mono text-xs text-slate-700 dark:text-slate-300"
                >
                  <span className="w-12 shrink-0">
                    {dp.name}_{axisLabel} = {vals[axisIdx].toFixed(1)}
                  </span>
                  <input
                    type="range"
                    min={dp.min ?? -4}
                    max={dp.max ?? 4}
                    step={dp.step ?? 0.5}
                    value={vals[axisIdx]}
                    onChange={(e) =>
                      updatePtAxis(dp.name, axisIdx as 0 | 1 | 2, Number(e.target.value))
                    }
                    className="h-1.5 flex-1 accent-rose-600"
                  />
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
