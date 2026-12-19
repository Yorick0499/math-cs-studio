import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type {
  LeanStatusPayload,
  LeanTacticState,
  VerificationResult,
} from "../../types/curriculum";

interface LeanInfoviewPanelProps {
  leanStatus: LeanStatusPayload | null;
  result: VerificationResult | null;
  loading?: boolean;
}

export function LeanInfoviewPanel({
  leanStatus,
  result,
  loading = false,
}: LeanInfoviewPanelProps) {
  const [copied, setCopied] = useState(false);

  const staticChecks =
    result?.details && typeof result.details.static_checks === "object"
      ? (result.details.static_checks as {
          no_sorry?: boolean;
          signature_ok?: boolean;
          signature_message?: string;
        })
      : null;

  const tacticStates: LeanTacticState[] = Array.isArray(result?.details?.tactic_states)
    ? (result.details.tactic_states as LeanTacticState[])
    : [];

  const isUnavailable =
    result?.status === "unavailable" || (leanStatus !== null && !leanStatus.available);

  const installCommand =
    (typeof result?.details?.install_command === "string"
      ? result.details.install_command
      : leanStatus?.install_command) ??
    "curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf | sh";

  const handleCopyInstall = () => {
    void navigator.clipboard?.writeText(installCommand);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
          <Terminal className="h-3.5 w-3.5 text-indigo-500" />
          <span>Stan taktyk (Lean 4 Infoview)</span>
        </div>
        {leanStatus && (
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] ${
              leanStatus.available
                ? "border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                : "border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            }`}
          >
            {leanStatus.available ? (
              <>
                <ShieldCheck className="h-3 w-3" />
                <span>Core Lean 4 gotowy</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3" />
                <span>Tryb degradacji (brak Lean 4)</span>
              </>
            )}
          </span>
        )}
      </div>

      {/* Graceful Degradation Banner when Lean/Lake is missing */}
      {isUnavailable && (
        <div className="rounded-lg border border-amber-300/80 bg-amber-50/90 p-3 text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/25 dark:text-amber-100">
          <p className="font-semibold">
            Lokalny kompilator Lean 4 (`lake` / `lean`) nie został wykryty
          </p>
          <p className="mt-1 text-[11px] leading-relaxed opacity-90">
            Edytor dowodów i statyczna walidacja sygnatur działają nadal, natomiast pełna
            weryfikacja kernela wymaga instalacji lekkiego narzędzia{" "}
            <span className="font-mono font-semibold">elan</span> (bez pobierania Mathlib).
          </p>
          <div className="mt-2 flex items-center gap-2 rounded-md bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-100">
            <code className="flex-1 overflow-x-auto whitespace-nowrap">{installCommand}</code>
            <button
              type="button"
              onClick={handleCopyInstall}
              title="Kopiuj polecenie instalacji"
              className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? "Skopiowano" : "Kopiuj"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Static Proof Integrity Checks */}
      {staticChecks && (
        <div className="flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
              staticChecks.no_sorry
                ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "bg-rose-100/80 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
            }`}
          >
            {staticChecks.no_sorry ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            <span>{staticChecks.no_sorry ? "Brak sorry/admit" : "Wykryto lukę sorry/admit"}</span>
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
              staticChecks.signature_ok
                ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "bg-rose-100/80 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
            }`}
          >
            {staticChecks.signature_ok ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            <span>
              {staticChecks.signature_ok
                ? "Sygnatura twierdzenia zgodna"
                : "Niezgodna sygnatura twierdzenia"}
            </span>
          </span>
        </div>
      )}

      {loading ? (
        <p className="py-2 text-[11px] text-slate-500 dark:text-slate-400">
          Uruchamianie `lake env lean --json` (semafor max 2 procesy)...
        </p>
      ) : !result ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Kliknij <strong>Sprawdź stan taktyk</strong> lub <strong>Sprawdź dowód</strong>{" "}
          (<kbd className="rounded bg-slate-200 px-1 font-mono text-[10px] dark:bg-slate-800">Ctrl+Enter</kbd>),
          aby zobaczyć cele dowodowe i diagnostykę Lean 4.
        </p>
      ) : (
        <div className="space-y-2.5">
          {/* Tactic States / Unsolved Goals */}
          {tacticStates.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                Aktywne cele dowodowe ({tacticStates.length})
              </div>
              {tacticStates.map((st, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-indigo-200/80 bg-white p-2.5 font-mono text-[11px] dark:border-indigo-500/30 dark:bg-slate-950"
                >
                  {st.line !== null && (
                    <div className="mb-1 text-[10px] text-slate-400">
                      Linia {st.line}
                      {st.column !== null ? `, kol. ${st.column + 1}` : ""}
                    </div>
                  )}
                  {st.goals.map((g, gIdx) => (
                    <div key={gIdx} className="space-y-0.5 not-first:mt-2 not-first:border-t not-first:border-slate-200 not-first:pt-2 dark:not-first:border-slate-800">
                      {g.case && (
                        <div className="font-semibold text-amber-600 dark:text-amber-400">
                          {g.case}
                        </div>
                      )}
                      {g.hypotheses.map((hyp, hIdx) => (
                        <div key={hIdx} className="text-slate-600 dark:text-slate-300">
                          {hyp}
                        </div>
                      ))}
                      <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                        {g.goal}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* Diagnostics list */}
          {result.diagnostics.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Diagnostyka kompilatora ({result.diagnostics.length})
              </div>
              {result.diagnostics.map((diag, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                    diag.severity === "error"
                      ? "border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/25 dark:text-rose-200"
                      : diag.severity === "warning"
                        ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200"
                        : "border-sky-200 bg-sky-50/70 text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/25 dark:text-sky-200"
                  }`}
                >
                  {diag.severity === "error" ? (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : diag.severity === "warning" ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    {typeof diag.line === "number" && (
                      <span className="mr-1.5 font-mono text-[10px] font-bold opacity-75">
                        [L{diag.line}
                        {typeof diag.column === "number" ? `:${diag.column + 1}` : ""}]
                      </span>
                    )}
                    <span className="whitespace-pre-wrap font-mono">{diag.message}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.passed && result.diagnostics.length === 0 && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Brak otwartych celów — dowód formalny jest kompletny!</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
