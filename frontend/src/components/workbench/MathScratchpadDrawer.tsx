import { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  GitCompareArrows,
  LineChart,
  PenTool,
  Plus,
  Save,
  Terminal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  fetchScratchpad,
  runSympyAction,
  saveScratchpad,
  verifyMathStep,
} from "../../api/client";
import type {
  MathActionType,
  MathScratchpadContent,
  ScratchpadCell,
  ScratchpadScopeType,
  SketchStroke,
} from "../../types/curriculum";
import type { PlotParams } from "../../utils/safeMathEval";
import { KatexFormula } from "./KatexText";

const MathLiveInput = lazy(() =>
  import("./MathLiveInput").then((mod) => ({ default: mod.MathLiveInput })),
);
const ScratchpadMafsPlotter = lazy(() =>
  import("./ScratchpadMafsPlotter").then((mod) => ({
    default: mod.ScratchpadMafsPlotter,
  })),
);
const ScratchpadSketchCanvas = lazy(() =>
  import("./ScratchpadSketchCanvas").then((mod) => ({
    default: mod.ScratchpadSketchCanvas,
  })),
);
const ScratchpadLeanSandbox = lazy(() =>
  import("../lean/ScratchpadLeanSandbox").then((mod) => ({
    default: mod.ScratchpadLeanSandbox,
  })),
);

interface MathScratchpadDrawerProps {
  open: boolean;
  onClose: () => void;
  exerciseScopeId?: string | null;
  topicScopeId?: string | null;
  onTransferToAnswer?: (latex: string) => void;
}

const DEFAULT_CELLS: ScratchpadCell[] = [
  { id: "cell-1", latex: "" },
];

const DEFAULT_PLOT_EXPR = "a * x^2 + b * x + c";
const DEFAULT_PARAMS: PlotParams = { a: 1, b: 0, c: 0 };
const DEFAULT_LEAN_CODE = `-- Piaskownica Core Lean 4
theorem and_comm_demo (P Q : Prop) : P ∧ Q → Q ∧ P := by
  intro h
  cases h with
  | intro hp hq =>
    exact ⟨hq, hp⟩
`;

const SYMPY_ACTIONS: Array<{ id: MathActionType; label: string }> = [
  { id: "simplify", label: "Uprość" },
  { id: "diff", label: "Pochodna" },
  { id: "integrate", label: "Całka" },
  { id: "solve", label: "Rozwiąż" },
  { id: "approx", label: "Przybliż" },
];

