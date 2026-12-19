export type DomainKey = "math" | "programming";

export interface TierCounts {
  "1": number;
  "2": number;
  "3": number;
  "4": number;
}

export interface ManifestSection {
  domain: DomainKey;
  slug: string;
  title: string;
  order: number;
  topic_count: number;
  exercise_count: number;
  tiers: TierCounts;
}

export interface ManifestTopic {
  id: string;
  title: string;
  domain: DomainKey;
  section: string;
  order: number;
  summary: string;
  prerequisites: string[];
  estimated_minutes: number;
  tags: string[];
  path: string;
  exercise_count: number;
  tiers: TierCounts;
  has_lean_proofs: boolean;
}

export interface CurriculumManifest {
  schema_version: number;
  sections: ManifestSection[];
  topics: ManifestTopic[];
  stats: {
    total_topics: number;
    total_exercises: number;
    tier_totals: TierCounts;
  };
}

export interface ExerciseSummaryItem {
  id: string;
  title: string;
  difficulty: 1 | 2 | 3 | 4;
  mode: string;
  estimated_minutes: number;
  concepts: string[];
}

export interface ExercisesSummary {
  total: number;
  tiers: TierCounts;
  modes: string[];
  items: ExerciseSummaryItem[];
}

export interface TopicMeta {
  id: string;
  title: string;
  domain: DomainKey;
  section: string;
  order: number;
  summary: string;
  prerequisites: string[];
  estimated_minutes: number;
  tags: string[];
}

export interface TopicContentPayload {
  id: string;
  meta: TopicMeta;
  theory_mdx: string;
  exercises_summary: ExercisesSummary;
}

export interface WorkbenchExercise {
  id: string;
  topic_id: string;
  topic_title: string;
  domain: DomainKey;
  section: string;
  title: string;
  difficulty: 1 | 2 | 3 | 4;
  mode: string;
  estimated_minutes: number;
  concepts: string[];
  prompt_mdx: string;
  hints: string[];
  solution_mdx: string;
  workspace?: Record<string, unknown> | null;
}

export interface GeometrySnapshot {
  points?: Record<string, number[]>;
  vectors?: Record<string, number[] | { from: string; to: string }>;
  lines?: Record<string, { points?: [string, string]; p1?: number[]; p2?: number[] }>;
  segments?: Record<string, { points?: [string, string]; p1?: number[]; p2?: number[] }>;
  polygons?: Record<string, string[] | number[][]>;
}

export interface DiagnosticItem {
  severity: "info" | "warning" | "error";
  message: string;
  line?: number | null;
  column?: number | null;
}

export interface VerificationResult {
  engine: "sympy" | "lean" | "geometry" | "code";
  mode: string;
  status: "ok" | "failed" | "error" | "timeout" | "unavailable";
  passed: boolean;
  feedback: string;
  diagnostics: DiagnosticItem[];
  details: Record<string, unknown>;
}

export type RuntimeKey = "python" | "cpp" | "sql";

export interface RuntimeInfo {
  id: RuntimeKey;
  label: string;
  monaco_language: "python" | "cpp" | "sql";
  available: boolean;
  binary: string | null;
  version: string | null;
  capabilities: string[];
  install_hint: string | null;
}

export interface ExecutionArtifact {
  kind: "image/png" | "image/svg+xml" | "application/json" | "text/plain";
  title?: string | null;
  data: string;
}

export interface ExecutionResult {
  runtime: string;
  status: "ok" | "failed" | "error" | "timeout" | "unavailable";
  exit_code: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  duration_ms: number;
  diagnostics: DiagnosticItem[];
  artifacts: ExecutionArtifact[];
}

export interface CodeScratchpadContent {
  runtime?: RuntimeKey;
  code?: string;
  stdin?: string;
  dataScience?: boolean;
  plotFormat?: "svg" | "png";
}

export interface LeanStatusPayload {
  available: boolean;
  binary: string | null;
  command: string | null;
  toolchain: string;
  workspace: string;
  install_command: string;
  install_url: string;
}

export interface LeanGoalEntry {
  case: string | null;
  hypotheses: string[];
  goal: string;
}

export interface LeanTacticState {
  line: number | null;
  column: number | null;
  goals: LeanGoalEntry[];
  raw: string;
}

export type MathActionType = "simplify" | "diff" | "integrate" | "solve" | "approx";

export interface MathActionResponse {
  status: "ok" | "error";
  action: MathActionType;
  result_latex: string;
  result_text: string;
  feedback: string;
}

export interface TierMastery {
  solved: number;
  total: number;
}

export type TopicStatus = "not_started" | "in_progress" | "completed";

export interface TopicMastery {
  topic_id: string;
  status: TopicStatus;
  solved: number;
  total: number;
  solved_exercise_ids: string[];
  tiers: Record<"1" | "2" | "3" | "4", TierMastery>;
}

export interface AggregateMastery {
  solved: number;
  total: number;
  tiers: Record<"1" | "2" | "3" | "4", TierMastery>;
}

export interface ProgressOverview {
  topics: Record<string, TopicMastery>;
  sections: Record<string, AggregateMastery>;
  overall: AggregateMastery;
}

export type ScratchpadScopeType = "exercise" | "topic" | "global";

export interface ScratchpadCell {
  id: string;
  latex: string;
  note?: string;
  actionOutputLatex?: string;
  actionFeedback?: string;
  stepStatus?: "idle" | "passed" | "failed";
  stepFeedback?: string;
}

export type SketchTool = "pen" | "line" | "arrow" | "eraser";

export interface SketchStroke {
  id: string;
  tool: SketchTool;
  color: string;
  width: number;
  points: Array<[number, number]>;
}

export interface MathScratchpadContent {
  cells?: ScratchpadCell[];
  plotExpr?: string;
  params?: { a: number; b: number; c: number };
  sketch?: SketchStroke[];
  leanCode?: string;
}

export interface ScratchpadPayload {
  scope_type: ScratchpadScopeType;
  scope_id: string;
  domain: "math" | "code" | "lean";
  language: string;
  content: MathScratchpadContent;
  updated_at: string | null;
}
