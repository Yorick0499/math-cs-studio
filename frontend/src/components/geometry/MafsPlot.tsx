import { useMemo, useState } from "react";
import {
  Coordinates,
  Line,
  Mafs,
  Plot,
  Point,
  Polygon,
  Text,
  Vector,
  useMovablePoint,
} from "mafs";
import { RotateCcw } from "lucide-react";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import { compilePlotFunction, type PlotParams } from "../../utils/safeMathEval";

export interface MafsFunctionSpec {
  expr: string;
  label?: string;
  color?: string;
  dashed?: boolean;
}

export interface MafsSliderSpec {
  name: "a" | "b" | "c";
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  initial?: number;
}

export interface MafsPointSpec {
  x: number;
  y: number;
  label?: string;
  hollow?: boolean;
  color?: string;
}

export interface MafsVectorSpec {
  from?: [number, number];
  to: [number, number];
  color?: string;
  label?: string;
}

export interface MafsPlotProps {
  title?: string;
  caption?: string;
  height?: number;
  xDomain?: [number, number];
  yDomain?: [number, number];
  fn?: string;
  functions?: MafsFunctionSpec[];
  sliders?: MafsSliderSpec[];
  points?: MafsPointSpec[];
  vectors?: MafsVectorSpec[];
  showTangentAt?: number;
  interactivePoint?: boolean;
  preset?: "epsilon-delta" | "function-inverse" | "vector-addition";
}

function getPalette(isDark: boolean) {
  return {
    primary: isDark ? "#818cf8" : "#4f46e5",
    secondary: isDark ? "#38bdf8" : "#0284c7",
    accent: isDark ? "#34d399" : "#059669",
    warning: isDark ? "#fbbf24" : "#d97706",
    danger: isDark ? "#fb7185" : "#e11d48",
    muted: isDark ? "#94a3b8" : "#64748b",
    bg: isDark ? "#0b1220" : "#ffffff",
  };
}

function EpsilonDeltaPreset({ height, isDark }: { height: number; isDark: boolean }) {
  const palette = getPalette(isDark);
  const [epsilon, setEpsilon] = useState(0.8);
  const x0 = 2;
  const limitL = 4;
  // For f(x) = (x^2 - 4)/(x - 2) = x + 2 (x != 2), |f(x) - 4| = |x - 2| < eps => delta = eps
  const delta = epsilon;
  const probe = useMovablePoint([2.5, 0], {
    constrain: ([px]) => [Math.max(-1, Math.min(4.8, px)), 0],
  });
  const px = probe.x;
  const py = Math.abs(px - x0) < 0.03 ? Number.NaN : px + 2;
  const insideDelta = Math.abs(px - x0) > 0.03 && Math.abs(px - x0) < delta;

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Mafs height={height} viewBox={{ x: [-1, 5.5], y: [-0.5, 7] }}>
          <Coordinates.Cartesian subdivisions={2} />
          {/* Epsilon band around L = 4 */}
          <Polygon
            points={[
              [-2, limitL - epsilon],
              [6, limitL - epsilon],
              [6, limitL + epsilon],
              [-2, limitL + epsilon],
            ]}
            color={palette.accent}
            fillOpacity={isDark ? 0.14 : 0.12}
            strokeOpacity={0.45}
          />
          {/* Delta band around x0 = 2 */}
          <Polygon
            points={[
              [x0 - delta, -1],
              [x0 + delta, -1],
              [x0 + delta, 8],
              [x0 - delta, 8],
            ]}
            color={palette.secondary}
            fillOpacity={isDark ? 0.12 : 0.1}
            strokeOpacity={0.4}
          />
          <Plot.OfX y={(x) => (Math.abs(x - 2) < 0.02 ? Number.NaN : x + 2)} color={palette.primary} weight={2.6} />
          {/* Removable discontinuity hole at (2, 4) */}
          <Point x={x0} y={limitL} color={palette.danger} />
          <Text x={x0 + 0.15} y={limitL - 0.35} attach="se" size={12}>
            L = 4 (dziura)
          </Text>
          {Number.isFinite(py) && (
            <>
              <Line.Segment
                point1={[px, 0]}
                point2={[px, py]}
                style="dashed"
                color={insideDelta ? palette.accent : palette.warning}
              />
              <Line.Segment
                point1={[0, py]}
                point2={[px, py]}
                style="dashed"
                color={insideDelta ? palette.accent : palette.warning}
              />
              <Point x={px} y={py} color={insideDelta ? palette.accent : palette.warning} />
            </>
          )}
          {probe.element}
        </Mafs>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
        <label className="flex flex-1 items-center gap-3 font-mono text-slate-700 dark:text-slate-200">
          <span className="shrink-0">ε = δ = {epsilon.toFixed(2)}</span>
          <input
            type="range"
            min={0.15}
            max={1.8}
            step={0.05}
            value={epsilon}
            onChange={(e) => setEpsilon(Number(e.target.value))}
            className="h-1.5 flex-1 accent-indigo-600"
          />
        </label>
        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
          x = {px.toFixed(2)} →{" "}
          {Number.isFinite(py) ? `f(x) = ${py.toFixed(2)}` : "nieokreślona w x = 2"}{" "}
          {insideDelta ? "✓ w pasie (L−ε, L+ε)" : ""}
        </span>
      </div>
    </div>
  );
}

