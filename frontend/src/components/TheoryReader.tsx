import { Suspense, lazy, useMemo } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  GitBranch,
  Layers,
  Tag,
} from "lucide-react";
import type {
  CurriculumManifest,
  ManifestTopic,
  TopicContentPayload,
} from "../types/curriculum";

const MdxRenderer = lazy(() =>
  import("./mdx/MdxRenderer").then((mod) => ({ default: mod.MdxRenderer })),
);

interface TheoryReaderProps {
  manifest: CurriculumManifest;
  topic: TopicContentPayload | null;
  loading: boolean;
  error: string | null;
  onSelectTopic: (topicId: string) => void;
  onOpenDag: () => void;
}

const TIER_META: Array<{
  key: "1" | "2" | "3" | "4";
  label: string;
  badgeClass: string;
}> = [
  {
    key: "1",
    label: "T1 Fundament",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  {
    key: "2",
    label: "T2 Standard",
    badgeClass:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
  },
  {
    key: "3",
    label: "T3 Zaawansowany",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  {
    key: "4",
    label: "T4 Wyzwanie",
    badgeClass:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  },
];

export function TheoryReader({
  manifest,
  topic,
  loading,
  error,
  onSelectTopic,
  onOpenDag,
}: TheoryReaderProps) {
  const topicLookup = useMemo(() => {
    const map = new Map<string, ManifestTopic>();
    for (const item of manifest.topics) {
      map.set(item.id, item);
    }
    return map;
  }, [manifest.topics]);

  const sectionTitle = useMemo(() => {
    if (!topic) return "";
    const found = manifest.sections.find(
      (s) => s.domain === topic.meta.domain && s.slug === topic.meta.section,
    );
    return found?.title ?? topic.meta.section;
  }, [manifest.sections, topic]);

  const unlockedDependents = useMemo(() => {
    if (!topic) return [];
    return manifest.topics.filter((t) => t.prerequisites.includes(topic.id));
  }, [manifest.topics, topic]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[72ch] px-6 py-10">
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-4 h-9 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-8 space-y-4">
          <div className="h-28 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
          <div className="h-36 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-[72ch] px-6 py-12">
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          <p className="font-semibold">Nie udało się wczytać lekcji</p>
          <p className="mt-1">{error}</p>
        </div>
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="mx-auto w-full max-w-[72ch] px-6 py-16 text-center">
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Wybierz temat z panelu bocznego
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Możesz też otworzyć interaktywny Graf zależności (DAG), aby przejrzeć ścieżkę nauki.
        </p>
        <button
          type="button"
          onClick={onOpenDag}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          <GitBranch className="h-4 w-4" />
          <span>Otwórz Graf zależności (DAG)</span>
        </button>
      </div>
    );
  }

  const domainLabel = topic.meta.domain === "math" ? "Matematyka" : "Informatyka";

  return (
    <article className="mx-auto w-full max-w-[72ch] px-6 py-10 sm:px-8">
      {/* Breadcrumb */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <span>{domainLabel}</span>
        <span>/</span>
        <span>{sectionTitle}</span>
      </div>

      {/* Title & Summary */}
      <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
        {topic.meta.title}
      </h1>
      <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
        {topic.meta.summary}
      </p>

      {/* Metadata strip */}
      <div className="mt-5 flex flex-wrap items-center gap-3 border-y border-slate-200/80 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-indigo-500" />
          <span>Czas lektury: ~{topic.meta.estimated_minutes} min</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-emerald-500" />
          <span>Zadania w temacie: {topic.exercises_summary.total}</span>
        </span>
        {topic.meta.tags.length > 0 && (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-slate-400" />
            {topic.meta.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800/90 dark:text-slate-300"
              >
                #{tag}
              </span>
            ))}
          </span>
        )}
      </div>

      {/* Prerequisites bar */}
      {topic.meta.prerequisites.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            Wymagania wstępne (Prerequisites):
          </span>
          {topic.meta.prerequisites.map((prereqId) => {
            const prereq = topicLookup.get(prereqId);
            return (
              <button
                key={prereqId}
                type="button"
                onClick={() => onSelectTopic(prereqId)}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 font-medium text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>{prereq?.title ?? prereqId}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main MDX Theory Content */}
      <div className="mt-8">
        <Suspense
          fallback={
            <div className="space-y-4 py-6" aria-busy="true">
              <div className="h-24 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
              <div className="h-32 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
            </div>
          }
        >
          <MdxRenderer source={topic.theory_mdx} />
        </Suspense>
      </div>

      {/* Tier 1-4 Exercises Overview Card (Workbench opens in M2) */}
      <section className="mt-12 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/75">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Bank zadań tego tematu (4 poziomy trudności)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Interaktywny warsztat zadań (Workbench + SymPy + Brudnopis) zostanie podłączony w M2.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Łącznie: {topic.exercises_summary.total}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIER_META.map((tier) => (
            <div
              key={tier.key}
              className={`rounded-lg border px-3 py-2 text-xs ${tier.badgeClass}`}
            >
              <div className="font-semibold">{tier.label}</div>
              <div className="mt-0.5 font-mono text-sm font-bold">
                {topic.exercises_summary.tiers[tier.key]} zad.
              </div>
            </div>
          ))}
        </div>

        {topic.exercises_summary.items.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs dark:divide-slate-800/80 dark:border-slate-800/80">
            {topic.exercises_summary.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {item.title}
                </span>
                <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">
                    T{item.difficulty}
                  </span>
                  <span>{item.estimated_minutes} min</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Downstream Dependent Topics */}
      {unlockedDependents.length > 0 && (
        <footer className="mt-8 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-5 dark:border-emerald-500/25 dark:bg-emerald-950/15">
          <p className="text-xs font-semibold tracking-wider text-emerald-800 uppercase dark:text-emerald-300">
            Kolejny krok w ścieżce nauki (Odblokowane tematy)
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {unlockedDependents.map((dep) => (
              <button
                key={dep.id}
                type="button"
                onClick={() => onSelectTopic(dep.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 shadow-xs transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-emerald-950/50"
              >
                <span>{dep.title}</span>
                <ArrowRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </button>
            ))}
          </div>
        </footer>
      )}
    </article>
  );
}
