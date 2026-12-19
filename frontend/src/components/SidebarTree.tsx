import { useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  GitBranch,
  Search,
  Sigma,
} from "lucide-react";
import type {
  CurriculumManifest,
  DomainKey,
  ManifestTopic,
  ProgressOverview,
} from "../types/curriculum";

interface SidebarTreeProps {
  manifest: CurriculumManifest;
  progress: ProgressOverview | null;
  selectedTopicId: string | null;
  onSelectTopic: (topicId: string) => void;
  onOpenDag: () => void;
}

const DOMAIN_LABELS: Record<DomainKey, { label: string; icon: typeof Sigma }> = {
  math: { label: "Matematyka", icon: Sigma },
  programming: { label: "Informatyka", icon: Code2 },
};

export function SidebarTree({
  manifest,
  progress,
  selectedTopicId,
  onSelectTopic,
  onOpenDag,
}: SidebarTreeProps) {
  const [query, setQuery] = useState("");
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const normalizedQuery = query.trim().toLowerCase();

  const topicsBySection = useMemo(() => {
    const map = new Map<string, ManifestTopic[]>();
    for (const topic of manifest.topics) {
      if (normalizedQuery) {
        const hay = `${topic.title} ${topic.summary} ${topic.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) {
          continue;
        }
      }
      const key = `${topic.domain}/${topic.section}`;
      const existing = map.get(key) ?? [];
      existing.push(topic);
      map.set(key, existing);
    }
    return map;
  }, [manifest.topics, normalizedQuery]);

  const toggleSection = (key: string, defaultCollapsed: boolean) => {
    setCollapsedSections((prev) => {
      const current = prev[key] ?? defaultCollapsed;
      return { ...prev, [key]: !current };
    });
  };

  return (
    <aside className="flex h-full flex-col border-r border-slate-200/90 bg-white/80 dark:border-slate-800/90 dark:bg-[#0D1424]">
      {/* Search box */}
      <div className="border-b border-slate-200/80 p-3 dark:border-slate-800/80">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj tematu lub pojęcia..."
            aria-label="Szukaj tematu lub pojęcia"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Curriculum tree */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="Drzewo programu nauczania">
        {(["math", "programming"] as DomainKey[]).map((domain) => {
          const domainMeta = DOMAIN_LABELS[domain];
          const DomainIcon = domainMeta.icon;
          const domainSections = manifest.sections.filter((s) => s.domain === domain);

          return (
            <div key={domain} className="mb-5">
              <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                <DomainIcon className="h-3.5 w-3.5" />
                <span>{domainMeta.label}</span>
              </div>

              <div className="space-y-0.5">
                {domainSections.map((section) => {
                  const key = `${section.domain}/${section.slug}`;
                  const topics = topicsBySection.get(key) ?? [];
                  const hasTopics = topics.length > 0;
                  const defaultCollapsed = !hasTopics;
                  const isCollapsed = normalizedQuery
                    ? !hasTopics
                    : (collapsedSections[key] ?? defaultCollapsed);

                  if (normalizedQuery && !hasTopics) {
                    return null;
                  }

                  return (
                    <div key={key}>
                      <button
                        type="button"
                        onClick={() => toggleSection(key, defaultCollapsed)}
                        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className="truncate">{section.title}</span>
                        </span>
                        <span
                          className={`ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            section.topic_count > 0
                              ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                              : "text-slate-400 dark:text-slate-600"
                          }`}
                        >
                          {section.topic_count}
                        </span>
                      </button>

                      {!isCollapsed && (
                        <ul className="mt-0.5 ml-3 border-l border-slate-200/80 pl-2 dark:border-slate-800">
                          {hasTopics ? (
                            topics.map((topic) => {
                              const active = topic.id === selectedTopicId;
                              const mastery = progress?.topics[topic.id];
                              const solved = mastery?.solved ?? 0;
                              const completed = mastery?.status === "completed";
                              return (
                                <li key={topic.id} className="my-0.5">
                                  <button
                                    type="button"
                                    onClick={() => onSelectTopic(topic.id)}
                                    className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
                                      active
                                        ? "bg-indigo-50 font-semibold text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-500/40"
                                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                                    }`}
                                  >
                                    {completed ? (
                                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                    ) : (
                                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-75" />
                                    )}
                                    <span className="min-w-0 flex-1">
                                      <span className="block leading-snug">{topic.title}</span>
                                      <span className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                                        <span>{topic.estimated_minutes} min</span>
                                        <span>
                                          · {solved}/{topic.exercise_count} zad.
                                        </span>
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              );
                            })
                          ) : (
                            <li className="px-2 py-1 text-[11px] italic text-slate-400 dark:text-slate-600">
                              Brak tematów w tym dziale
                            </li>
                          )}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer summary + DAG shortcut */}
      <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/80">
        <button
          type="button"
          onClick={onOpenDag}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-800 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-200"
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>Mapa zależności (Graf DAG)</span>
        </button>
        <p className="mt-2 text-center font-mono text-[10px] text-slate-400 dark:text-slate-500">
          {progress
            ? `Ukończono: ${progress.overall.solved}/${progress.overall.total} zad.`
            : `${manifest.stats.total_topics} tematów · ${manifest.stats.total_exercises} zadań`}
        </p>
      </div>
    </aside>
  );
}