function VectorAdditionPreset({ height, isDark }: { height: number; isDark: boolean }) {
  const palette = getPalette(isDark);
  const u = useMovablePoint([3, 1], { color: palette.primary });
  const v = useMovablePoint([1, 2.5], { color: palette.accent });
  const sumX = u.x + v.x;
  const sumY = u.y + v.y;
  const dot = u.x * v.x + u.y * v.y;
  const det = u.x * v.y - u.y * v.x;

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Mafs height={height} viewBox={{ x: [-4, 6], y: [-3, 5] }}>
          <Coordinates.Cartesian subdivisions={2} />
          <Polygon
            points={[
              [0, 0],
              [u.x, u.y],
              [sumX, sumY],
              [v.x, v.y],
            ]}
            color={palette.secondary}
            fillOpacity={isDark ? 0.14 : 0.1}
            strokeOpacity={0.35}
          />
          <Vector tail={[0, 0]} tip={[u.x, u.y]} color={palette.primary} weight={2.5} />
          <Vector tail={[0, 0]} tip={[v.x, v.y]} color={palette.accent} weight={2.5} />
          <Vector tail={[0, 0]} tip={[sumX, sumY]} color={palette.warning} weight={2.8} />
          <Text x={u.x} y={u.y} attach="ne" attachDistance={14} size={13}>
            u
          </Text>
          <Text x={v.x} y={v.y} attach="nw" attachDistance={14} size={13}>
            v
          </Text>
          <Text x={sumX} y={sumY} attach="ne" attachDistance={14} size={13}>
            u + v
          </Text>
          {u.element}
          {v.element}
        </Mafs>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200">
        <span>
          u = ({u.x.toFixed(1)}, {u.y.toFixed(1)})
        </span>
        <span>
          v = ({v.x.toFixed(1)}, {v.y.toFixed(1)})
        </span>
        <span>u · v = {dot.toFixed(2)}</span>
        <span>Pole równoległoboku |det(u, v)| = {Math.abs(det).toFixed(2)}</span>
      </div>
    </div>
  );
}

