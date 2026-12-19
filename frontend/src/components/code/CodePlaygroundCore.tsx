import { useEffect, useMemo, useRef, useState } from "react";
import { Cpu, Play, RotateCcw, Save } from "lucide-react";
import {
  fetchCodeScratchpad,
  fetchRuntimes,
  runSandboxCode,
  saveCodeScratchpad,
} from "../../api/client";
import type {
  ExecutionResult,
  RuntimeInfo,
  RuntimeKey,
  ScratchpadScopeType,
} from "../../types/curriculum";
import { MonacoCodeEditor } from "../editor/MonacoCodeEditor";
import { CodeOutputPanel } from "./CodeOutputPanel";

interface CodePlaygroundCoreProps {
  scopeType: ScratchpadScopeType;
  scopeId: string;
  layout?: "split" | "stacked";
  editorHeight?: number;
}

const STARTER_SNIPPETS: Record<RuntimeKey, { code: string; stdin: string }> = {
  python: {
    code: `import numpy as np
import matplotlib.pyplot as plt
import pandas as pd

x = np.linspace(-2 * np.pi, 2 * np.pi, 160)
y = np.sin(x) * np.exp(-0.15 * np.abs(x))

plt.figure(figsize=(5.5, 3.0))
plt.plot(x, y, color="#4f46e5", linewidth=2, label="sin(x) · e^(-0.15|x|)")
plt.axhline(0, color="#94a3b8", linewidth=0.8)
plt.grid(True, alpha=0.3)
plt.legend()
plt.title("Drganie tłumione — Python + Matplotlib")
plt.show()

df = pd.DataFrame({
    "x": np.round(x[::40], 2),
    "f(x)": np.round(y[::40], 4),
})
display(df, title="Próbka wartości funkcji")
print(f"Maksimum na siatce: {y.max():.4f}")
`,
    stdin: "",
  },
  cpp: {
    code: `#include <iostream>
#include <vector>
#include <numeric>

int main() {
    int n = 0;
    if (!(std::cin >> n)) {
        std::cout << "Podaj liczbę n oraz n elementów na stdin.\\n";
        return 0;
    }
    std::vector<long long> values(n);
    for (int i = 0; i < n; ++i) {
        std::cin >> values[i];
    }
    long long sum = std::accumulate(values.begin(), values.end(), 0LL);
    std::cout << "Liczba elementów: " << n << "\\n";
    std::cout << "Suma: " << sum << "\\n";
    return 0;
}
`,
    stdin: "5\n10 20 30 40 50\n",
  },
  sql: {
    code: `-- Baza danych SQLite w pamięci (in-memory)
CREATE TABLE kursy (
  id INTEGER PRIMARY KEY,
  nazwa TEXT NOT NULL,
  ects INTEGER NOT NULL
);

INSERT INTO kursy VALUES
  (1, 'Analiza matematyczna I', 6),
  (2, 'Algebra liniowa', 6),
  (3, 'Algorytmy i struktury danych', 7),
  (4, 'Logika i dowody formalne', 5);

SELECT nazwa, ects
FROM kursy
WHERE ects >= 6
ORDER BY ects DESC, nazwa ASC;
`,
    stdin: "",
  },
};

