import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  Compass,
  FlaskConical,
  Lightbulb,
  Scale,
  ScrollText,
} from "lucide-react";

interface BlockProps {
  title?: string;
  children?: ReactNode;
}

interface ProofProps extends BlockProps {
  collapsible?: boolean;
}

interface VisualPlaceholderProps {
  title?: string;
  caption?: string;
}

export function Motivation({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border border-amber-200/80 bg-amber-50/70 p-5 shadow-xs dark:border-amber-500/25 dark:bg-amber-950/20">
      <header className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-800 uppercase dark:text-amber-300">
        <Compass className="h-4 w-4 shrink-0" />
        <span>Motywacja</span>
        {title && (
          <span className="font-normal tracking-normal text-amber-950 normal-case dark:text-amber-100">
            — {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function Intuition({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border border-sky-200/80 bg-sky-50/70 p-5 shadow-xs dark:border-sky-500/25 dark:bg-sky-950/20">
      <header className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-sky-800 uppercase dark:text-sky-300">
        <Lightbulb className="h-4 w-4 shrink-0" />
        <span>Intuicja</span>
        {title && (
          <span className="font-normal tracking-normal text-sky-950 normal-case dark:text-sky-100">
            — {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function FormalDef({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border border-indigo-200 bg-white p-5 shadow-xs ring-1 ring-indigo-500/10 dark:border-indigo-500/35 dark:bg-slate-900/85 dark:ring-indigo-400/10">
      <header className="mb-3 flex items-center gap-2 border-b border-indigo-100 pb-2.5 text-xs font-semibold tracking-wider text-indigo-700 uppercase dark:border-indigo-500/20 dark:text-indigo-300">
        <Scale className="h-4 w-4 shrink-0" />
        <span>Definicja formalna</span>
        {title && (
          <span className="font-semibold tracking-normal text-slate-900 normal-case dark:text-slate-100">
            · {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function Theorem({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border-l-4 border-violet-500 bg-violet-50/60 py-4 pr-5 pl-5 ring-1 ring-violet-200/80 dark:border-violet-400 dark:bg-violet-950/20 dark:ring-violet-500/25">
      <header className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-violet-800 uppercase dark:text-violet-300">
        <ScrollText className="h-4 w-4 shrink-0" />
        <span>Twierdzenie</span>
        {title && (
          <span className="font-semibold tracking-normal text-slate-950 normal-case dark:text-white">
            · {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function Proof({ title, collapsible = false, children }: ProofProps) {
  const [expanded, setExpanded] = useState(!collapsible);

  return (
    <section className="my-5 rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-900/50">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/60"
        >
          <span className="flex items-center gap-2">
            {expanded ? (
              <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            )}
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              Dowód
            </span>
            {title && (
              <span className="font-normal text-slate-700 dark:text-slate-300">· {title}</span>
            )}
          </span>
          <span className="text-xs text-indigo-600 dark:text-indigo-400">
            {expanded ? "Ukryj dowód" : "Pokaż dowód"}
          </span>
        </button>
      ) : (
        <header className="border-b border-slate-200/80 px-4 py-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:text-slate-400">
          Dowód {title ? `· ${title}` : ""}
        </header>
      )}
      {expanded && (
        <div className="academic-prose border-t border-slate-200/70 px-5 py-4 dark:border-slate-800/80">
          {children}
        </div>
      )}
    </section>
  );
}

export function Pitfall({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border border-rose-200 bg-rose-50/75 p-5 shadow-xs dark:border-rose-500/30 dark:bg-rose-950/20">
      <header className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-rose-800 uppercase dark:text-rose-300">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>Pułapka i kontrprzykład</span>
        {title && (
          <span className="font-semibold tracking-normal text-rose-950 normal-case dark:text-rose-100">
            — {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function WorkedExample({ title, children }: BlockProps) {
  return (
    <section className="my-6 rounded-xl border border-emerald-200/90 bg-emerald-50/55 p-5 shadow-xs dark:border-emerald-500/25 dark:bg-emerald-950/20">
      <header className="mb-3 flex items-center gap-2 border-b border-emerald-200/70 pb-2.5 text-xs font-semibold tracking-wider text-emerald-800 uppercase dark:border-emerald-500/20 dark:text-emerald-300">
        <BookOpenCheck className="h-4 w-4 shrink-0" />
        <span>Przykład z rozwiązaniem</span>
        {title && (
          <span className="font-semibold tracking-normal text-slate-900 normal-case dark:text-emerald-100">
            · {title}
          </span>
        )}
      </header>
      <div className="academic-prose">{children}</div>
    </section>
  );
}

export function MafsPlot({ title, caption }: VisualPlaceholderProps) {
  return (
    <figure className="my-5 rounded-xl border border-dashed border-sky-300 bg-sky-50/40 p-4 text-sm text-slate-600 dark:border-sky-700/60 dark:bg-sky-950/20 dark:text-slate-300">
      <div className="flex items-center gap-2 font-medium text-sky-800 dark:text-sky-300">
        <FlaskConical className="h-4 w-4" />
        <span>{title ?? "Interaktywny wykres 2D (Mafs)"}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {caption ?? "Interaktywny moduł Mafs zostanie uruchomiony w kamieniu milowym M3."}
      </p>
    </figure>
  );
}

export function Scene3D({ title, caption }: VisualPlaceholderProps) {
  return (
    <figure className="my-5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-4 text-sm text-slate-600 dark:border-indigo-700/60 dark:bg-indigo-950/20 dark:text-slate-300">
      <div className="flex items-center gap-2 font-medium text-indigo-800 dark:text-indigo-300">
        <FlaskConical className="h-4 w-4" />
        <span>{title ?? "Interaktywna scena 3D (React Three Fiber)"}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {caption ?? "Scena 3D (frameloop='demand') zostanie uruchomiona w kamieniu milowym M3."}
      </p>
    </figure>
  );
}

export const pedagogicalMdxComponents = {
  Motivation,
  Intuition,
  FormalDef,
  Theorem,
  Proof,
  Pitfall,
  WorkedExample,
  MafsPlot,
  Scene3D,
};
