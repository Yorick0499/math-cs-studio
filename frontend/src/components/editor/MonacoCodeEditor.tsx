import { useEffect, useRef } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { useIsDarkTheme } from "../../hooks/useIsDarkTheme";
import type { DiagnosticItem } from "../../types/curriculum";

// Local-first Monaco setup: bundle Monaco locally, never fetch scripts from external CDNs
loader.config({ monaco });

let lean4Registered = false;

function ensureLean4Language() {
  if (lean4Registered) return;
  lean4Registered = true;

  monaco.languages.register({ id: "lean4", extensions: [".lean"], aliases: ["Lean 4", "lean4"] });

  monaco.languages.setLanguageConfiguration("lean4", {
    comments: {
      lineComment: "--",
      blockComment: ["/-", "-/"],
    },
    brackets: [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
      ["⟨", "⟩"],
    ],
    autoClosingPairs: [
      { open: "(", close: ")" },
      { open: "[", close: "]" },
      { open: "{", close: "}" },
      { open: "⟨", close: "⟩" },
      { open: '"', close: '"' },
    ],
  });

  monaco.languages.setMonarchTokensProvider("lean4", {
    keywords: [
      "theorem",
      "lemma",
      "def",
      "example",
      "by",
      "where",
      "fun",
      "match",
      "with",
      "inductive",
      "structure",
      "namespace",
      "end",
      "section",
      "import",
      "open",
      "variable",
      "universe",
      "have",
      "let",
      "show",
      "calc",
      "if",
      "then",
      "else",
      "do",
      "return",
      "Prop",
      "Type",
      "Sort",
      "Nat",
      "Int",
      "Bool",
      "True",
      "False",
    ],
    tactics: [
      "rfl",
      "intro",
      "intros",
      "exact",
      "apply",
      "rw",
      "simp",
      "cases",
      "induction",
      "constructor",
      "left",
      "right",
      "assumption",
      "trivial",
      "contradiction",
      "omega",
      "decide",
      "rcases",
      "obtain",
      "refine",
      "use",
      "exists",
      "ext",
      "congr",
      "split",
    ],
    dangerWords: ["sorry", "admit", "axiom"],
    tokenizer: {
      root: [
        [/--.*$/, "comment"],
        [/\/-/, "comment", "@blockComment"],
        [/"([^"\\]|\\.)*"/, "string"],
        [/\b\d+\b/, "number"],
        [/[∀∃→↔∧∨¬⊢≤≥≠⟨⟩∘λ]/, "operator"],
        [/:=|=>|->|<->|<-/, "operator"],
        [
          /[a-zA-Z_][\w']*/,
          {
            cases: {
              "@dangerWords": "invalid",
              "@keywords": "keyword",
              "@tactics": "type.identifier",
              "@default": "identifier",
            },
          },
        ],
      ],
      blockComment: [
        [/\/-/, "comment", "@push"],
        [/-\//, "comment", "@pop"],
        [/./, "comment"],
      ],
    },
  });
}

export interface MonacoCodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  language?: "lean4" | "python" | "cpp" | "sql" | "plaintext";
  height?: number | string;
  readOnly?: boolean;
  diagnostics?: DiagnosticItem[];
  onRunShortcut?: () => void;
  onEditorReady?: (insertAtCursor: (snippet: string) => void) => void;
}

export function MonacoCodeEditor({
  value,
  onChange,
  language = "lean4",
  height = 280,
  readOnly = false,
  diagnostics = [],
  onRunShortcut,
  onEditorReady,
}: MonacoCodeEditorProps) {
  const isDark = useIsDarkTheme();
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const runShortcutRef = useRef(onRunShortcut);
  runShortcutRef.current = onRunShortcut;

  ensureLean4Language();

  const handleMount: OnMount = (editorInstance) => {
    editorRef.current = editorInstance;

    editorInstance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      runShortcutRef.current?.();
    });

    if (onEditorReady) {
      onEditorReady((snippet: string) => {
        const selection = editorInstance.getSelection();
        if (!selection) return;
        editorInstance.executeEdits("snippet-insert", [
          {
            range: selection,
            text: snippet,
            forceMoveMarkers: true,
          },
        ]);
        editorInstance.focus();
      });
    }
  };

  // Sync diagnostics into Monaco inline markers
  useEffect(() => {
    const editorInstance = editorRef.current;
    const model = editorInstance?.getModel();
    if (!model) return;

    const markers: monaco.editor.IMarkerData[] = diagnostics
      .filter((d) => typeof d.line === "number" && d.line > 0)
      .map((d) => {
        const lineNumber = Math.min(d.line ?? 1, model.getLineCount());
        const col = Math.max(1, (d.column ?? 0) + 1);
        const lineMaxCol = model.getLineMaxColumn(lineNumber);
        const severity =
          d.severity === "error"
            ? monaco.MarkerSeverity.Error
            : d.severity === "warning"
              ? monaco.MarkerSeverity.Warning
              : monaco.MarkerSeverity.Info;
        return {
          startLineNumber: lineNumber,
          startColumn: Math.min(col, lineMaxCol),
          endLineNumber: lineNumber,
          endColumn: Math.max(Math.min(col + 1, lineMaxCol), lineMaxCol),
          message: d.message,
          severity,
        };
      });

    monaco.editor.setModelMarkers(model, "math-cs-studio", markers);
  }, [diagnostics, value]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#1e1e1e]">
      <Editor
        height={height}
        language={language}
        value={value}
        theme={isDark ? "vs-dark" : "vs"}
        onChange={(next) => onChange(next ?? "")}
        onMount={handleMount}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          lineHeight: 20,
          tabSize: 2,
          insertSpaces: true,
          scrollBeyondLastLine: false,
          automaticLayout: true,
          wordWrap: "on",
          renderLineHighlight: "line",
          padding: { top: 10, bottom: 10 },
          overviewRulerBorder: false,
          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        }}
      />
    </div>
  );
}
