import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Lightbulb,
  NotebookPen,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  fetchSectionExercises,
  fetchTopicExercises,
  verifyCodeExercise,
  verifyGeometryExercise,
  verifyLeanExercise,
  verifyMathExercise,
} from "../../api/client";
import type {
  CurriculumManifest,
  GeometrySnapshot,
  ProgressOverview,
  VerificationResult,
  WorkbenchExercise,
} from "../../types/curriculum";
import { KatexFormula, KatexText } from "./KatexText";
import { MasteryMatrix } from "./MasteryMatrix";

const MathLiveInput = lazy(() =>
  import("./MathLiveInput").then((mod) => ({ default: mod.MathLiveInput })),
);
const JsxGraphWorkspace = lazy(() =>
  import("../geometry/JsxGraphWorkspace").then((mod) => ({
    default: mod.JsxGraphWorkspace,
  })),
);
const Geometry3DWorkspace = lazy(() =>
  import("../geometry/Geometry3DWorkspace").then((mod) => ({
    default: mod.Geometry3DWorkspace,
  })),
);
const LeanProofWorkspace = lazy(() =>
  import("../lean/LeanProofWorkspace").then((mod) => ({
    default: mod.LeanProofWorkspace,
  })),
);
const CodeExerciseWorkspace = lazy(() =>
  import("../code/CodeExerciseWorkspace").then((mod) => ({
    default: mod.CodeExerciseWorkspace,
  })),
);

interface ExerciseWorkbenchProps {
  manifest: CurriculumManifest;
  selectedTopicId: string | null;
  progress: ProgressOverview | null;
  onProgressRefresh: () => void;
  onOpenTheory: (topicId: string) => void;
  onOpenScratchpad: (opts: {
    exerciseScopeId: string;
    topicScopeId: string;
    onTransfer: (latex: string) => void;
  }) => void;
}