export function CodePlaygroundCore({
  scopeType,
  scopeId,
  layout = "split",
  editorHeight = 360,
}: CodePlaygroundCoreProps) {
  const [runtimes, setRuntimes] = useState<RuntimeInfo[]>([]);
  const [runtime, setRuntime] = useState<RuntimeKey>("python");
  const [code, setCode] = useState<string>(STARTER_SNIPPETS.python.code);
  const [stdin, setStdin] = useState<string>(STARTER_SNIPPETS.python.stdin);
  const [dataScience, setDataScience] = useState<boolean>(true);
  const [plotFormat, setPlotFormat] = useState<"svg" | "png">("svg");
  const [running, setRunning] = useState<boolean>(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [savingState, setSavingState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const loadedScopeRef = useRef<string | null>(null);

  const scopeKey = `${scopeType}::${scopeId}`;

  // Auto-detect host runtimes via GET /api/runtimes
  useEffect(() => {
    let cancelled = false;
    fetchRuntimes()
      .then((list) => {
        if (!cancelled) setRuntimes(list);
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load persisted code scratchpad from SQLite
  useEffect(() => {
    let cancelled = false;
    setSavingState("idle");

    fetchCodeScratchpad(scopeType, scopeId)
      .then((payload) => {
        if (cancelled) return;
        const c = payload.content;
        const nextRt: RuntimeKey =
          c.runtime === "cpp" || c.runtime === "sql" || c.runtime === "python"
            ? c.runtime
            : "python";
        setRuntime(nextRt);
        setCode(typeof c.code === "string" && c.code.trim() ? c.code : STARTER_SNIPPETS[nextRt].code);
        setStdin(typeof c.stdin === "string" ? c.stdin : STARTER_SNIPPETS[nextRt].stdin);
        setDataScience(typeof c.dataScience === "boolean" ? c.dataScience : true);
        setPlotFormat(c.plotFormat === "png" ? "png" : "svg");
        loadedScopeRef.current = scopeKey;
      })
      .catch(() => {
        if (!cancelled) {
          loadedScopeRef.current = scopeKey;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [scopeType, scopeId, scopeKey]);

  const persistNow = async () => {
    if (loadedScopeRef.current !== scopeKey) return;
    setSavingState("saving");
    try {
      await saveCodeScratchpad(scopeType, scopeId, runtime, {
        runtime,
        code,
        stdin,
        dataScience,
        plotFormat,
      });
      setSavingState("saved");
    } catch {
      setSavingState("error");
    }
  };

  // Debounced autosave
  useEffect(() => {
    if (loadedScopeRef.current !== scopeKey) return;
    const timer = window.setTimeout(() => {
      void persistNow();
    }, 750);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runtime, code, stdin, dataScience, plotFormat, scopeKey]);

  const activeRuntimeInfo = useMemo(
    () => runtimes.find((r) => r.id === runtime) ?? null,
    [runtimes, runtime],
  );

  const handleSelectRuntime = (next: RuntimeKey) => {
    setRuntime(next);
    setCode(STARTER_SNIPPETS[next].code);
    setStdin(STARTER_SNIPPETS[next].stdin);
    setResult(null);
  };

  const handleRun = async () => {
    if (!code.trim()) return;
    setRunning(true);
    try {
      const res = await runSandboxCode({
        runtime,
        code,
        stdin,
        data_science: dataScience,
        plot_format: plotFormat,
      });
      setResult(res);
    } catch (err) {
      setResult({
        runtime,
        status: "error",
        exit_code: null,
        stdout: "",
        stderr:
          err instanceof Error ? err.message : "Nie udało się uruchomić piaskownicy kodu.",
        truncated: false,
        duration_ms: 0,
        diagnostics: [],
        artifacts: [],
      });
    } finally {
      setRunning(false);
    }
  };

  const editorPane = (
    <div className="flex min-h-0 flex-col space-y-3">
      {/* Runtime selector & limits toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-900">
          {(["python", "cpp", "sql"] as const).map((rtKey) => {
            const info = runtimes.find((r) => r.id === rtKey);
            const label =
              rtKey === "python" ? "Python 3" : rtKey === "cpp" ? "C++20" : "SQL (SQLite)";
            const unavailable = info !== undefined && !info.available;
            return (
              <button
                key={rtKey}
                type="button"
                onClick={() => handleSelectRuntime(rtKey)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  runtime === rtKey
                    ? "bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span>{label}</span>
                {unavailable && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Niedostępny" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {runtime === "python" && (
            <>
              <button
                type="button"
                onClick={() => setDataScience((prev) => !prev)}
                title="Przełącz limit RAM piaskownicy (512 MB vs 1 GB dla NumPy/Matplotlib/Pandas)"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono transition ${
                  dataScience
                    ? "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                    : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                <Cpu className="h-3 w-3" />
                <span>{dataScience ? "RAM 1 GB (Data Science)" : "RAM 512 MB"}</span>
              </button>

              <select
                aria-label="Format wykresów Matplotlib"
                value={plotFormat}
                onChange={(e) => setPlotFormat(e.target.value as "svg" | "png")}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="svg">Wykres: SVG</option>
                <option value="png">Wykres: PNG</option>
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setCode(STARTER_SNIPPETS[runtime].code);
              setStdin(STARTER_SNIPPETS[runtime].stdin);
              setResult(null);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Przykład</span>
          </button>

          <button
            type="button"
            onClick={() => void persistNow()}
            title="Zapisz kod w SQLite"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Save className="h-3 w-3" />
            <span>
              {savingState === "saving"
                ? "Zapis..."
                : savingState === "saved"
                  ? "Zapisano"
                  : "Zapisz"}
            </span>
          </button>
        </div>
      </div>

      {/* Auto-detected host capabilities strip */}
      {activeRuntimeInfo && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-mono">{activeRuntimeInfo.version ?? activeRuntimeInfo.label}</span>
          {activeRuntimeInfo.capabilities.map((cap) => (
            <span
              key={cap}
              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {cap}
            </span>
          ))}
          {activeRuntimeInfo.install_hint && (
            <span className="text-amber-700 dark:text-amber-300">
              · {activeRuntimeInfo.install_hint}
            </span>
          )}
        </div>
      )}

      {/* Local-first Monaco Editor */}
      <MonacoCodeEditor
        value={code}
        onChange={setCode}
        language={runtime}
        height={editorHeight}
        diagnostics={result?.diagnostics ?? []}
        onRunShortcut={() => void handleRun()}
      />

      {/* Standard input (stdin) */}
      {runtime !== "sql" && (
        <div>
          <label
            htmlFor={`stdin-${scopeKey}`}
            className="mb-1 block font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400"
          >
            Wejście standardowe (stdin)
          </label>
          <textarea
            id={`stdin-${scopeKey}`}
            rows={2}
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            placeholder="Opcjonalne dane wejściowe przekazywane na stdin..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      )}

      {/* Run button */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={running || !code.trim()}
          onClick={() => void handleRun()}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{running ? "Wykonywanie..." : "Uruchom kod (Ctrl+Enter)"}</span>
        </button>
      </div>
    </div>
  );

  if (layout === "stacked") {
    return (
      <div className="space-y-4">
        {editorPane}
        <CodeOutputPanel result={result} running={running} compact />
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="min-w-0">{editorPane}</div>
      <div className="min-w-0 overflow-y-auto">
        <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          Wynik wykonania i artefakty (stdout / wykresy / tabele)
        </h3>
        <CodeOutputPanel result={result} running={running} />
      </div>
    </div>
  );
}
