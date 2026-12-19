import { useEffect, useState } from "react";
import { Terminal, X } from "lucide-react";
import type { ScratchpadScopeType } from "../../types/curriculum";
import { CodePlaygroundCore } from "./CodePlaygroundCore";

interface CodePlaygroundDrawerProps {
  open: boolean;
  onClose: () => void;
  exerciseScopeId?: string | null;
  topicScopeId?: string | null;
}

export function CodePlaygroundDrawer({
  open,
  onClose,
  exerciseScopeId,
  topicScopeId,
}: CodePlaygroundDrawerProps) {
  const defaultScope: ScratchpadScopeType = exerciseScopeId
    ? "exercise"
    : topicScopeId
      ? "topic"
      : "global";

  const [scopeType, setScopeType] = useState<ScratchpadScopeType>(defaultScope);

  useEffect(() => {
    if (open) {
      setScopeType(defaultScope);
    }
  }, [open, defaultScope]);

  if (!open) return null;

  const effectiveScopeId =
    scopeType === "exercise" && exerciseScopeId
      ? exerciseScopeId
      : scopeType === "topic" && topicScopeId
        ? topicScopeId
        : "global-drawer";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Zamknij piaskownicę kodu"
        onClick={onClose}
        className="flex-1 bg-slate-950/45 backdrop-blur-xs"
      />

      <aside
        aria-label="Piaskownica kodu (Code Playground)"
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1424]"
      >
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                Piaskownica kodu (Code Playground)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Python · C++20 · SQL (SQLite) · zapis automatyczny w SQLite
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij panel kodu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scope switcher */}
        <div className="flex items-center gap-1 border-b border-slate-200/80 bg-slate-50/70 px-5 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/50">
          <span className="mr-1.5 text-slate-500 dark:text-slate-400">Zakres zapisu:</span>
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

        <div className="flex-1 overflow-y-auto p-5">
          <CodePlaygroundCore
            scopeType={scopeType}
            scopeId={effectiveScopeId}
            layout="stacked"
            editorHeight={280}
          />
        </div>
      </aside>
    </div>
  );
}
