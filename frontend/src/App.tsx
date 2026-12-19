import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Code2,
  GitBranch,
  Menu,
  Moon,
  NotebookPen,
  Sigma,
  Sun,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import { fetchManifest, fetchProgress, fetchTopic } from "./api/client";
import { SidebarTree } from "./components/SidebarTree";
import { SyllabusDagGraph } from "./components/SyllabusDagGraph";
import { TheoryReader } from "./components/TheoryReader";
import { useTheme } from "./hooks/useTheme";
import type {
  CurriculumManifest,
  ProgressOverview,
  TopicContentPayload,
} from "./types/curriculum";

// Strict lazy-loading guardrail: heavy MathLive / Mafs / Monaco modules load only when opened
const ExerciseWorkbench = lazy(() =>
  import("./components/workbench/ExerciseWorkbench").then((mod) => ({
    default: mod.ExerciseWorkbench,
  })),
);
const MathScratchpadDrawer = lazy(() =>
  import("./components/workbench/MathScratchpadDrawer").then((mod) => ({
    default: mod.MathScratchpadDrawer,
  })),
);
const CodeLabView = lazy(() =>
  import("./components/code/CodePlaygroundLab").then((mod) => ({
    default: mod.CodeLabView,
  })),
);
const CodePlaygroundDrawer = lazy(() =>
  import("./components/code/CodePlaygroundDrawer").then((mod) => ({
    default: mod.CodePlaygroundDrawer,
  })),
);

type ViewMode = "reader" | "workbench" | "dag" | "lab";

