import type {
  CodeScratchpadContent,
  CurriculumManifest,
  ExecutionResult,
  GeometrySnapshot,
  LeanStatusPayload,
  MathActionResponse,
  MathActionType,
  MathScratchpadContent,
  ProgressOverview,
  RuntimeInfo,
  RuntimeKey,
  ScratchpadPayload,
  ScratchpadScopeType,
  TopicContentPayload,
  VerificationResult,
  WorkbenchExercise,
} from "../types/curriculum";

function encodePathSegments(pathId: string): string {
  return pathId
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function fetchManifest(): Promise<CurriculumManifest> {
  const response = await fetch("/api/manifest");
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać spisu treści (HTTP ${response.status}).`);
  }
  return (await response.json()) as CurriculumManifest;
}

export async function fetchTopic(topicId: string): Promise<TopicContentPayload> {
  const response = await fetch(`/api/topics/${encodePathSegments(topicId)}`);
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać tematu „${topicId}” (HTTP ${response.status}).`);
  }
  return (await response.json()) as TopicContentPayload;
}

export async function fetchTopicExercises(topicId: string): Promise<WorkbenchExercise[]> {
  const response = await fetch(`/api/exercises/${encodePathSegments(topicId)}`);
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać zadań tematu (HTTP ${response.status}).`);
  }
  return (await response.json()) as WorkbenchExercise[];
}

export async function fetchSectionExercises(
  domain?: string,
  section?: string,
): Promise<WorkbenchExercise[]> {
  const params = new URLSearchParams();
  if (domain) params.set("domain", domain);
  if (section) params.set("section", section);
  const query = params.toString();
  const response = await fetch(`/api/exercises${query ? `?${query}` : ""}`);
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać zbioru zadań (HTTP ${response.status}).`);
  }
  return (await response.json()) as WorkbenchExercise[];
}

export async function verifyMathExercise(
  topicId: string,
  exerciseId: string,
  submission: string,
): Promise<VerificationResult> {
  const response = await fetch("/api/verify/math", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic_id: topicId,
      exercise_id: exerciseId,
      submission,
      record_attempt: true,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd weryfikacji SymPy (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function verifyGeometryExercise(
  topicId: string,
  exerciseId: string,
  snapshot: GeometrySnapshot,
): Promise<VerificationResult> {
  const response = await fetch("/api/verify/geometry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic_id: topicId,
      exercise_id: exerciseId,
      snapshot,
      record_attempt: true,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd weryfikacji geometrii (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function fetchLeanStatus(): Promise<LeanStatusPayload> {
  const response = await fetch("/api/verify/lean/status");
  if (!response.ok) {
    throw new Error(`Nie udało się sprawdzić statusu Lean 4 (HTTP ${response.status}).`);
  }
  return (await response.json()) as LeanStatusPayload;
}

export async function verifyLeanExercise(
  topicId: string,
  exerciseId: string,
  code: string,
  inspectOnly = false,
): Promise<VerificationResult> {
  const response = await fetch("/api/verify/lean", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic_id: topicId,
      exercise_id: exerciseId,
      code,
      inspect_only: inspectOnly,
      record_attempt: !inspectOnly,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd weryfikacji Lean 4 (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function verifyLeanSandbox(
  code: string,
  inspectOnly = false,
): Promise<VerificationResult> {
  const response = await fetch("/api/verify/lean", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "lean_sandbox",
      code,
      inspect_only: inspectOnly,
      record_attempt: false,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd piaskownicy Lean 4 (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function verifyMathStep(
  previousStep: string,
  submission: string,
): Promise<VerificationResult> {
  const response = await fetch("/api/verify/math", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "step_equiv",
      previous_step: previousStep,
      submission,
      record_attempt: false,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd weryfikacji kroku (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function runSympyAction(
  action: MathActionType,
  expression: string,
  variable = "x",
): Promise<MathActionResponse> {
  const response = await fetch("/api/verify/math/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, expression, variable }),
  });
  if (!response.ok) {
    throw new Error(`Błąd akcji SymPy (HTTP ${response.status}).`);
  }
  return (await response.json()) as MathActionResponse;
}

export async function fetchRuntimes(): Promise<RuntimeInfo[]> {
  const response = await fetch("/api/runtimes");
  if (!response.ok) {
    throw new Error(`Nie udało się wykryć środowisk uruchomieniowych (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as { runtimes: RuntimeInfo[] };
  return data.runtimes;
}

export async function runSandboxCode(params: {
  runtime: RuntimeKey;
  code: string;
  stdin?: string;
  timeout_seconds?: number;
  memory_mb?: number;
  data_science?: boolean;
  plot_format?: "svg" | "png";
  setup_sql?: string;
}): Promise<ExecutionResult> {
  const response = await fetch("/api/code/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    throw new Error(`Błąd uruchomienia kodu w piaskownicy (HTTP ${response.status}).`);
  }
  return (await response.json()) as ExecutionResult;
}

export async function verifyCodeExercise(
  topicId: string,
  exerciseId: string,
  code: string,
  stdin = "",
  plotFormat: "svg" | "png" = "svg",
): Promise<VerificationResult> {
  const response = await fetch("/api/code/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic_id: topicId,
      exercise_id: exerciseId,
      code,
      stdin,
      plot_format: plotFormat,
      record_attempt: true,
    }),
  });
  if (!response.ok) {
    throw new Error(`Błąd weryfikacji zadania programistycznego (HTTP ${response.status}).`);
  }
  return (await response.json()) as VerificationResult;
}

export async function fetchCodeScratchpad(
  scopeType: ScratchpadScopeType,
  scopeId: string,
): Promise<{ content: CodeScratchpadContent; updated_at: string | null }> {
  const response = await fetch(
    `/api/scratchpads/${scopeType}/${encodePathSegments(scopeId)}?domain=code`,
  );
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać brudnopisu kodu (HTTP ${response.status}).`);
  }
  return (await response.json()) as {
    content: CodeScratchpadContent;
    updated_at: string | null;
  };
}

export async function saveCodeScratchpad(
  scopeType: ScratchpadScopeType,
  scopeId: string,
  language: RuntimeKey,
  content: CodeScratchpadContent,
): Promise<void> {
  const response = await fetch(
    `/api/scratchpads/${scopeType}/${encodePathSegments(scopeId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domain: "code",
        language,
        content,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Nie udało się zapisać brudnopisu kodu (HTTP ${response.status}).`);
  }
}

export async function fetchProgress(): Promise<ProgressOverview> {
  const response = await fetch("/api/progress");
  if (!response.ok) {
    throw new Error(`Nie udało się pobrać postępów (HTTP ${response.status}).`);
  }
  return (await response.json()) as ProgressOverview;
}

export async function fetchScratchpad(
  scopeType: ScratchpadScopeType,
  scopeId: string,
): Promise<ScratchpadPayload> {
  const response = await fetch(
    `/api/scratchpads/${scopeType}/${encodePathSegments(scopeId)}?domain=math`,
  );
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać brudnopisu (HTTP ${response.status}).`);
  }
  return (await response.json()) as ScratchpadPayload;
}

export async function saveScratchpad(
  scopeType: ScratchpadScopeType,
  scopeId: string,
  content: MathScratchpadContent,
): Promise<ScratchpadPayload> {
  const response = await fetch(
    `/api/scratchpads/${scopeType}/${encodePathSegments(scopeId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domain: "math",
        language: "latex",
        content,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Nie udało się zapisać brudnopisu (HTTP ${response.status}).`);
  }
  return (await response.json()) as ScratchpadPayload;
}
