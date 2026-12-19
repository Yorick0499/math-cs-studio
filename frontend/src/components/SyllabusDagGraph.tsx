import { useMemo, useState } from "react";
import { ArrowRight, BookOpen, GitBranch, ZoomIn, ZoomOut } from "lucide-react";
import type { CurriculumManifest, DomainKey, ManifestTopic } from "../types/curriculum";

interface SyllabusDagGraphProps {
  manifest: CurriculumManifest;
  selectedTopicId: string | null;
  onSelectTopic: (topicId: string) => void;
}

interface PositionedNode {
  topic: ManifestTopic;
  x: number;
  y: number;
  depth: number;
}

interface DagEdge {
  from: PositionedNode;
  to: PositionedNode;
}

const NODE_WIDTH = 248;
const NODE_HEIGHT = 84;
const COL_GAP = 108;
const ROW_GAP = 36;
const PAD_X = 48;
const PAD_Y = 48;

function computeTopologicalLayout(topics: ManifestTopic[]): {
  nodes: PositionedNode[];
  edges: DagEdge[];
  width: number;
  height: number;
} {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const depthMemo = new Map<string, number>();

  const getDepth = (id: string, stack = new Set<string>()): number => {
    const cached = depthMemo.get(id);
    if (cached !== undefined) return cached;
    if (stack.has(id)) return 0;
    stack.add(id);
    const topic = byId.get(id);
    if (!topic || topic.prerequisites.length === 0) {
      depthMemo.set(id, 0);
      return 0;
    }
    const maxParent = topic.prerequisites.reduce((acc, prereqId) => {
      if (!byId.has(prereqId)) return acc;
      return Math.max(acc, getDepth(prereqId, stack) + 1);
    }, 0);
    depthMemo.set(id, maxParent);
    return maxParent;
  };

  const columns = new Map<number, ManifestTopic[]>();
  for (const topic of topics) {
    const d = getDepth(topic.id);
    const list = columns.get(d) ?? [];
    list.push(topic);
    columns.set(d, list);
  }

  const maxDepth = Math.max(0, ...columns.keys());
  const maxRows = Math.max(1, ...Array.from(columns.values(), (col) => col.length));
  const totalHeight = PAD_Y * 2 + maxRows * NODE_HEIGHT + Math.max(0, maxRows - 1) * ROW_GAP;
  const totalWidth =
    PAD_X * 2 + (maxDepth + 1) * NODE_WIDTH + Math.max(0, maxDepth) * COL_GAP;

  const nodeMap = new Map<string, PositionedNode>();
  const nodes: PositionedNode[] = [];

  for (let colIdx = 0; colIdx <= maxDepth; colIdx += 1) {
    const colTopics = columns.get(colIdx) ?? [];
    const colHeight =
      colTopics.length * NODE_HEIGHT + Math.max(0, colTopics.length - 1) * ROW_GAP;
    const offsetY = (totalHeight - colHeight) / 2;

    colTopics.forEach((topic, rowIdx) => {
      const node: PositionedNode = {
        topic,
        depth: colIdx,
        x: PAD_X + colIdx * (NODE_WIDTH + COL_GAP),
        y: offsetY + rowIdx * (NODE_HEIGHT + ROW_GAP),
      };
      nodeMap.set(topic.id, node);
      nodes.push(node);
    });
  }

  const edges: DagEdge[] = [];
  for (const node of nodes) {
    for (const prereqId of node.topic.prerequisites) {
      const parent = nodeMap.get(prereqId);
      if (parent) {
        edges.push({ from: parent, to: node });
      }
    }
  }

  return {
    nodes,
    edges,
    width: Math.max(680, totalWidth),
    height: Math.max(320, totalHeight),
  };
}

