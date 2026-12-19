import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Info,
  Table2,
  Terminal,
  XCircle,
} from "lucide-react";
import type { ExecutionArtifact, ExecutionResult } from "../../types/curriculum";

interface CodeOutputPanelProps {
  result: ExecutionResult | null;
  running?: boolean;
  compact?: boolean;
}

interface ParsedTable {
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
  total_rows?: number;
  truncated?: boolean;
}

function parseTableArtifact(artifact: ExecutionArtifact): ParsedTable | null {
  if (artifact.kind !== "application/json") return null;
  try {
    const parsed = JSON.parse(artifact.data) as Partial<ParsedTable>;
    if (Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
      return {
        columns: parsed.columns.map(String),
        rows: parsed.rows,
        total_rows: parsed.total_rows,
        truncated: parsed.truncated,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function CodeOutputPanel({
  result,
  running = false,
  compact = false,
}: CodeOutputPanelProps) {
  if (running) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
        Uruchamianie w izolowanej piaskownicy (TemporaryDirectory, semafor max 2)...
      </div>
    );
  }

  if (!result) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
        Kliknij <strong>Uruchom</strong> lub naciśnij{" "}
        <kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
          Ctrl+Enter
        </kbd>
        , aby zobaczyć wyjście <span className="font-mono">stdout</span>, diagnostykę kompilatora,
        wykresy Matplotlib oraz tabele Pandas / SQL.
      </div>
    );
  }

  const statusMeta =
    result.status === "ok"
      ? {
          label: "Zakończono pomyślnie",
          cls: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
          Icon: CheckCircle2,
        }
      : result.status === "timeout"
        ? {
            label: "Przekroczono limit czasu",
            cls: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
            Icon: Clock,
          }
        : result.status === "unavailable"
          ? {
              label: "Środowisko niedostępne",
              cls: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
              Icon: AlertTriangle,
            }
          : {
              label: "Błąd wykonania / kompilacji",
              cls: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
              Icon: XCircle,
            };

  const StatusIcon = statusMeta.Icon;

  return (
    <div className="space-y-3">
      {/* Execution Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/70">
        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium ${statusMeta.cls}`}
        >
          <StatusIcon className="h-3.5 w-3.5" />
          <span>{statusMeta.label}</span>
        </span>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span>runtime: {result.runtime}</span>
          {result.exit_code !== null && <span>exit: {result.exit_code}</span>}
          <span>{result.duration_ms} ms</span>
          {result.truncated && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              Przycięto do 64 KB
            </span>
          )}
        </div>
      </div>

      {/* Parsed Diagnostics (GCC / Python / SQL) */}
      {result.diagnostics.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            Diagnostyka ({result.diagnostics.length})
          </div>
          {result.diagnostics.map((diag, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                diag.severity === "error"
                  ? "border-rose-200 bg-rose-50/75 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/25 dark:text-rose-200"
                  : diag.severity === "warning"
                    ? "border-amber-200 bg-amber-50/75 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200"
                    : "border-sky-200 bg-sky-50/75 text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/25 dark:text-sky-200"
              }`}
            >
              {diag.severity === "error" ? (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : diag.severity === "warning" ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <div className="min-w-0 flex-1 font-mono text-[11px]">
                {typeof diag.line === "number" && (
                  <span className="mr-1.5 font-bold opacity-80">
                    [L{diag.line}
                    {typeof diag.column === "number" ? `:${diag.column + 1}` : ""}]
                  </span>
                )}
                <span className="whitespace-pre-wrap">{diag.message}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Rich Artifacts: Matplotlib Plots (SVG / PNG) & Pandas / SQL Tables */}
      {result.artifacts.length > 0 && (
        <div className="space-y-3">
          {result.artifacts.map((art, idx) => {
            if (art.kind === "image/svg+xml" || art.kind === "image/png") {
              const src =
                art.kind === "image/png"
                  ? `data:image/png;base64,${art.data}`
                  : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art.data)}`;
              return (
                <figure
                  key={idx}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <figcaption className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                    <span>{art.title ?? `Wykres #${idx + 1}`}</span>
                  </figcaption>
                  <div className="flex justify-center rounded-lg bg-white p-2">
                    <img
                      src={src}
                      alt={art.title ?? "Wygenerowany wykres"}
                      className={compact ? "max-h-64 w-auto object-contain" : "max-h-96 w-auto object-contain"}
                    />
                  </div>
                </figure>
              );
            }

            const table = parseTableArtifact(art);
            if (table) {
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/80"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Table2 className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{art.title ?? `Tabela #${idx + 1}`}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {table.rows.length}
                      {table.truncated ? "+" : ""} wierszy
                    </span>
                  </div>
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full border-collapse text-left font-mono text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <tr>
                          {table.columns.map((col, cIdx) => (
                            <th
                              key={cIdx}
                              className="border-b border-slate-200 px-3 py-1.5 font-semibold dark:border-slate-700"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-slate-800 dark:text-slate-200">
                        {table.rows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={Math.max(1, table.columns.length)}
                              className="px-3 py-2 text-center text-slate-400"
                            >
                              (brak wierszy)
                            </td>
                          </tr>
                        ) : (
                          table.rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="whitespace-nowrap px-3 py-1.5">
                                  {cell === null ? (
                                    <span className="italic text-slate-400">NULL</span>
                                  ) : (
                                    String(cell)
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            return null;
          })}
        </div>
      )}

      {/* Stdout */}
      {result.stdout && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 border-b border-slate-800 px-3 py-1.5 font-mono text-[11px] text-slate-400">
            <Terminal className="h-3.5 w-3.5 text-emerald-400" />
            <span>stdout</span>
          </div>
          <pre
            className={`overflow-auto p-3 font-mono text-xs leading-relaxed ${
              compact ? "max-h-48" : "max-h-72"
            }`}
          >
            {result.stdout}
          </pre>
        </div>
      )}

      {/* Stderr */}
      {result.stderr && (
        <div className="overflow-hidden rounded-xl border border-rose-300/80 bg-rose-950/95 text-rose-100 dark:border-rose-500/35">
          <div className="flex items-center gap-1.5 border-b border-rose-900/80 px-3 py-1.5 font-mono text-[11px] text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>stderr</span>
          </div>
          <pre
            className={`overflow-auto p-3 font-mono text-xs leading-relaxed ${
              compact ? "max-h-44" : "max-h-64"
            }`}
          >
            {result.stderr}
          </pre>
        </div>
      )}

      {!result.stdout && !result.stderr && result.artifacts.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
          Program zakończył się bez wyjścia na <span className="font-mono">stdout</span>.
        </div>
      )}
    </div>
  );
}
