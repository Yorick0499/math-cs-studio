import { useEffect, useRef, useState } from "react";
import { Eye, Play, RotateCcw } from "lucide-react";
import { fetchLeanStatus, verifyLeanSandbox } from "../../api/client";
import type { LeanStatusPayload, VerificationResult } from "../../types/curriculum";
import { MonacoCodeEditor } from "../editor/MonacoCodeEditor";
import { LeanInfoviewPanel } from "./LeanInfoviewPanel";

interface ScratchpadLeanSandboxProps {
  code: string;
  onCodeChange: (next: string) => void;
}

const LEAN_PRESETS: Array<{ label: string; code: string }> = [
  {
    label: "Logika (P ∧ Q → Q ∧ P)",
    code: `-- Przemienność koniunkcji w Core Lean 4
theorem and_comm_demo (P Q : Prop) : P ∧ Q → Q ∧ P := by
  intro h
  cases h with
  | intro hp hq =>
    exact ⟨hq, hp⟩
`,
  },
  {
    label: "Indukcja (0 + n = n)",
    code: `-- Indukcja strukturalna po liczbach naturalnych
theorem zero_add_demo (n : Nat) : 0 + n = n := by
  induction n with
  | zero => rfl
  | succ k ih =>
    simp [Nat.add_succ, ih]
`,
  },
  {
    label: "Przechodniość implikacji",
    code: `-- Dowód bezpośredni implikacji
theorem imp_trans_demo (P Q R : Prop) : (P → Q) → (Q → R) → (P → R) := by
  intro hpq hqr hp
  exact hqr (hpq hp)
`,
  },
];

const UNICODE_BAR = ["→", "↔", "∧", "∨", "¬", "∀", "∃", "⟨, ⟩"];

export function ScratchpadLeanSandbox({
  code,
  onCodeChange,
}: ScratchpadLeanSandboxProps) {
  const [leanStatus, setLeanStatus] = useState<LeanStatusPayload | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const insertRef = useRef<((snippet: string) => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLeanStatus()
      .then((st) => {
        if (!cancelled) setLeanStatus(st);
      })
      .catch(() => {
        // Non-blocking status check
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRun = async (inspectOnly: boolean) => {
    if (!code.trim()) return;
    setRunning(true);
    try {
      const res = await verifyLeanSandbox(code, inspectOnly);
      setResult(res);
    } catch (err) {
      setResult({
        engine: "lean",
        mode: "lean_sandbox",
        status: "error",
        passed: false,
        feedback:
          err instanceof Error ? err.message : "Nie udało się uruchomić piaskownicy Lean 4.",
        diagnostics: [],
        details: {},
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Piaskownica Core Lean 4 (bez Mathlib)
        </span>
        <div className="flex flex-wrap gap-1">
          {LEAN_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                onCodeChange(preset.code);
                setResult(null);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unicode quick bar */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[11px] text-slate-400">Wstaw:</span>
        {UNICODE_BAR.map((sym) => (
          <button
            key={sym}
            type="button"
            onClick={() => {
              if (insertRef.current) {
                insertRef.current(sym);
              } else {
                onCodeChange(`${code}${sym}`);
              }
            }}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {sym}
          </button>
        ))}
      </div>

      <MonacoCodeEditor
        value={code}
        onChange={onCodeChange}
        language="lean4"
        height={240}
        diagnostics={result?.diagnostics ?? []}
        onRunShortcut={() => void handleRun(false)}
        onEditorReady={(fn) => {
          insertRef.current = fn;
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={running || !code.trim()}
          onClick={() => void handleRun(false)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{running ? "Kompilacja Lean 4..." : "Zweryfikuj w Lean 4"}</span>
        </button>
        <button
          type="button"
          disabled={running || !code.trim()}
          onClick={() => void handleRun(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Stan taktyk</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onCodeChange(LEAN_PRESETS[0].code);
            setResult(null);
          }}
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Przykład</span>
        </button>
      </div>

      <LeanInfoviewPanel leanStatus={leanStatus} result={result} loading={running} />
    </div>
  );
}