const TIER_LABELS: Record<1 | 2 | 3 | 4, { name: string; pill: string }> = {
  1: {
    name: "T1 Fundament",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  2: {
    name: "T2 Standard",
    pill: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300",
  },
  3: {
    name: "T3 Zaawansowany",
    pill: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  },
  4: {
    name: "T4 Wyzwanie",
    pill: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300",
  },
};

const QUICK_SYMBOLS = [
  { label: "a/b", snippet: "\\frac{}{}" },
  { label: "√", snippet: "\\sqrt{}" },
  { label: "xⁿ", snippet: "^" },
  { label: "ε", snippet: "\\varepsilon" },
  { label: "π", snippet: "\\pi" },
];

export function ExerciseWorkbench({
  manifest,
  selectedTopicId,
  progress,
  onProgressRefresh,
  onOpenTheory,
  onOpenScratchpad,
}: ExerciseWorkbenchProps) {
  const [scopeMode, setScopeMode] = useState<"topic" | "section">("topic");
  const [exercises, setExercises] = useState<WorkbenchExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "todo" | "solved">("all");
  const [randomSetIds, setRandomSetIds] = useState<string[] | null>(null);

  // Active exercise state
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [submission, setSubmission] = useState("");
  const [codeStdin, setCodeStdin] = useState("");
  const [geometrySnapshot, setGeometrySnapshot] = useState<GeometrySnapshot | null>(null);
  const [rawLatexMode, setRawLatexMode] = useState(false);
  const [revealedHints, setRevealedHints] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);

  const selectedTopicMeta = useMemo(
    () => manifest.topics.find((t) => t.id === selectedTopicId) ?? manifest.topics[0] ?? null,
    [manifest.topics, selectedTopicId],
  );

  // Load exercises for topic or section problem set
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRandomSetIds(null);

    const request =
      scopeMode === "topic" && selectedTopicMeta
        ? fetchTopicExercises(selectedTopicMeta.id)
        : fetchSectionExercises(selectedTopicMeta?.domain, undefined);

    request
      .then((items) => {
        if (!cancelled) {
          setExercises(items);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Błąd pobierania zadań.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scopeMode, selectedTopicMeta]);

  const isSolved = (ex: WorkbenchExercise): boolean => {
    const topicProg = progress?.topics[ex.topic_id];
    return Boolean(topicProg?.solved_exercise_ids.includes(ex.id));
  };

  const availableModes = useMemo(() => {
    return Array.from(new Set(exercises.map((e) => e.mode))).sort();
  }, [exercises]);

  const filteredExercises = useMemo(() => {
    const base = randomSetIds
      ? randomSetIds
          .map((key) => exercises.find((e) => `${e.topic_id}::${e.id}` === key))
          .filter((e): e is WorkbenchExercise => Boolean(e))
      : exercises;

    return base.filter((ex) => {
      if (tierFilter !== 0 && ex.difficulty !== tierFilter) return false;
      if (modeFilter !== "all" && ex.mode !== modeFilter) return false;
      const solved = isSolved(ex);
      if (statusFilter === "solved" && !solved) return false;
      if (statusFilter === "todo" && solved) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises, tierFilter, modeFilter, statusFilter, randomSetIds, progress]);

  const activeExercise = useMemo(() => {
    if (filteredExercises.length === 0) return null;
    if (activeKey) {
      const found = filteredExercises.find((e) => `${e.topic_id}::${e.id}` === activeKey);
      if (found) return found;
    }
    return filteredExercises[0];
  }, [filteredExercises, activeKey]);

  // Reset per-exercise workspace state when switching exercises
  const activeUniqueId = activeExercise
    ? `${activeExercise.topic_id}::${activeExercise.id}`
    : null;

  useEffect(() => {
    setSubmission("");
    setCodeStdin("");
    setGeometrySnapshot(null);
    setRevealedHints(0);
    setShowSolution(false);
    setResult(null);
  }, [activeUniqueId]);

  const handleGenerateRandomSet = () => {
    const pool = exercises.filter((ex) => {
      if (tierFilter !== 0 && ex.difficulty !== tierFilter) return false;
      if (modeFilter !== "all" && ex.mode !== modeFilter) return false;
      return true;
    });
    if (pool.length === 0) return;

    // Fisher-Yates shuffle & pick up to 4 exercises
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const chosen = shuffled.slice(0, Math.min(4, shuffled.length));
    const keys = chosen.map((e) => `${e.topic_id}::${e.id}`);
    setRandomSetIds(keys);
    setActiveKey(keys[0] ?? null);
  };

  const isGeometry2D = activeExercise?.mode === "geometry_2d";
  const isGeometry3D = activeExercise?.mode === "geometry_3d";
  const isGeometryMode = isGeometry2D || isGeometry3D;
  const isLeanMode = activeExercise?.mode === "lean_proof";
  const isCodeMode =
    activeExercise?.mode === "code_python" ||
    activeExercise?.mode === "code_cpp" ||
    activeExercise?.mode === "code_sql";

  const handleVerify = async (inspectOnly = false) => {
    if (!activeExercise) return;
    if (isGeometryMode) {
      if (!geometrySnapshot) return;
    } else if (!submission.trim()) {
      return;
    }

    setVerifying(true);
    try {
      const res = isGeometryMode
        ? await verifyGeometryExercise(
            activeExercise.topic_id,
            activeExercise.id,
            geometrySnapshot ?? {},
          )
        : isLeanMode
          ? await verifyLeanExercise(
              activeExercise.topic_id,
              activeExercise.id,
              submission,
              inspectOnly,
            )
          : isCodeMode
            ? await verifyCodeExercise(
                activeExercise.topic_id,
                activeExercise.id,
                submission,
                codeStdin,
              )
            : await verifyMathExercise(
                activeExercise.topic_id,
                activeExercise.id,
                submission,
              );
      setResult(res);
      if (!inspectOnly) {
        onProgressRefresh();
      }
    } catch (err) {
      setResult({
        engine: isGeometryMode
          ? "geometry"
          : isLeanMode
            ? "lean"
            : isCodeMode
              ? "code"
              : "sympy",
        mode: activeExercise.mode,
        status: "error",
        passed: false,
        feedback:
          err instanceof Error ? err.message : "Nie udało się zweryfikować odpowiedzi.",
        diagnostics: [],
        details: {},
      });
    } finally {
      setVerifying(false);
    }
  };

  const masteryData = useMemo(() => {
    if (!progress) return null;
    if (scopeMode === "topic" && selectedTopicMeta) {
      return progress.topics[selectedTopicMeta.id]?.tiers ?? null;
    }
    return progress.overall.tiers;
  }, [progress, scopeMode, selectedTopicMeta]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Workbench Control & Mastery Bar */}
      <div className="shrink-0 border-b border-slate-200/90 bg-white/85 px-5 py-3 dark:border-slate-800/90 dark:bg-[#0D1424]/90">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setScopeMode("topic")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  scopeMode === "topic"
                    ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Zadania tematu
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("section")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  scopeMode === "section"
                    ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Zbiór zadań (Problem Set)
              </button>
            </div>

            <button
              type="button"
              onClick={handleGenerateRandomSet}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Losuj zestaw ćwiczeń</span>
            </button>

            {randomSetIds && (
              <button
                type="button"
                onClick={() => setRandomSetIds(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Pokaż wszystkie</span>
              </button>
            )}
          </div>

          {masteryData && (
            <MasteryMatrix
              label={scopeMode === "topic" ? "Opanowanie tematu:" : "Opanowanie ogólne:"}
              tiers={masteryData}
              compact
            />
          )}
        </div>

        {/* Filter Row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          {/* Tier filter */}
          <div className="flex flex-wrap items-center gap-1">
            {([0, 1, 2, 3, 4] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  tierFilter === tier
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {tier === 0 ? "Wszystkie poziomy" : `T${tier}`}
              </button>
            ))}
          </div>

          {/* Mode filter */}
          <select
            aria-label="Filtruj według trybu weryfikacji"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">Wszystkie tryby</option>
            {availableModes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {/* Status filter */}
          <select
            aria-label="Filtruj według statusu"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "todo" | "solved")}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">Status: wszystkie</option>
            <option value="todo">Do rozwiązania</option>
            <option value="solved">Rozwiązane</option>
          </select>

          <span className="ml-auto font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Wyświetlono: {filteredExercises.length} / {exercises.length}
          </span>
        </div>
      </div>

      {/* Main Split-Screen Body */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
          Wczytywanie banku zadań...
        </div>
      ) : error ? (
        <div className="p-6 text-sm text-rose-600 dark:text-rose-400">{error}</div>
      ) : !activeExercise ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Brak zadań spełniających wybrane filtry.
          </p>
          <button
            type="button"
            onClick={() => {
              setTierFilter(0);
              setModeFilter("all");
              setStatusFilter("all");
              setRandomSetIds(null);
            }}
            className="mt-3 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Wyczyść filtry
          </button>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-200 overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-800">
          {/* LEFT PANE: Exercise selector + Prompt + Progressive Hints + Full Solution */}
          <section className="flex min-h-0 flex-col overflow-y-auto p-6">
            {/* Compact exercise switcher pills */}
            <div className="mb-5 flex flex-wrap gap-1.5">
              {filteredExercises.map((ex, idx) => {
                const key = `${ex.topic_id}::${ex.id}`;
                const active = key === activeUniqueId;
                const solved = isSolved(ex);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveKey(key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-100"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    <span className="font-mono text-[11px]">#{idx + 1}</span>
                    <span className="max-w-[16ch] truncate">{ex.title}</span>
                    {solved && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                  </button>
                );
              })}
            </div>

            {/* Exercise header */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-md border px-2 py-0.5 font-mono font-semibold ${
                  TIER_LABELS[activeExercise.difficulty].pill
                }`}
              >
                {TIER_LABELS[activeExercise.difficulty].name}
              </span>
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5" />
                {activeExercise.estimated_minutes} min
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {activeExercise.mode}
              </span>
              <button
                type="button"
                onClick={() => onOpenTheory(activeExercise.topic_id)}
                className="ml-auto inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Wróć do teorii</span>
              </button>
            </div>

            <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-950 dark:text-white">
              {activeExercise.title}
            </h1>

            {/* Prompt Card */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-[15px] leading-relaxed text-slate-800 shadow-xs dark:border-slate-800 dark:bg-slate-900/75 dark:text-slate-100">
              <KatexText text={activeExercise.prompt_mdx} />
            </div>

            {/* Concepts */}
            {activeExercise.concepts.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {activeExercise.concepts.map((concept) => (
                  <span
                    key={concept}
                    className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-400"
                  >
                    #{concept}
                  </span>
                ))}
              </div>
            )}

            {/* Progressive Hints */}
            <div className="mt-6 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-300">
                  <Lightbulb className="h-4 w-4" />
                  <span>Wskazówki progresywne ({revealedHints}/{activeExercise.hints.length})</span>
                </span>
                {revealedHints < activeExercise.hints.length && (
                  <button
                    type="button"
                    onClick={() => setRevealedHints((h) => h + 1)}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                  >
                    Pokaż wskazówkę #{revealedHints + 1}
                  </button>
                )}
              </div>

              {activeExercise.hints.slice(0, revealedHints).map((hint, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/25 dark:bg-amber-950/20 dark:text-amber-100"
                >
                  <span className="mr-1.5 font-mono text-xs font-bold text-amber-700 dark:text-amber-300">
                    [{idx + 1}]
                  </span>
                  <KatexText text={hint} />
                </div>
              ))}
            </div>

            {/* Collapsible Full Solution */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/50">
              <button
                type="button"
                onClick={() => setShowSolution((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/60"
              >
                <span className="flex items-center gap-2">
                  {showSolution ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                  <span>Pełne rozwiązanie wzorcowe</span>
                </span>
                <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                  {showSolution ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showSolution ? "Ukryj" : "Odsłoń"}
                </span>
              </button>
              {showSolution && (
                <div className="border-t border-slate-200 px-4 py-3.5 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-200">
                  <KatexText text={activeExercise.solution_mdx} />
                </div>
              )}
            </div>
          </section>

          {/* RIGHT PANE: MathLive / JSXGraph 2D / R3F 3D / Lean 4 Workspace + Verification + Scratchpad */}
          <section className="flex min-h-0 flex-col overflow-y-auto bg-white/50 p-6 dark:bg-slate-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {isGeometry2D
                  ? "Konstrukcja geometryczna 2D (JSXGraph)"
                  : isGeometry3D
                    ? "Konstrukcja przestrzenna 3D (React Three Fiber)"
                    : isLeanMode
                      ? "Dowód formalny (Lean 4 + Monaco)"
                      : isCodeMode
                        ? "Piaskownica kodu (Monaco + Sandbox)"
                        : "Twoja odpowiedź (SymPy + MathLive)"}
              </h2>
              <div className="flex items-center gap-2">
                {!isGeometryMode && !isLeanMode && !isCodeMode && (
                  <button
                    type="button"
                    onClick={() => setRawLatexMode((prev) => !prev)}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {rawLatexMode ? "Tryb MathLive WYSIWYG" : "Tryb surowy LaTeX"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOpenScratchpad({
                      exerciseScopeId: `${activeExercise.topic_id}::${activeExercise.id}`,
                      topicScopeId: activeExercise.topic_id,
                      onTransfer:
                        isGeometryMode || isLeanMode || isCodeMode
                          ? () => {
                              // Geometry, Lean, and Code modes use dedicated structured workspaces
                            }
                          : (latex) => setSubmission(latex),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  <span>Brudnopis</span>
                </button>
              </div>
            </div>

            {isGeometry2D ? (
              <div className="mt-4">
                <Suspense
                  fallback={
                    <div className="flex h-[340px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                      Ładowanie interaktywnej planszy JSXGraph 2D...
                    </div>
                  }
                >
                  <JsxGraphWorkspace
                    exerciseKey={activeUniqueId ?? activeExercise.id}
                    workspace={activeExercise.workspace}
                    onSnapshotChange={setGeometrySnapshot}
                  />
                </Suspense>
              </div>
            ) : isGeometry3D ? (
              <div className="mt-4">
                <Suspense
                  fallback={
                    <div className="flex h-[340px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                      Ładowanie sceny 3D (React Three Fiber, tryb demand)...
                    </div>
                  }
                >
                  <Geometry3DWorkspace
                    exerciseKey={activeUniqueId ?? activeExercise.id}
                    workspace={activeExercise.workspace}
                    onSnapshotChange={setGeometrySnapshot}
                  />
                </Suspense>
              </div>
            ) : isLeanMode ? (
              <div className="mt-4">
                <Suspense
                  fallback={
                    <div className="flex h-[340px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                      Ładowanie edytora Monaco i panelu Lean 4 Infoview...
                    </div>
                  }
                >
                  <LeanProofWorkspace
                    exerciseKey={activeUniqueId ?? activeExercise.id}
                    workspace={activeExercise.workspace}
                    code={submission}
                    onCodeChange={setSubmission}
                    result={result}
                    verifying={verifying}
                    onVerify={() => void handleVerify(false)}
                    onInspectGoals={() => void handleVerify(true)}
                  />
                </Suspense>
              </div>
            ) : isCodeMode ? (
              <div className="mt-4">
                <Suspense
                  fallback={
                    <div className="flex h-[340px] items-center justify-center rounded-xl border border-slate-200 bg-slate-100/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                      Ładowanie edytora Monaco i piaskownicy kodu...
                    </div>
                  }
                >
                  <CodeExerciseWorkspace
                    exerciseKey={activeUniqueId ?? activeExercise.id}
                    mode={activeExercise.mode}
                    workspace={activeExercise.workspace}
                    code={submission}
                    onCodeChange={setSubmission}
                    stdin={codeStdin}
                    onStdinChange={setCodeStdin}
                    verifyResult={result}
                    verifying={verifying}
                    onVerify={() => void handleVerify(false)}
                  />
                </Suspense>
              </div>
            ) : (
              <>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Wpisz wynik w edytorze wzorów (skrót{" "}
                  <kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                    Ctrl+Enter
                  </kbd>{" "}
                  sprawdza odpowiedź).
                </p>

                {/* Formula Input */}
                <div className="mt-4">
                  {rawLatexMode ? (
                    <textarea
                      rows={3}
                      value={submission}
                      onChange={(e) => setSubmission(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void handleVerify();
                        }
                      }}
                      placeholder="np. \frac{x + 7}{4} lub 6t - 2"
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  ) : (
                    <Suspense
                      fallback={
                        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />
                      }
                    >
                      <MathLiveInput
                        value={submission}
                        onChange={setSubmission}
                        onSubmit={() => void handleVerify()}
                        placeholder="Wpisz odpowiedź matematyczną..."
                        ariaLabel="Odpowiedź do zadania"
                      />
                    </Suspense>
                  )}
                </div>

                {/* Quick LaTeX insert chips */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Wstaw:</span>
                  {QUICK_SYMBOLS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setSubmission((prev) => `${prev}${item.snippet}`)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Live LaTeX Preview */}
                {submission.trim() && (
                  <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Podgląd zapisu:</span>
                      <span className="font-mono">{submission}</span>
                    </div>
                    <div className="mt-1.5 overflow-x-auto text-base text-slate-900 dark:text-slate-100">
                      <KatexFormula latex={submission} />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Submit button */}
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={verifying || (isGeometryMode ? !geometrySnapshot : !submission.trim())}
                onClick={() => void handleVerify(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>
                  {verifying
                    ? isGeometryMode
                      ? "Weryfikacja niezmienników..."
                      : isLeanMode
                        ? "Weryfikacja (Lean 4)..."
                        : isCodeMode
                          ? "Uruchamianie testów..."
                          : "Sprawdzanie (SymPy)..."
                    : isGeometryMode
                      ? "Sprawdź konstrukcję"
                      : isLeanMode
                        ? "Sprawdź dowód (Lean 4)"
                        : isCodeMode
                          ? "Sprawdź rozwiązanie (Testy)"
                          : "Sprawdź odpowiedź"}
                </span>
              </button>
              {!isGeometryMode && !isLeanMode && !isCodeMode && submission && (
                <button
                  type="button"
                  onClick={() => {
                    setSubmission("");
                    setResult(null);
                  }}
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Wyczyść
                </button>
              )}
            </div>

            {/* Verification Result Banner */}
            {result && (
              <div
                className={`mt-5 rounded-xl border p-4 text-sm ${
                  result.passed
                    ? "border-emerald-300 bg-emerald-50/90 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-950/25 dark:text-emerald-100"
                    : "border-rose-300 bg-rose-50/90 text-rose-950 dark:border-rose-500/35 dark:bg-rose-950/25 dark:text-rose-100"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {result.passed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {result.passed ? "Zadanie zaliczone!" : "Jeszcze nie do końca..."}
                    </p>
                    <p className="mt-0.5 text-xs opacity-90">{result.feedback}</p>
                    {typeof result.details.parsed_latex === "string" && (
                      <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-white/70 px-2.5 py-1 text-xs dark:bg-slate-900/60">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                        <span>Zinterpretowano jako:</span>
                        <KatexFormula latex={result.details.parsed_latex} />
                      </div>
                    )}
                    {Array.isArray(result.details.checks) && result.details.checks.length > 0 && (
                      <ul className="mt-2.5 space-y-1 text-xs">
                        {(
                          result.details.checks as Array<{
                            label?: string;
                            passed?: boolean;
                            feedback?: string;
                          }>
                        ).map((chk, idx) => (
                          <li key={idx} className="flex items-center gap-1.5">
                            {chk.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                            )}
                            <span className="font-medium">{chk.label}:</span>
                            <span className="opacity-85">{chk.feedback}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
