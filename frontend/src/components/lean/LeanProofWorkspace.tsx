import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, RotateCcw, Sparkles } from "lucide-react";
import { fetchLeanStatus } from "../../api/client";
import type { LeanStatusPayload, VerificationResult } from "../../types/curriculum";
import { MonacoCodeEditor } from "../editor/MonacoCodeEditor";
import { LeanInfoviewPanel } from "./LeanInfoviewPanel";

interface LeanProofWorkspaceProps {
  exerciseKey: string;
  workspace?: Record<string, unknown> | null;
  code: string;
  onCodeChange: (next: string) => void;
  result: VerificationResult | null;
  verifying: boolean;
  onVerify: () => void;
  onInspectGoals: () => void;
}

const UNICODE_CHIPS = [
  { label: "→", insert: "→" },
  { label: "↔", insert: "↔" },
  { label: "∧", insert: "∧" },
  { label: "∨", insert: "∨" },
  { label: "¬", insert: "¬" },
  { label: "∀", insert: "∀" },
  { label: "∃", insert: "∃" },
  { label: "⟨,⟩", insert: "⟨, ⟩" },
];

const TACTIC_CHIPS = [
  "rfl",
  "intro h",
  "exact ",
  "cases h with",
  "constructor",
  "rw []",
  "induction n with",
  "simp",
];

function extractTemplate(workspace?: Record<string, unknown> | null): string {
  if (workspace && typeof workspace.template === "string" && workspace.template.trim()) {
    return workspace.template;
  }
  return "-- Wpisz swój dowód w Lean 4 poniżej:\ntheorem example_proof (n : Nat) : n + 0 = n := by\n  sorry\n";
}

export function LeanProofWorkspace({
  exerciseKey,
  workspace,
  code,
  onCodeChange,
  result,
  verifying,
  onVerify,
  onInspectGoals,
}: LeanProofWorkspaceProps) {
  const [leanStatus, setLeanStatus] = useState<LeanStatusPayload | null>(null);
  const insertFnRef = useRef<((snippet: string) => void) | null>(null);

  const template = useMemo(() => extractTemplate(workspace), [workspace]);

  // Fetch host Lean 4 status once on mount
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

  // Hydrate fill-in-the-blank template whenever switching Lean exercises
  useEffect(() => {
    onCodeChange(template);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseKey, template]);

  const handleInsert = (snippet: string) => {
    if (insertFnRef.current) {
      insertFnRef.current(snippet);
    } else {
      onCodeChange(`${code}${snippet}`);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: template badge, inspect goals, reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
          <span>Uzupełnij szablon dowodu (zastąp `sorry` krokami taktyk)</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={verifying || !code.trim()}
            onClick={onInspectGoals}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            <Eye className="h-3 w-3" />
            <span>Sprawdź stan taktyk</span>
          </button>
          <button
            type="button"
            onClick={() => onCodeChange(template)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetuj szablon</span>
          </button>
        </div>
      </div>

      {/* Unicode & Tactic quick insert bars */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[11px] text-slate-400">Symbole:</span>
        {UNICODE_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => handleInsert(chip.insert)}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {chip.label}
          </button>
        ))}
        <span className="mr-1 ml-2 text-[11px] text-slate-400">Taktyki:</span>
        {TACTIC_CHIPS.map((tac) => (
          <button
            key={tac}
            type="button"
            onClick={() => handleInsert(tac)}
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-300"
          >
            {tac.trim()}
          </button>
        ))}
      </div>

      {/* Local-First Monaco Editor (Lean 4 syntax + diagnostics markers) */}
      <MonacoCodeEditor
        value={code}
        onChange={onCodeChange}
        language="lean4"
        height={265}
        diagnostics={result?.diagnostics ?? []}
        onRunShortcut={onVerify}
        onEditorReady={(fn) => {
          insertFnRef.current = fn;
        }}
      />

      {/* Tactic State Infoview Panel */}
      <LeanInfoviewPanel leanStatus={leanStatus} result={result} loading={verifying} />
    </div>
  );
}