export function MathScratchpadDrawer({
  open,
  onClose,
  exerciseScopeId,
  topicScopeId,
  onTransferToAnswer,
}: MathScratchpadDrawerProps) {
  const defaultScope: ScratchpadScopeType = exerciseScopeId
    ? "exercise"
    : topicScopeId
      ? "topic"
      : "global";

  const [scopeType, setScopeType] = useState<ScratchpadScopeType>(defaultScope);
  const [activeTab, setActiveTab] = useState<"notebook" | "plotter" | "sketch" | "lean">("notebook");
  const [cells, setCells] = useState<ScratchpadCell[]>(DEFAULT_CELLS);
  const [variable, setVariable] = useState("x");
  const [plotExpr, setPlotExpr] = useState(DEFAULT_PLOT_EXPR);
  const [params, setParams] = useState<PlotParams>(DEFAULT_PARAMS);
  const [sketchStrokes, setSketchStrokes] = useState<SketchStroke[]>([]);
  const [leanCode, setLeanCode] = useState<string>(DEFAULT_LEAN_CODE);
  const [loading, setLoading] = useState(false);
  const [savingState, setSavingState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busyCellId, setBusyCellId] = useState<string | null>(null);
  const loadedScopeKeyRef = useRef<string | null>(null);

  const effectiveScopeId =
    scopeType === "exercise" && exerciseScopeId
      ? exerciseScopeId
      : scopeType === "topic" && topicScopeId
        ? topicScopeId
        : "global";

  const scopeKey = `${scopeType}::${effectiveScopeId}`;

  // Reset scope type when opening from a new exercise/topic context
  useEffect(() => {
    if (open) {
      setScopeType(defaultScope);
    }
  }, [open, defaultScope]);

  // Load persisted scratchpad from SQLite
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setSavingState("idle");

    fetchScratchpad(scopeType, effectiveScopeId)
      .then((payload) => {
        if (cancelled) return;
        const content = payload.content;
        setCells(
          content.cells && content.cells.length > 0 ? content.cells : DEFAULT_CELLS,
        );
        setPlotExpr(content.plotExpr ?? DEFAULT_PLOT_EXPR);
        setParams(content.params ?? DEFAULT_PARAMS);
        setSketchStrokes(Array.isArray(content.sketch) ? content.sketch : []);
        setLeanCode(
          typeof content.leanCode === "string" && content.leanCode.trim()
            ? content.leanCode
            : DEFAULT_LEAN_CODE,
        );
        loadedScopeKeyRef.current = scopeKey;
      })
      .catch(() => {
        if (!cancelled) {
          setCells(DEFAULT_CELLS);
          setSketchStrokes([]);
          setLeanCode(DEFAULT_LEAN_CODE);
          loadedScopeKeyRef.current = scopeKey;
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, scopeType, effectiveScopeId, scopeKey]);

  const persistNow = async (
    nextCells: ScratchpadCell[],
    nextPlotExpr: string,
    nextParams: PlotParams,
    nextSketch: SketchStroke[],
    nextLeanCode: string,
  ) => {
    if (loadedScopeKeyRef.current !== scopeKey) return;
    setSavingState("saving");
    const payload: MathScratchpadContent = {
      cells: nextCells,
      plotExpr: nextPlotExpr,
      params: nextParams,
      sketch: nextSketch,
      leanCode: nextLeanCode,
    };
    try {
      await saveScratchpad(scopeType, effectiveScopeId, payload);
      setSavingState("saved");
    } catch {
      setSavingState("error");
    }
  };

  // Debounced autosave on edits
  useEffect(() => {
    if (!open || loading || loadedScopeKeyRef.current !== scopeKey) return;
    const timer = window.setTimeout(() => {
      void persistNow(cells, plotExpr, params, sketchStrokes, leanCode);
    }, 650);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, plotExpr, params, sketchStrokes, leanCode, open, loading, scopeKey]);

  if (!open) return null;

  const updateCell = (id: string, patch: Partial<ScratchpadCell>) => {
    setCells((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const addCell = (initialLatex = "") => {
    const newId = `cell-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCells((prev) => [...prev, { id: newId, latex: initialLatex }]);
  };

  const removeCell = (id: string) => {
    setCells((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      return filtered.length > 0 ? filtered : [{ id: `cell-${Date.now()}`, latex: "" }];
    });
  };

  const handleAction = async (cell: ScratchpadCell, action: MathActionType) => {
    if (!cell.latex.trim()) return;
    setBusyCellId(cell.id);
    try {
      const res = await runSympyAction(action, cell.latex, variable);
      updateCell(cell.id, {
        actionOutputLatex: res.result_latex,
        actionFeedback: res.feedback,
      });
    } catch (err) {
      updateCell(cell.id, {
        actionOutputLatex: "",
        actionFeedback:
          err instanceof Error ? err.message : "Nie udało się wykonać akcji SymPy.",
      });
    } finally {
      setBusyCellId(null);
    }
  };

  const handleCheckStep = async (index: number) => {
    if (index <= 0) return;
    const prevCell = cells[index - 1];
    const currCell = cells[index];
    if (!prevCell.latex.trim() || !currCell.latex.trim()) return;

    setBusyCellId(currCell.id);
    try {
      const res = await verifyMathStep(prevCell.latex, currCell.latex);
      updateCell(currCell.id, {
        stepStatus: res.passed ? "passed" : "failed",
        stepFeedback: res.feedback,
      });
    } catch (err) {
      updateCell(currCell.id, {
        stepStatus: "failed",
        stepFeedback:
          err instanceof Error ? err.message : "Błąd weryfikacji równoważności kroku.",
      });
    } finally {
      setBusyCellId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Zamknij brudnopis"
        onClick={onClose}
        className="flex-1 bg-slate-950/45 backdrop-blur-xs"
      />

      <aside
        aria-label="Brudnopis matematyczny"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1424]"
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-950 dark:text-white">
              Brudnopis matematyczny (Math Scratchpad)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {savingState === "saving"
                ? "Zapisywanie w lokalnym SQLite..."
                : savingState === "saved"
                  ? "Zapisano lokalnie (SQLite)"
                  : savingState === "error"
                    ? "Błąd zapisu brudnopisu"
                    : "Zapis automatyczny w lokalnej bazie SQLite"}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void persistNow(cells, plotExpr, params, sketchStrokes, leanCode)}
              title="Zapisz teraz"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Save className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij panel brudnopisu"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scope & Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 text-[11px] dark:bg-slate-800">
            {exerciseScopeId && (
              <button
                type="button"
                onClick={() => setScopeType("exercise")}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  scopeType === "exercise"
                    ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Zadanie
              </button>
            )}
            {topicScopeId && (
              <button
                type="button"
                onClick={() => setScopeType("topic")}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  scopeType === "topic"
                    ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Temat
              </button>
            )}
            <button
              type="button"
              onClick={() => setScopeType("global")}
              className={`rounded-md px-2 py-1 font-medium transition ${
                scopeType === "global"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Globalny
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 text-[11px] dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab("notebook")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                activeTab === "notebook"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Calculator className="h-3.5 w-3.5" />
              <span>Komórki SymPy</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("plotter")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                activeTab === "plotter"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <LineChart className="h-3.5 w-3.5" />
              <span>Wykres Mafs</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sketch")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                activeTab === "sketch"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>Szkic 2D</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("lean")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                activeTab === "lean"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Lean 4</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3 py-4">
              <div className="h-20 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
              <div className="h-20 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
            </div>
          ) : activeTab === "plotter" ? (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500">
                  Ładowanie interaktywnego wykresu Mafs...
                </div>
              }
            >
              <ScratchpadMafsPlotter
                expression={plotExpr}
                params={params}
                onExpressionChange={setPlotExpr}
                onParamsChange={setParams}
              />
            </Suspense>
          ) : activeTab === "sketch" ? (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500">
                  Ładowanie szkicownika 2D...
                </div>
              }
            >
              <ScratchpadSketchCanvas
                strokes={sketchStrokes}
                onStrokesChange={setSketchStrokes}
              />
            </Suspense>
          ) : activeTab === "lean" ? (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500">
                  Ładowanie edytora Monaco i piaskownicy Lean 4...
                </div>
              }
            >
              <ScratchpadLeanSandbox code={leanCode} onCodeChange={setLeanCode} />
            </Suspense>
          ) : (
            <div className="space-y-4">
              {/* Variable selector */}
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Każda komórka to osobny krok przekształceń.
                </span>
                <label className="flex items-center gap-1.5 font-mono text-slate-600 dark:text-slate-300">
                  <span>Zmienna:</span>
                  <input
                    type="text"
                    value={variable}
                    onChange={(e) => setVariable(e.target.value.slice(0, 6))}
                    className="w-12 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-center text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
              </div>

              {cells.map((cell, index) => (
                <div
                  key={cell.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Krok #{index + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {index > 0 && (
                        <button
                          type="button"
                          disabled={busyCellId === cell.id || !cell.latex.trim()}
                          onClick={() => void handleCheckStep(index)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                        >
                          <GitCompareArrows className="h-3 w-3" />
                          <span>Sprawdź krok</span>
                        </button>
                      )}
                      {onTransferToAnswer && (
                        <button
                          type="button"
                          disabled={!cell.latex.trim()}
                          onClick={() => {
                            onTransferToAnswer(cell.latex);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                        >
                          <ArrowUpRight className="h-3 w-3" />
                          <span>Przenieś do odpowiedzi</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeCell(cell.id)}
                        aria-label={`Usuń krok ${index + 1}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <Suspense
                    fallback={
                      <div className="h-10 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
                    }
                  >
                    <MathLiveInput
                      value={cell.latex}
                      compact
                      placeholder="Wpisz wyrażenie lub równanie..."
                      ariaLabel={`Brudnopis krok ${index + 1}`}
                      onChange={(latex) =>
                        updateCell(cell.id, {
                          latex,
                          stepStatus: "idle",
                          stepFeedback: undefined,
                        })
                      }
                    />
                  </Suspense>

                  {/* SymPy Quick Actions */}
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {SYMPY_ACTIONS.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        disabled={busyCellId === cell.id || !cell.latex.trim()}
                        onClick={() => void handleAction(cell, act.id)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500"
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>

                  {/* Step equivalence feedback */}
                  {cell.stepStatus && cell.stepStatus !== "idle" && (
                    <div
                      className={`mt-2.5 flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                        cell.stepStatus === "passed"
                          ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
                      }`}
                    >
                      {cell.stepStatus === "passed" ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{cell.stepFeedback}</span>
                    </div>
                  )}

                  {/* SymPy Quick Action Result */}
                  {cell.actionFeedback && (
                    <div className="mt-2.5 rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700/80 dark:bg-slate-950">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{cell.actionFeedback}</span>
                        {cell.actionOutputLatex && (
                          <button
                            type="button"
                            onClick={() => addCell(cell.actionOutputLatex ?? "")}
                            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            + Jako kolejny krok
                          </button>
                        )}
                      </div>
                      {cell.actionOutputLatex && (
                        <div className="mt-1.5 overflow-x-auto text-slate-900 dark:text-slate-100">
                          <KatexFormula latex={cell.actionOutputLatex} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() => addCell("")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-2.5 text-xs font-medium text-slate-600 transition hover:border-indigo-400 hover:bg-indigo-50/40 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
              >
                <Plus className="h-4 w-4" />
                <span>Dodaj nowy krok</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
