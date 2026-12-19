import type { CurriculumManifest, TopicContentPayload } from "../types/curriculum";

export async function fetchManifest(): Promise<CurriculumManifest> {
  const response = await fetch("/api/manifest");
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać spisu treści (HTTP ${response.status}).`);
  }
  return (await response.json()) as CurriculumManifest;
}

export async function fetchTopic(topicId: string): Promise<TopicContentPayload> {
  const encodedPath = topicId
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const response = await fetch(`/api/topics/${encodedPath}`);
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać tematu „${topicId}” (HTTP ${response.status}).`);
  }
  return (await response.json()) as TopicContentPayload;
}
