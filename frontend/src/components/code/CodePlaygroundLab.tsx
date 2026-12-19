import { Terminal } from "lucide-react";
import { CodePlaygroundCore } from "./CodePlaygroundCore";

export function CodeLabView() {
  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col px-6 py-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 pb-3.5 dark:border-slate-800">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-950 dark:text-white">
            <Terminal className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <span>Lab kodu (Code Playground)</span>
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Lokalna piaskownica Python (NumPy, Matplotlib, Pandas), C++20 (`g++`) i SQL (SQLite
            in-memory) z limitami CPU/RAM i zapisem w SQLite.
          </p>
        </div>
      </header>

      <CodePlaygroundCore
        scopeType="global"
        scopeId="lab-main"
        layout="split"
        editorHeight={400}
      />
    </div>
  );
}
