import { useEffect, useMemo, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { runSandboxCode } from "../../api/client";
import type {
  ExecutionResult,
  RuntimeKey,
  VerificationResult,
} from "../../types/curriculum";
import { MonacoCodeEditor } from "../editor/MonacoCodeEditor";
import { CodeOutputPanel } from "./CodeOutputPanel";

interface CodeExerciseWorkspaceProps {
  exerciseKey: string;
  mode: string;
  workspace?: Record<string, unknown> | null;
  code: string;
  onCodeChange: (next: string) => void;
  stdin: string;
  onStdinChange: (next: string) => void;
  verifyResult: VerificationResult | null;
  verifying: boolean;
  onVerify: () => void;
}

function modeToRuntime(mode: string): RuntimeKey {
  if (mode === "code_cpp") return "cpp";
  if (mode === "code_sql") return "sql";
  return "python";
}

function extractStarterCode(mode: string, workspace?: Record<string, unknown> | null): string {
  if (workspace && typeof workspace.template === "string" && workspace.template.trim()) {
    return workspace.template;
  }
  if (mode === "code_cpp") {
    return "#include <iostream>\nint main() {\n    // Twoje rozwiązanie C++\n    return 0;\n}\n";
  }
  if (mode === "code_sql") {
    return "-- Wpisz zapytanie SQL poniżej:\nSELECT 1;\n";
  }
  return "# Wpisz rozwiązanie w Pythonie poniżej:\n";
}

export function CodeExerciseWorkspace({
  exerciseKey,
  mode,
  workspace,
  code,
  onCodeChange,
  stdin,
  onStdinChange,
  verifyResult,
  verifying,
  onVerify,
}: CodeExerciseWorkspaceProps) {
  const runtime = modeToRuntime(mode);
  const starter = useMemo(() => extractStarterCode(mode, workspace), [mode, workspace]);
  const defaultStdin = useMemo(
    () => (workspace && typeof workspace.stdin === "string" ? workspace.stdin : ""),
    [workspace],
  );
  const setupSql = useMemo(
    () => (workspace && typeof workspace.setup_sql === "string" ? workspace.setup_sql : ""),
    [workspace],
  );

  const [previewRunning, setPreviewRunning] = useState(false);
  const [previewResult, setPreviewResult] = useState<ExecutionResult | null>(null);

  useEffect(() => {
    onCodeChange(starter);
    onStdinChange(defaultStdin);
    setPreviewResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseKey, starter, defaultStdin]);

  const activeExecution: ExecutionResult | null = useMemo(() => {
    if (
      verifyResult?.details &&
      typeof verifyResult.details.execution === "object" &&
      verifyResult.details.execution !== null
    ) {
      return verifyResult.details.execution as ExecutionResult;
    }
    return previewResult;
  }, [verifyResult, previewResult]);

  const handlePreviewRun = async () => {
    if (!code.trim()) return;
    setPreviewRunning(true);
    try {
      const res = await runSandboxCode({
        runtime,
        code,
        stdin,
        data_science: runtime === "python",
        plot_format: "svg",
        setup_sql: setupSql,
      });
      setPreviewResult(res);
    } finally {
      setPreviewRunning(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-600 dark:text-slate-300">
          Edytor Monaco ({runtime.toUpperCase()}) · uruchom podgląd lub zweryfikuj testami.
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={previewRunning || verifying || !code.trim()}
            onClick={() => void handlePreviewRun()}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            <Play className="h-3 w-3" />
            <span>{previewRunning ? "Uruchamianie..." : "Uruchom (Podgląd)"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCodeChange(starter);
              onStdinChange(defaultStdin);
              setPreviewResult(null);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetuj kod</span>
          </button>
        </div>
      </div>

      <MonacoCodeEditor
        value={code}
        onChange={onCodeChange}
        language={runtime}
        height={260}
        diagnostics={activeExecution?.diagnostics ?? []}
        onRunShortcut={onVerify}
      />

      {runtime !== "sql" && (
        <div>
          <label className="mb-1 block font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Testowe wejście (stdin) dla podglądu
          </label>
          <textarea
            rows={2}
            value={stdin}
            onChange={(e) => onStdinChange(e.target.value)}
            placeholder="Opcjonalne dane wejściowe..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      )}

      <CodeOutputPanel
        result={activeExecution}
        running={previewRunning || verifying}
        compact
      />
    </div>
  );
}