function parseHashRoute(): { view: ViewMode; topicId: string | null } {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash === "dag") {
    return { view: "dag", topicId: null };
  }
  if (hash === "lab") {
    return { view: "lab", topicId: null };
  }
  if (hash.startsWith("workbench/")) {
    return {
      view: "workbench",
      topicId: decodeURIComponent(hash.slice("workbench/".length)),
    };
  }
  if (hash === "workbench") {
    return { view: "workbench", topicId: null };
  }
  if (hash.startsWith("topic/")) {
    return { view: "reader", topicId: decodeURIComponent(hash.slice("topic/".length)) };
  }
  return { view: "reader", topicId: null };
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [manifest, setManifest] = useState<CurriculumManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressOverview | null>(null);

  const initial = parseHashRoute();
  const [view, setView] = useState<ViewMode>(initial.view);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(initial.topicId);
  const [topicData, setTopicData] = useState<TopicContentPayload | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Slide-over Math Scratchpad & Code Playground Drawer state
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [scratchpadContext, setScratchpadContext] = useState<{
    exerciseScopeId?: string | null;
    topicScopeId?: string | null;
    onTransfer?: (latex: string) => void;
  }>({});
  const [codeDrawerOpen, setCodeDrawerOpen] = useState(false);

  const refreshProgress = useCallback(() => {
    fetchProgress()
      .then((data) => setProgress(data))
      .catch(() => {
        // Non-blocking progress refresh
      });
  }, []);

  // Load curriculum manifest & progress on mount
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchManifest();
        if (cancelled) return;
        setManifest(data);
        setSelectedTopicId((prev) => prev ?? data.topics[0]?.id ?? null);
        refreshProgress();
      } catch (err) {
        if (!cancelled) {
          setManifestError(
            err instanceof Error ? err.message : "Nie udało się połączyć z API.",
          );
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshProgress]);

  // Keep hash navigation synchronized with browser history
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setView(parsed.view);
      if (parsed.topicId) {
        setSelectedTopicId(parsed.topicId);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Fetch topic content whenever selectedTopicId changes
  useEffect(() => {
    if (!selectedTopicId) {
      setTopicData(null);
      return;
    }

    let cancelled = false;
    setTopicLoading(true);
    setTopicError(null);

    fetchTopic(selectedTopicId)
      .then((payload) => {
        if (!cancelled) {
          setTopicData(payload);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTopicData(null);
          setTopicError(
            err instanceof Error ? err.message : "Błąd wczytywania tematu.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTopicLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTopicId]);

  const handleSelectTopic = (topicId: string) => {
    setSelectedTopicId(topicId);
    setView("reader");
    setMobileMenuOpen(false);
    window.location.hash = `topic/${encodeURIComponent(topicId)}`;
  };

  const handleOpenWorkbench = (topicId?: string) => {
    const target = topicId ?? selectedTopicId;
    if (target) {
      setSelectedTopicId(target);
      window.location.hash = `workbench/${encodeURIComponent(target)}`;
    } else {
      window.location.hash = "workbench";
    }
    setView("workbench");
    setMobileMenuOpen(false);
  };

  const handleOpenDag = () => {
    setView("dag");
    setMobileMenuOpen(false);
    window.location.hash = "dag";
  };

  const handleOpenLab = () => {
    setView("lab");
    setMobileMenuOpen(false);
    window.location.hash = "lab";
  };

  const handleOpenReader = () => {
    setView("reader");
    if (selectedTopicId) {
      window.location.hash = `topic/${encodeURIComponent(selectedTopicId)}`;
    }
  };

  const handleOpenGlobalScratchpad = () => {
    setScratchpadContext({
      exerciseScopeId: null,
      topicScopeId: selectedTopicId,
      onTransfer: undefined,
    });
    setScratchpadOpen(true);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF9F7] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Top Academic Navigation Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200/90 bg-white/90 px-4 backdrop-blur-sm dark:border-slate-800/90 dark:bg-[#0D1424]/90">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Przełącz panel nawigacji"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={handleOpenReader}
            className="flex items-center gap-2 text-left"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Sigma className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-950 dark:text-white">
              Math &amp; CS Studio
            </span>
          </button>

          <nav
            className="ml-2 hidden items-center gap-1 rounded-lg bg-slate-100 p-1 sm:flex dark:bg-slate-900"
            aria-label="Tryb widoku"
          >
            <button
              type="button"
              onClick={handleOpenReader}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                view === "reader"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Teoria</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenWorkbench()}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                view === "workbench"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Warsztat zadań</span>
            </button>
            <button
              type="button"
              onClick={handleOpenDag}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                view === "dag"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>Graf DAG</span>
            </button>
            <button
              type="button"
              onClick={handleOpenLab}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                view === "lab"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Lab kodu</span>
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenGlobalScratchpad}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-1.5 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
          >
            <NotebookPen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Brudnopis</span>
          </button>

          <button
            type="button"
            onClick={() => setCodeDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Kod</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Przełącz na tryb jasny" : "Przełącz na tryb ciemny"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Tryb jasny</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Tryb ciemny</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {manifestError ? (
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-rose-300 bg-rose-50 p-6 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
            <h2 className="font-semibold">Błąd połączenia z lokalnym backendem</h2>
            <p className="mt-1">{manifestError}</p>
            <p className="mt-2 font-mono text-xs opacity-80">
              Uruchom środowisko poleceniem: make dev
            </p>
          </div>
        </main>
      ) : !manifest ? (
        <main className="flex flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
          Wczytywanie programu nauczania...
        </main>
      ) : (
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Desktop Sidebar */}
          <div className="hidden w-72 shrink-0 lg:block">
            <SidebarTree
              manifest={manifest}
              progress={progress}
              selectedTopicId={selectedTopicId}
              onSelectTopic={handleSelectTopic}
              onOpenDag={handleOpenDag}
            />
          </div>

          {/* Mobile Sidebar Drawer */}
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-40 flex lg:hidden">
              <div className="w-72 max-w-[82vw] shadow-xl">
                <SidebarTree
                  manifest={manifest}
                  progress={progress}
                  selectedTopicId={selectedTopicId}
                  onSelectTopic={handleSelectTopic}
                  onOpenDag={handleOpenDag}
                />
              </div>
              <button
                type="button"
                aria-label="Zamknij nawigację"
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 bg-slate-950/50 backdrop-blur-xs"
              />
            </div>
          )}

          {/* Active View Pane */}
          <main className="min-w-0 flex-1 overflow-y-auto">
            {view === "dag" ? (
              <SyllabusDagGraph
                manifest={manifest}
                selectedTopicId={selectedTopicId}
                onSelectTopic={handleSelectTopic}
              />
            ) : view === "lab" ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">
                    Ładowanie Labu kodu i edytora Monaco...
                  </div>
                }
              >
                <CodeLabView />
              </Suspense>
            ) : view === "workbench" ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">
                    Ładowanie Warsztatu zadań i edytora MathLive...
                  </div>
                }
              >
                <ExerciseWorkbench
                  manifest={manifest}
                  selectedTopicId={selectedTopicId}
                  progress={progress}
                  onProgressRefresh={refreshProgress}
                  onOpenTheory={handleSelectTopic}
                  onOpenScratchpad={({ exerciseScopeId, topicScopeId, onTransfer }) => {
                    setScratchpadContext({ exerciseScopeId, topicScopeId, onTransfer });
                    setScratchpadOpen(true);
                  }}
                />
              </Suspense>
            ) : (
              <TheoryReader
                manifest={manifest}
                topic={topicData}
                topicProgress={
                  selectedTopicId ? (progress?.topics[selectedTopicId] ?? null) : null
                }
                loading={topicLoading}
                error={topicError}
                onSelectTopic={handleSelectTopic}
                onOpenWorkbench={(tid) => handleOpenWorkbench(tid)}
                onOpenDag={handleOpenDag}
              />
            )}
          </main>
        </div>
      )}

      {/* Lazy-Loaded Slide-Over Math Scratchpad Drawer */}
      {scratchpadOpen && (
        <Suspense fallback={null}>
          <MathScratchpadDrawer
            open={scratchpadOpen}
            onClose={() => setScratchpadOpen(false)}
            exerciseScopeId={scratchpadContext.exerciseScopeId}
            topicScopeId={scratchpadContext.topicScopeId}
            onTransferToAnswer={scratchpadContext.onTransfer}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Slide-Over Code Playground Drawer */}
      {codeDrawerOpen && (
        <Suspense fallback={null}>
          <CodePlaygroundDrawer
            open={codeDrawerOpen}
            onClose={() => setCodeDrawerOpen(false)}
            exerciseScopeId={scratchpadContext.exerciseScopeId}
            topicScopeId={selectedTopicId}
          />
        </Suspense>
      )}
    </div>
  );
}
