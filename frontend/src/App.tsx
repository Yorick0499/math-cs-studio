import { useEffect, useState } from "react";
import {
  BookOpen,
  GitBranch,
  Menu,
  Moon,
  Sigma,
  Sun,
  X,
} from "lucide-react";
import { fetchManifest, fetchTopic } from "./api/client";
import { SidebarTree } from "./components/SidebarTree";
import { SyllabusDagGraph } from "./components/SyllabusDagGraph";
import { TheoryReader } from "./components/TheoryReader";
import { useTheme } from "./hooks/useTheme";
import type { CurriculumManifest, TopicContentPayload } from "./types/curriculum";

type ViewMode = "reader" | "dag";

function parseHashRoute(): { view: ViewMode; topicId: string | null } {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash === "dag") {
    return { view: "dag", topicId: null };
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

  const initial = parseHashRoute();
  const [view, setView] = useState<ViewMode>(initial.view);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(initial.topicId);
  const [topicData, setTopicData] = useState<TopicContentPayload | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Load curriculum manifest on mount
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchManifest();
        if (cancelled) return;
        setManifest(data);
        setSelectedTopicId((prev) => prev ?? data.topics[0]?.id ?? null);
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
  }, []);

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

  const handleOpenDag = () => {
    setView("dag");
    setMobileMenuOpen(false);
    window.location.hash = "dag";
  };

  const handleOpenReader = () => {
    setView("reader");
    if (selectedTopicId) {
      window.location.hash = `topic/${encodeURIComponent(selectedTopicId)}`;
    }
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
            className="ml-3 hidden items-center gap-1 rounded-lg bg-slate-100 p-1 sm:flex dark:bg-slate-900"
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
              <span>Czytelnik teorii</span>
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
              <span>Graf zależności (DAG)</span>
            </button>
          </nav>
        </div>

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
            ) : (
              <TheoryReader
                manifest={manifest}
                topic={topicData}
                loading={topicLoading}
                error={topicError}
                onSelectTopic={handleSelectTopic}
                onOpenDag={handleOpenDag}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
