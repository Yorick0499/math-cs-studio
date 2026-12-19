import { useMemo } from "react";
import { Coordinates, Mafs, Plot } from "mafs";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import { compilePlotFunction, type PlotParams } from "../../utils/safeMathEval";

interface ScratchpadMafsPlotterProps {
  expression: string;
  params: PlotParams;
  onExpressionChange: (expr: string) => void;
  onParamsChange: (params: PlotParams) => void;
}

const PRESETS = [
  { label: "ax² + bx + c", expr: "a * x^2 + b * x + c" },
  { label: "a·sin(bx) + c", expr: "a * sin(b * x) + c" },
  { label: "(x² - 4)/(x - 2)", expr: "(x^2 - 4) / (x - 2)" },
  { label: "a·exp(bx) + c", expr: "a * exp(b * x) + c" },
];

export function ScratchpadMafsPlotter({
  expression,
  params,
  onExpressionChange,
  onParamsChange,
}: ScratchpadMafsPlotterProps) {
  const isDark = useIsDarkTheme();
  const compiled = useMemo(() => compilePlotFunction(expression), [expression]);

  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor="scratchpad-plot-expr"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Wzór funkcji f(x) (zmienne: x oraz parametry a, b, c)
        </label>
        <input
          id="scratchpad-plot-expr"
          type="text"
          value={expression}
          onChange={(e) => onExpressionChange(e.target.value)}
          placeholder="np. a * x^2 + b * x + c"
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onExpressionChange(preset.expr)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500"
            >
              {preset.label}
            </button>
          ))}
        </div>
        {compiled.error && (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{compiled.error}</p>
        )}
      </div>

      {/* Live Mafs 2D Plot */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <Mafs height={270} zoom={{ min: 0.4, max: 4 }} viewBox={{ x: [-5, 5], y: [-4, 4] }}>
          <Coordinates.Cartesian subdivisions={2} />
          {compiled.fn && (
            <Plot.OfX
              y={(x) => {
                const yVal = compiled.fn?.(x, params) ?? Number.NaN;
                return Number.isFinite(yVal) ? yVal : Number.NaN;
              }}
              color={isDark ? "#818cf8" : "#4f46e5"}
              weight={2.5}
            />
          )}
        </Mafs>
      </div>

      {/* Parameter Sliders */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
        {(["a", "b", "c"] as const).map((key) => (
          <div key={key} className="flex items-center gap-3">
            <label
              htmlFor={`slider-${key}`}
              className="w-12 shrink-0 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {key} = {params[key].toFixed(1)}
            </label>
            <input
              id={`slider-${key}`}
              type="range"
              min={-5}
              max={5}
              step={0.1}
              value={params[key]}
              onChange={(e) =>
                onParamsChange({
                  ...params,
                  [key]: Number(e.target.value),
                })
              }
              className="h-1.5 flex-1 accent-indigo-600"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
