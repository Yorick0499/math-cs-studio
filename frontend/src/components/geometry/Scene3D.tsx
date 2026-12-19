import { Suspense, lazy, useMemo, useState } from "react";
import { Box, Cpu, RotateCcw } from "lucide-react";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import type {
  Scene3DPlane,
  Scene3DPoint,
  Scene3DVector,
  Vec3Tuple,
} from "./Scene3DCanvas";

// Strict lazy-loading boundary: Three.js + React Three Fiber bundle loads only when a 3D scene mounts
const Scene3DCanvas = lazy(() =>
  import("./Scene3DCanvas").then((mod) => ({ default: mod.Scene3DCanvas })),
);

export interface Scene3DProps {
  title?: string;
  caption?: string;
  height?: number;
  preset?: "vectors-cross" | "tetrahedron" | "paraboloid" | "plane-normal";
  vectors?: Scene3DVector[];
  points?: Scene3DPoint[];
  plane?: Scene3DPlane;
  surface?: "paraboloid" | "saddle";
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(a: Vec3Tuple): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function Scene3D({
  title,
  caption,
  height = 330,
  preset = "vectors-cross",
  vectors,
  points,
  plane,
  surface,
}: Scene3DProps) {
  const isDark = useIsDarkTheme();
  const [resetCounter, setResetCounter] = useState(0);

  // Interactive sliders for preset="vectors-cross" and preset="tetrahedron"
  const [ux, setUx] = useState(2.0);
  const [vy, setVy] = useState(2.0);
  const [wz, setWz] = useState(2.5);

  const computed = useMemo(() => {
    if (vectors || points || plane || surface) {
      return {
        vectors: vectors ?? [],
        points: points ?? [],
        plane,
        surface,
        parallelepiped: undefined,
        tetrahedron: undefined,
        readout: null as string | null,
      };
    }

    if (preset === "paraboloid") {
      return {
        vectors: [],
        points: [{ position: [0, -1.2, 0] as Vec3Tuple, color: "#f59e0b" }],
        plane: undefined,
        surface: "paraboloid" as const,
        parallelepiped: undefined,
        tetrahedron: undefined,
        readout: "Powierzchnia z = 0.25(x² + y²) − 1.2 · Przeciągnij myszą, aby obrócić kamerę.",
      };
    }

    if (preset === "plane-normal") {
      const n: Vec3Tuple = [1, 2, 1];
      return {
        vectors: [
          { to: n, color: isDark ? "#fb7185" : "#e11d48" },
          { to: [2, -1, 0] as Vec3Tuple, color: isDark ? "#818cf8" : "#4f46e5" },
          { to: [0, -1, 2] as Vec3Tuple, color: isDark ? "#34d399" : "#059669" },
        ],
        points: [{ position: [0, 0, 0] as Vec3Tuple, color: "#f59e0b" }],
        plane: { normal: n, d: 0, size: 5, color: isDark ? "#38bdf8" : "#0284c7" },
        surface: undefined,
        parallelepiped: undefined,
        tetrahedron: undefined,
        readout: "Wektor normalny n = (1, 2, 1) prostopadły do płaszczyzny x + 2y + z = 0.",
      };
    }

    if (preset === "tetrahedron") {
      const u: Vec3Tuple = [ux, 0, 0];
      const v: Vec3Tuple = [0, 0, vy];
      const w: Vec3Tuple = [0.5, wz, 0.5];
      const vol = Math.abs(dot3(u, cross3(v, w))) / 6;
      return {
        vectors: [
          { to: u, color: isDark ? "#818cf8" : "#4f46e5" },
          { to: v, color: isDark ? "#34d399" : "#059669" },
          { to: w, color: isDark ? "#fbbf24" : "#d97706" },
        ],
        points: [
          { position: [0, 0, 0] as Vec3Tuple, color: "#94a3b8" },
          { position: u, color: isDark ? "#818cf8" : "#4f46e5" },
          { position: v, color: isDark ? "#34d399" : "#059669" },
          { position: w, color: isDark ? "#fbbf24" : "#d97706" },
        ],
        plane: undefined,
        surface: undefined,
        parallelepiped: undefined,
        tetrahedron: [[0, 0, 0], u, v, w] as [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple],
        readout: `Objętość czworościanu V = |det(u, v, w)| / 6 = ${vol.toFixed(2)}`,
      };
    }

    // Default: vectors-cross (u, v, and u x v scaled nicely in Three.js Y-up space)
    const u: Vec3Tuple = [ux, 0, 0.5];
    const v: Vec3Tuple = [0.4, 0, vy];
    const cr = cross3(v, u); // positive Y direction for intuitive visual
    const area = norm3(cr);
    const dp = dot3(u, v);
    return {
      vectors: [
        { to: u, color: isDark ? "#818cf8" : "#4f46e5" },
        { to: v, color: isDark ? "#34d399" : "#059669" },
        { to: [cr[0] * 0.5, cr[1] * 0.5, cr[2] * 0.5] as Vec3Tuple, color: isDark ? "#fb7185" : "#e11d48" },
      ],
      points: [{ position: [0, 0, 0] as Vec3Tuple, color: "#94a3b8" }],
      plane: { normal: [0, 1, 0] as Vec3Tuple, d: 0, size: 4.5, color: isDark ? "#38bdf8" : "#0284c7" },
      surface: undefined,
      parallelepiped: undefined,
      tetrahedron: undefined,
      readout: `u·v = ${dp.toFixed(2)} · Pole równoległoboku ||u × v|| = ${area.toFixed(2)}`,
    };
  }, [vectors, points, plane, surface, preset, isDark, ux, vy, wz]);

  const showSliders =
    !vectors && !points && !plane && !surface && (preset === "vectors-cross" || preset === "tetrahedron");

  return (
    <figure className="my-5 rounded-xl border border-slate-200/90 bg-white/80 p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Box className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-100">
            {title ?? "Interaktywna scena 3D (React Three Fiber)"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 font-mono text-[10px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <Cpu className="h-3 w-3" />
            <span>GPU demand</span>
          </span>
          <button
            type="button"
            onClick={() => setResetCounter((c) => c + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset kamery</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Suspense
          fallback={
            <div
              style={{ height }}
              className="flex items-center justify-center bg-slate-100/80 text-xs text-slate-500 dark:bg-slate-950/70 dark:text-slate-400"
            >
              Ładowanie silnika 3D (Three.js, tryb demand)...
            </div>
          }
        >
          <Scene3DCanvas
            height={height}
            isDark={isDark}
            vectors={computed.vectors}
            points={computed.points}
            plane={computed.plane}
            surface={computed.surface}
            parallelepiped={computed.parallelepiped}
            tetrahedron={computed.tetrahedron}
            resetCounter={resetCounter}
          />
        </Suspense>
      </div>

      {showSliders && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <label className="flex min-w-[130px] flex-1 items-center gap-2 font-mono text-slate-700 dark:text-slate-200">
            <span>u_x = {ux.toFixed(1)}</span>
            <input
              type="range"
              min={0.5}
              max={3.5}
              step={0.1}
              value={ux}
              onChange={(e) => setUx(Number(e.target.value))}
              className="h-1.5 flex-1 accent-indigo-600"
            />
          </label>
          <label className="flex min-w-[130px] flex-1 items-center gap-2 font-mono text-slate-700 dark:text-slate-200">
            <span>v_z = {vy.toFixed(1)}</span>
            <input
              type="range"
              min={0.5}
              max={3.5}
              step={0.1}
              value={vy}
              onChange={(e) => setVy(Number(e.target.value))}
              className="h-1.5 flex-1 accent-emerald-600"
            />
          </label>
          {preset === "tetrahedron" && (
            <label className="flex min-w-[130px] flex-1 items-center gap-2 font-mono text-slate-700 dark:text-slate-200">
              <span>w_y = {wz.toFixed(1)}</span>
              <input
                type="range"
                min={0.5}
                max={3.5}
                step={0.1}
                value={wz}
                onChange={(e) => setWz(Number(e.target.value))}
                className="h-1.5 flex-1 accent-amber-500"
              />
            </label>
          )}
        </div>
      )}

      {computed.readout && (
        <div className="mt-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
          {computed.readout}
        </div>
      )}

      {caption && (
        <figcaption className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