function FunctionInversePreset({ height, isDark }: { height: number; isDark: boolean }) {
  const palette = getPalette(isDark);
  const [slope, setSlope] = useState(2);
  const [shift, setShift] = useState(-1);
  const probe = useMovablePoint([1.5, 0], {
    constrain: ([px]) => [Math.max(-3, Math.min(3, px)), 0],
  });
  const fx = slope * probe.x + shift;

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Mafs height={height} viewBox={{ x: [-4.5, 4.5], y: [-4.5, 4.5] }}>
          <Coordinates.Cartesian subdivisions={2} />
          <Plot.OfX y={(x) => x} color={palette.muted} style="dashed" weight={1.5} />
          <Plot.OfX y={(x) => slope * x + shift} color={palette.primary} weight={2.6} />
          {Math.abs(slope) > 0.05 && (
            <Plot.OfX y={(x) => (x - shift) / slope} color={palette.accent} weight={2.4} />
          )}
          <Line.Segment
            point1={[probe.x, fx]}
            point2={[fx, probe.x]}
            style="dashed"
            color={palette.warning}
          />
          <Point x={probe.x} y={fx} color={palette.primary} />
          <Point x={fx} y={probe.x} color={palette.accent} />
          <Text x={probe.x} y={fx} attach="nw" attachDistance={14} size={12}>
            (x, f(x))
          </Text>
          <Text x={fx} y={probe.x} attach="se" attachDistance={14} size={12}>
            (f(x), x)
          </Text>
          {probe.element}
        </Mafs>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
        <label className="flex min-w-[140px] flex-1 items-center gap-2 font-mono text-slate-700 dark:text-slate-200">
          <span>a = {slope.toFixed(1)}</span>
          <input
            type="range"
            min={0.3}
            max={3.5}
            step={0.1}
            value={slope}
            onChange={(e) => setSlope(Number(e.target.value))}
            className="h-1.5 flex-1 accent-indigo-600"
          />
        </label>
        <label className="flex min-w-[140px] flex-1 items-center gap-2 font-mono text-slate-700 dark:text-slate-200">
          <span>b = {shift.toFixed(1)}</span>
          <input
            type="range"
            min={-3}
            max={3}
            step={0.2}
            value={shift}
            onChange={(e) => setShift(Number(e.target.value))}
            className="h-1.5 flex-1 accent-emerald-600"
          />
        </label>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          Symetria względem prostej y = x
        </span>
      </div>
    </div>
  );
}

