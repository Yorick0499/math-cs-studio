import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowUpRight,
  Eraser,
  Grid2x2,
  Minus,
  PenTool,
  Trash2,
  Undo2,
} from "lucide-react";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import type { SketchStroke, SketchTool } from "../../types/curriculum";

interface ScratchpadSketchCanvasProps {
  strokes: SketchStroke[];
  onStrokesChange: (next: SketchStroke[]) => void;
}

const LOGICAL_WIDTH = 520;
const LOGICAL_HEIGHT = 360;

const COLOR_SWATCHES: Array<{ id: string; label: string; light: string; dark: string }> = [
  { id: "ink", label: "Tusz", light: "#0f172a", dark: "#e2e8f0" },
  { id: "indigo", label: "Indygo", light: "#4f46e5", dark: "#818cf8" },
  { id: "emerald", label: "Szmaragd", light: "#059669", dark: "#34d399" },
  { id: "amber", label: "Bursztyn", light: "#d97706", dark: "#fbbf24" },
  { id: "rose", label: "Róż", light: "#e11d48", dark: "#fb7185" },
];

const WIDTH_OPTIONS = [
  { label: "Cienka", value: 2 },
  { label: "Średnia", value: 3.5 },
  { label: "Gruba", value: 5.5 },
];

function resolveStrokeColor(colorKey: string, isDark: boolean): string {
  const swatch = COLOR_SWATCHES.find((s) => s.id === colorKey);
  if (swatch) return isDark ? swatch.dark : swatch.light;
  return colorKey;
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: SketchStroke, isDark: boolean) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = stroke.tool === "eraser" ? Math.max(stroke.width * 3.5, 14) : stroke.width;
  ctx.strokeStyle =
    stroke.tool === "eraser"
      ? isDark
        ? "#0b1220"
        : "#ffffff"
      : resolveStrokeColor(stroke.color, isDark);

  const pts = stroke.points;
  if (stroke.tool === "line" || stroke.tool === "arrow") {
    const start = pts[0];
    const end = pts[pts.length - 1];
    ctx.beginPath();
    ctx.moveTo(start[0], start[1]);
    ctx.lineTo(end[0], end[1]);
    ctx.stroke();

    if (stroke.tool === "arrow") {
      const dx = end[0] - start[0];
      const dy = end[1] - start[1];
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        const angle = Math.atan2(dy, dx);
        const headLen = Math.min(14, Math.max(8, stroke.width * 3.2));
        ctx.beginPath();
        ctx.moveTo(end[0], end[1]);
        ctx.lineTo(
          end[0] - headLen * Math.cos(angle - Math.PI / 6),
          end[1] - headLen * Math.sin(angle - Math.PI / 6),
        );
        ctx.moveTo(end[0], end[1]);
        ctx.lineTo(
          end[0] - headLen * Math.cos(angle + Math.PI / 6),
          end[1] - headLen * Math.sin(angle + Math.PI / 6),
        );
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) {
    ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1);
  } else {
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.stroke();
  ctx.restore();
}

export function ScratchpadSketchCanvas({
  strokes,
  onStrokesChange,
}: ScratchpadSketchCanvasProps) {
  const isDark = useIsDarkTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<SketchTool>("pen");
  const [colorId, setColorId] = useState<string>("indigo");
  const [width, setWidth] = useState<number>(3.5);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [draftStroke, setDraftStroke] = useState<SketchStroke | null>(null);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const targetW = Math.round(LOGICAL_WIDTH * dpr);
    const targetH = Math.round(LOGICAL_HEIGHT * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = isDark ? "#0b1220" : "#ffffff";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (showGrid) {
      const step = 26;
      ctx.save();
      ctx.strokeStyle = isDark ? "#1e293b" : "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < LOGICAL_WIDTH; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, LOGICAL_HEIGHT);
      }
      for (let y = step; y < LOGICAL_HEIGHT; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_WIDTH, y);
      }
      ctx.stroke();

      // Subtle center axes
      ctx.strokeStyle = isDark ? "#334155" : "#cbd5e1";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(LOGICAL_WIDTH / 2, 0);
      ctx.lineTo(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT);
      ctx.moveTo(0, LOGICAL_HEIGHT / 2);
      ctx.lineTo(LOGICAL_WIDTH, LOGICAL_HEIGHT / 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const stroke of strokes) {
      drawStroke(ctx, stroke, isDark);
    }
    if (draftStroke) {
      drawStroke(ctx, draftStroke, isDark);
    }
  }, [strokes, draftStroke, showGrid, isDark]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const toCanvasPoint = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e);
    setDraftStroke({
      id: `sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color: colorId,
      width,
      points: [pt],
    });
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!draftStroke) return;
    const pt = toCanvasPoint(e);
    setDraftStroke((prev) => {
      if (!prev) return null;
      if (prev.tool === "line" || prev.tool === "arrow") {
        return { ...prev, points: [prev.points[0], pt] };
      }
      const last = prev.points[prev.points.length - 1];
      if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 1.5) {
        return prev;
      }
      return { ...prev, points: [...prev.points, pt] };
    });
  };

  const finalizeStroke = () => {
    if (!draftStroke) return;
    onStrokesChange([...strokes, draftStroke]);
    setDraftStroke(null);
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center gap-1">
          {(
            [
              { id: "pen", label: "Pióro", icon: PenTool },
              { id: "line", label: "Odcinek", icon: Minus },
              { id: "arrow", label: "Wektor", icon: ArrowUpRight },
              { id: "eraser", label: "Gumka", icon: Eraser },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                title={item.label}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  tool === item.id
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGrid((prev) => !prev)}
            title="Przełącz siatkę współrzędnych"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              showGrid
                ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            <span>Siatka</span>
          </button>

          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => onStrokesChange(strokes.slice(0, -1))}
            title="Cofnij ostatni ruch"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Cofnij</span>
          </button>

          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => onStrokesChange([])}
            title="Wyczyść szkicownik"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Wyczyść</span>
          </button>
        </div>
      </div>

      {/* Color & Width Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Kolor:</span>
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              aria-label={`Kolor ${swatch.label}`}
              onClick={() => {
                setColorId(swatch.id);
                if (tool === "eraser") setTool("pen");
              }}
              className={`h-5 w-5 rounded-full border-2 transition ${
                colorId === swatch.id
                  ? "scale-110 border-slate-900 dark:border-white"
                  : "border-transparent"
              }`}
              style={{ backgroundColor: isDark ? swatch.dark : swatch.light }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Grubość:</span>
          {WIDTH_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setWidth(opt.value)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                width === opt.value
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Native HTML5 Canvas (zero idle CPU/GPU) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0b1220]">
        <canvas
          ref={canvasRef}
          aria-label="Szkicownik 2D brudnopisu"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finalizeStroke}
          onPointerCancel={finalizeStroke}
          className="block h-[340px] w-full cursor-crosshair touch-none"
        />
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Szkic 2D zapisuje się automatycznie jako lekkie wektory w lokalnej bazie SQLite (
        {strokes.length} elementów).
      </p>
    </div>
  );
}
