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