function collectLineage(
  focusId: string | null,
  topics: ManifestTopic[],
): { ancestors: Set<string>; descendants: Set<string> } {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  if (!focusId) return { ancestors, descendants };

  const byId = new Map(topics.map((t) => [t.id, t]));
  const walkUp = (id: string) => {
    const item = byId.get(id);
    if (!item) return;
    for (const prereq of item.prerequisites) {
      if (!ancestors.has(prereq)) {
        ancestors.add(prereq);
        walkUp(prereq);
      }
    }
  };

  const walkDown = (id: string) => {
    for (const candidate of topics) {
      if (candidate.prerequisites.includes(id) && !descendants.has(candidate.id)) {
        descendants.add(candidate.id);
        walkDown(candidate.id);
      }
    }
  };

  walkUp(focusId);
  walkDown(focusId);
  return { ancestors, descendants };
}

export function SyllabusDagGraph({
  manifest,
  selectedTopicId,
  onSelectTopic,
}: SyllabusDagGraphProps) {
  const [domainFilter, setDomainFilter] = useState<"all" | DomainKey>("all");
  const [zoom, setZoom] = useState(1);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(
    selectedTopicId ?? manifest.topics[0]?.id ?? null,
  );

  const visibleTopics = useMemo(() => {
    if (domainFilter === "all") return manifest.topics;
    return manifest.topics.filter((t) => t.domain === domainFilter);
  }, [manifest.topics, domainFilter]);

  const layout = useMemo(() => computeTopologicalLayout(visibleTopics), [visibleTopics]);

  const activeFocusId = hoveredId ?? inspectedId;
  const lineage = useMemo(
    () => collectLineage(activeFocusId, visibleTopics),
    [activeFocusId, visibleTopics],
  );

  const inspectedTopic = useMemo(
    () => visibleTopics.find((t) => t.id === inspectedId) ?? visibleTopics[0] ?? null,
    [visibleTopics, inspectedId],
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-5 px-6 py-8">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-600 uppercase dark:text-indigo-400">
            <GitBranch className="h-4 w-4" />
            <span>Acykliczny Graf Zależności (Prerequisite DAG)</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Mapa programu nauczania
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Najedź na węzeł, aby podświetlić wymagania wstępne i odblokowane tematy. Kliknij
            dwukrotnie, aby otworzyć lekcję.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "Wszystkie"],
              ["math", "Matematyka"],
              ["programming", "Informatyka"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDomainFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                domainFilter === key
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}

          <div className="ml-2 flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              aria-label="Pomniejsz graf"
              className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
              aria-label="Powiększ graf"
              className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Vector DAG Canvas */}
      <div className="relative overflow-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D1424]">
        {visibleTopics.length === 0 ? (
          <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
            Brak tematów dla wybranego filtra domeny.
          </div>
        ) : (
          <svg
            width={Math.round(layout.width * zoom)}
            height={Math.round(layout.height * zoom)}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label="Interaktywny graf zależności tematów"
            className="block"
          >
            <defs>
              <pattern
                id="dag-dots"
                width="24"
                height="24"
                patternUnits="userSpaceOnUse"
              >
                <circle
                  cx="2"
                  cy="2"
                  r="1"
                  className="fill-slate-300/70 dark:fill-slate-700/60"
                />
              </pattern>
              <marker
                id="dag-arrow-default"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className="fill-slate-400 dark:fill-slate-500" />
              </marker>
              <marker
                id="dag-arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className="fill-indigo-500 dark:fill-sky-400" />
              </marker>
            </defs>

            <rect width={layout.width} height={layout.height} fill="url(#dag-dots)" />

            {/* Directed Bezier edges */}
            {layout.edges.map((edge) => {
              const x1 = edge.from.x + NODE_WIDTH;
              const y1 = edge.from.y + NODE_HEIGHT / 2;
              const x2 = edge.to.x;
              const y2 = edge.to.y + NODE_HEIGHT / 2;
              const dx = Math.max(40, (x2 - x1) * 0.5);
              const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 4} ${y2}`;

              const isHighlighted =
                activeFocusId !== null &&
                (edge.from.topic.id === activeFocusId ||
                  edge.to.topic.id === activeFocusId ||
                  (lineage.ancestors.has(edge.from.topic.id) &&
                    (lineage.ancestors.has(edge.to.topic.id) ||
                      edge.to.topic.id === activeFocusId)) ||
                  (lineage.descendants.has(edge.to.topic.id) &&
                    (lineage.descendants.has(edge.from.topic.id) ||
                      edge.from.topic.id === activeFocusId)));

              return (
                <path
                  key={`${edge.from.topic.id}->${edge.to.topic.id}`}
                  d={d}
                  fill="none"
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                  markerEnd={
                    isHighlighted ? "url(#dag-arrow-active)" : "url(#dag-arrow-default)"
                  }
                  className={
                    isHighlighted
                      ? "stroke-indigo-500 transition-colors dark:stroke-sky-400"
                      : "stroke-slate-300 transition-colors dark:stroke-slate-700"
                  }
                />
              );
            })}

            {/* Topic nodes */}
            {layout.nodes.map((node) => {
              const id = node.topic.id;
              const isSelected = id === inspectedTopic?.id;
              const isAncestor = lineage.ancestors.has(id);
              const isDescendant = lineage.descendants.has(id);
              const isDimmed =
                hoveredId !== null &&
                id !== hoveredId &&
                !isAncestor &&
                !isDescendant;

              const strokeClass = isSelected
                ? "stroke-indigo-500 dark:stroke-indigo-400"
                : isAncestor
                  ? "stroke-sky-500 dark:stroke-sky-400"
                  : isDescendant
                    ? "stroke-emerald-500 dark:stroke-emerald-400"
                    : "stroke-slate-300 dark:stroke-slate-700";

              return (
                <g
                  key={id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onMouseEnter={() => setHoveredId(id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => setInspectedId(id)}
                  onDoubleClick={() => onSelectTopic(id)}
                  style={{ cursor: "pointer", opacity: isDimmed ? 0.38 : 1 }}
                >
                  <rect
                    width={NODE_WIDTH}
                    height={NODE_HEIGHT}
                    rx={12}
                    strokeWidth={isSelected || isAncestor || isDescendant ? 2 : 1.25}
                    className={`fill-white transition-all dark:fill-slate-900 ${strokeClass}`}
                  />
                  <text
                    x={14}
                    y={24}
                    className="fill-slate-400 font-mono text-[10px] uppercase dark:fill-slate-500"
                  >
                    {node.topic.domain === "math" ? "Matematyka" : "Informatyka"} ·{" "}
                    {node.topic.section}
                  </text>
                  <foreignObject x={14} y={29} width={NODE_WIDTH - 28} height={34}>
                    <div className="line-clamp-2 text-xs leading-snug font-semibold text-slate-900 dark:text-slate-100">
                      {node.topic.title}
                    </div>
                  </foreignObject>
                  <text
                    x={14}
                    y={74}
                    className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
                  >
                    {node.topic.estimated_minutes} min · {node.topic.exercise_count} zad.
                  </text>
                  {node.topic.id === selectedTopicId && (
                    <circle
                      cx={NODE_WIDTH - 14}
                      cy={16}
                      r={4}
                      className="fill-indigo-500 dark:fill-sky-400"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-200/80 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
            Wybrany temat
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            Wymagania wstępne (upstream)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Odblokowane tematy (downstream)
          </span>
        </div>
      </div>

      {/* Node Inspector Card */}
      {inspectedTopic && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
              <span>{inspectedTopic.id}</span>
              <span>·</span>
              <span>{inspectedTopic.estimated_minutes} min</span>
              <span>·</span>
              <span>{inspectedTopic.exercise_count} zadań</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">
              {inspectedTopic.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {inspectedTopic.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTopic(inspectedTopic.id)}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500"
          >
            <BookOpen className="h-4 w-4" />
            <span>Otwórz temat</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      )}
    </div>
  );
}