export function MafsPlot({
  title,
  caption,
  height = 290,
  xDomain = [-5, 5],
  yDomain = [-4, 4],
  fn,
  functions,
  sliders,
  points = [],
  vectors = [],
  showTangentAt,
  interactivePoint = false,
  preset,
}: MafsPlotProps) {
  const isDark = useIsDarkTheme();
  const palette = getPalette(isDark);

  const initialParams = useMemo<PlotParams>(() => {
    const defaults: PlotParams = { a: 1, b: 0, c: 0 };
    if (sliders) {
      for (const s of sliders) {
        if (typeof s.initial === "number") {
          defaults[s.name] = s.initial;
        }
      }
    }
    return defaults;
  }, [sliders]);

  const [params, setParams] = useState<PlotParams>(initialParams);
  const movable = useMovablePoint([showTangentAt ?? 1, 0], {
    constrain: ([px]) => [Math.max(xDomain[0], Math.min(xDomain[1], px)), 0],
    color: palette.warning,
  });

  const functionList = useMemo<MafsFunctionSpec[]>(() => {
    if (functions && functions.length > 0) return functions;
    if (fn) return [{ expr: fn, color: palette.primary }];
    return [];
  }, [fn, functions, palette.primary]);

  const compiledFunctions = useMemo(
    () =>
      functionList.map((spec, idx) => ({
        spec,
        color:
          spec.color ??
          [palette.primary, palette.accent, palette.secondary, palette.warning][idx % 4],
        compiled: compilePlotFunction(spec.expr),
      })),
    [functionList, palette.accent, palette.primary, palette.secondary, palette.warning],
  );

  const primaryFn = compiledFunctions[0]?.compiled.fn ?? null;
  const activeX = interactivePoint ? movable.x : showTangentAt;
  const tangentInfo = useMemo(() => {
    if (activeX === undefined || !primaryFn) return null;
    const h = 1e-4;
    const y0 = primaryFn(activeX, params);
    const slope = (primaryFn(activeX + h, params) - primaryFn(activeX - h, params)) / (2 * h);
    if (!Number.isFinite(y0) || !Number.isFinite(slope)) return null;
    return { x0: activeX, y0, slope };
  }, [activeX, primaryFn, params]);

  return (
    <figure className="my-5 rounded-xl border border-slate-200/90 bg-white/80 p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-indigo-500" />
          <span className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-100">
            {title ?? "Interaktywny wykres 2D (Mafs)"}
          </span>
        </div>
        {sliders && sliders.length > 0 && (
          <button
            type="button"
            onClick={() => setParams(initialParams)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {preset === "epsilon-delta" ? (
        <EpsilonDeltaPreset height={height} isDark={isDark} />
      ) : preset === "function-inverse" ? (
        <FunctionInversePreset height={height} isDark={isDark} />
      ) : preset === "vector-addition" ? (
        <VectorAdditionPreset height={height} isDark={isDark} />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <Mafs height={height} zoom={{ min: 0.5, max: 3 }} viewBox={{ x: xDomain, y: yDomain }}>
              <Coordinates.Cartesian subdivisions={2} />

              {compiledFunctions.map((item, idx) =>
                item.compiled.fn ? (
                  <Plot.OfX
                    key={`${item.spec.expr}-${idx}`}
                    y={(x) => {
                      const yVal = item.compiled.fn?.(x, params) ?? Number.NaN;
                      return Number.isFinite(yVal) ? yVal : Number.NaN;
                    }}
                    color={item.color}
                    style={item.spec.dashed ? "dashed" : "solid"}
                    weight={2.5}
                  />
                ) : null,
              )}

              {tangentInfo && (
                <>
                  <Plot.OfX
                    y={(x) => tangentInfo.y0 + tangentInfo.slope * (x - tangentInfo.x0)}
                    color={palette.warning}
                    style="dashed"
                    weight={2}
                  />
                  <Point x={tangentInfo.x0} y={tangentInfo.y0} color={palette.warning} />
                </>
              )}

              {vectors.map((vec, idx) => (
                <g key={idx}>
                  <Vector
                    tail={vec.from ?? [0, 0]}
                    tip={vec.to}
                    color={vec.color ?? palette.accent}
                    weight={2.5}
                  />
                  {vec.label && (
                    <Text x={vec.to[0]} y={vec.to[1]} attach="ne" attachDistance={12} size={12}>
                      {vec.label}
                    </Text>
                  )}
                </g>
              ))}

              {points.map((pt, idx) => (
                <g key={idx}>
                  <Point x={pt.x} y={pt.y} color={pt.color ?? palette.danger} />
                  {pt.label && (
                    <Text x={pt.x} y={pt.y} attach="ne" attachDistance={12} size={12}>
                      {pt.label}
                    </Text>
                  )}
                </g>
              ))}

              {interactivePoint && movable.element}
            </Mafs>
          </div>

          {sliders && sliders.length > 0 && (
            <div className="mt-3 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              {sliders.map((slider) => (
                <div key={slider.name} className="flex items-center gap-3 text-xs">
                  <label className="w-24 shrink-0 font-mono text-slate-700 dark:text-slate-200">
                    {slider.label ?? slider.name} = {params[slider.name].toFixed(2)}
                  </label>
                  <input
                    type="range"
                    min={slider.min ?? -5}
                    max={slider.max ?? 5}
                    step={slider.step ?? 0.1}
                    value={params[slider.name]}
                    onChange={(e) =>
                      setParams((prev) => ({
                        ...prev,
                        [slider.name]: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 flex-1 accent-indigo-600"
                  />
                </div>
              ))}
            </div>
          )}

          {tangentInfo && (
            <div className="mt-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
              Punkt ({tangentInfo.x0.toFixed(2)}, {tangentInfo.y0.toFixed(2)}) · Nachylenie
              stycznej f&apos;(x) ≈ {tangentInfo.slope.toFixed(2)}
            </div>
          )}
        </>
      )}

      {caption && (
        <figcaption className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
