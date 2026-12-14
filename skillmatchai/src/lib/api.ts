import {
  TaskPayload,
  VolunteerPayload,
  buildAllocationCsv,
  parseTasks,
  parseVolunteers,
} from './csv';

export type {
  ExperienceLevel,
  MatchResult,
  TaskPayload,
  TaskStatus,
  UrgencyLevel,
  VolunteerPayload,
} from './csv';
export { buildAllocationCsv, parseTasks, parseVolunteers };

export interface LockedAssignment {
  task_id: string;
  volunteer_id: string;
}

export type DisasterSeverity = 'Catastrophic' | 'Severe' | 'Moderate' | 'Minor';

export type CallStatus =
  | 'queued'
  | 'dialing'
  | 'ringing'
  | 'answered'
  | 'confirmed'
  | 'declined'
  | 'failed'
  | 'skipped_no_phone'
  | 'skipped_threshold';

export interface ScoringSettings {
  campaign_name: string;
  skill_weight: number;
  urgency_weight: number;
  operational_weight: number;
  matched_threshold: number;
  min_feasible_score: number;
  strict_availability: boolean;
  strict_location: boolean;
  use_llm_reasoning: boolean;
  auto_call_on_match: boolean;
  disaster_severity: DisasterSeverity;
  disaster_name: string;
}

export const DEFAULT_SCORING_SETTINGS: ScoringSettings = {
  campaign_name: 'Spring Campaign 2026',
  skill_weight: 0.65,
  urgency_weight: 0.2,
  operational_weight: 0.15,
  matched_threshold: 75,
  min_feasible_score: 35,
  strict_availability: true,
  strict_location: false,
  use_llm_reasoning: true,
  auto_call_on_match: false,
  disaster_severity: 'Severe',
  disaster_name: 'Regional Emergency Response',
};

export interface AllocationResult {
  task_id: string;
  volunteer_id: string;
  confidence_score: number;
  allocation_reasoning: string;
  skill_match_score?: number;
  matched_skills?: string[];
  missing_skills?: string[];
  is_locked?: boolean;
  status?: 'matched' | 'partial' | 'unmatched' | 'confirmed';
}

export interface SolverDiagnostics {
  embedding_provider: string;
  embedding_dim: number;
  solver: string;
  reasoning_provider: string;
  matrix_shape: number[];
  matched_count: number;
  unmatched_count: number;
  avg_confidence: number;
  elapsed_ms: number;
}

export interface AllocationResponse {
  run_id: string;
  timestamp: string;
  campaign_name: string;
  allocations: AllocationResult[];
  diagnostics: SolverDiagnostics;
}

export interface RunSummary {
  run_id: string;
  timestamp: string;
  campaign_name: string;
  volunteer_count: number;
  task_count: number;
  matched_count: number;
  unmatched_count: number;
  avg_confidence: number;
  embedding_provider: string;
  reasoning_provider: string;
  elapsed_ms: number;
}

export interface RunDetail {
  response: AllocationResponse;
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
}

export interface ProviderStatus {
  embedding_provider: string;
  embedding_dim: number;
  primary_llm: string;
  gemini_configured: boolean;
  fallback_llm: string;
  groq_configured: boolean;
  twilio_configured?: boolean;
  bland_configured?: boolean;
  auth_enabled: boolean;
}

export interface CallLogItem {
  call_id: string;
  run_id: string;
  task_id: string;
  task_title: string;
  volunteer_id: string;
  volunteer_name: string;
  phone_number?: string | null;
  disaster_severity: DisasterSeverity;
  urgency_level: 'Critical' | 'High' | 'Medium' | 'Low';
  priority_rank: number;
  priority_score: number;
  confidence_score: number;
  status: CallStatus;
  provider: string;
  script: string;
  dtmf_response?: string | null;
  external_call_sid?: string | null;
  error_detail?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CallDispatchRequest {
  run_id?: string | null;
  disaster_severity: DisasterSeverity;
  disaster_name: string;
  include_partial?: boolean;
  task_ids?: string[] | null;
  use_ai_script?: boolean;
}

export interface CallDispatchResponse {
  dispatch_id: string;
  disaster_severity: DisasterSeverity;
  disaster_name: string;
  provider: string;
  total_queued: number;
  dispatched_count: number;
  skipped_count: number;
  calls: CallLogItem[];
}

export type CallingStreamEvent =
  | { type: 'stage'; message: string; progress: number }
  | { type: 'call'; message: string; progress: number; call: CallLogItem }
  | { type: 'complete'; progress: number; result: CallDispatchResponse }
  | { type: 'error'; message: string };

export interface ApiError {
  error: true;
  message: string;
}

export interface StreamStageEvent {
  type: 'stage';
  stage: string;
  message: string;
  progress: number;
}

export interface StreamCompleteEvent {
  type: 'complete';
  progress: number;
  result: AllocationResponse;
}

export interface StreamErrorEvent {
  type: 'error';
  message: string;
}

export type StreamEvent = StreamStageEvent | StreamCompleteEvent | StreamErrorEvent;

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (API_KEY) {
    headers['X-API-Key'] = API_KEY;
  }
  return headers;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string; message?: string };
    return body.detail || body.message || `Server error (${res.status})`;
  } catch {
    return `Server error (${res.status})`;
  }
}

export async function optimizeAllocation(
  volunteers: VolunteerPayload[],
  tasks: TaskPayload[],
  lockedAssignments: LockedAssignment[] = [],
  settings?: ScoringSettings
): Promise<AllocationResponse | ApiError> {
  const res = await fetch(`${API_BASE}/api/v1/optimize-allocation`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({
      volunteers,
      tasks,
      locked_assignments: lockedAssignments,
      settings,
    }),
  });

  if (!res.ok) {
    return { error: true, message: await parseErrorMessage(res) };
  }

  return (await res.json()) as AllocationResponse;
}

export async function optimizeAllocationStream(
  volunteers: VolunteerPayload[],
  tasks: TaskPayload[],
  onEvent: (event: StreamEvent) => void,
  lockedAssignments: LockedAssignment[] = [],
  settings?: ScoringSettings
): Promise<AllocationResponse | ApiError> {
  const res = await fetch(`${API_BASE}/api/v1/optimize-allocation/stream`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({
      volunteers,
      tasks,
      locked_assignments: lockedAssignments,
      settings,
    }),
  });

  if (!res.ok) {
    return { error: true, message: await parseErrorMessage(res) };
  }

  if (!res.body) {
    return optimizeAllocation(volunteers, tasks, lockedAssignments, settings);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse: AllocationResponse | null = null;
  let streamError: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      for (const line of part.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          const evt = JSON.parse(line.slice(6).trim()) as StreamEvent;
          onEvent(evt);
          if (evt.type === 'complete') {
            finalResponse = evt.result;
          } else if (evt.type === 'error') {
            streamError = evt.message;
          }
        } catch {
          // Ignore malformed SSE chunk
        }
      }
    }
  }

  if (streamError) {
    return { error: true, message: streamError };
  }
  if (!finalResponse) {
    return { error: true, message: 'Stream ended without an allocation result.' };
  }
  return finalResponse;
}

export async function fetchBackendHydration(): Promise<{
  connected: boolean;
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  latestRun: AllocationResponse | null;
  runs: RunSummary[];
  settings: ScoringSettings;
  providerStatus: ProviderStatus | null;
}> {
  try {
    const healthRes = await fetch(`${API_BASE}/api/v1/health`, {
      headers: buildHeaders(),
    });
    if (!healthRes.ok) {
      throw new Error('Health check failed');
    }

    const [volRes, taskRes, latestRes, runsRes, setRes, provRes] = await Promise.all([
      fetch(`${API_BASE}/api/v1/volunteers`, { headers: buildHeaders() }),
      fetch(`${API_BASE}/api/v1/tasks`, { headers: buildHeaders() }),
      fetch(`${API_BASE}/api/v1/runs/latest`, { headers: buildHeaders() }),
      fetch(`${API_BASE}/api/v1/runs`, { headers: buildHeaders() }),
      fetch(`${API_BASE}/api/v1/settings`, { headers: buildHeaders() }),
      fetch(`${API_BASE}/api/v1/providers/status`, { headers: buildHeaders() }),
    ]);

    return {
      connected: true,
      volunteers: volRes.ok ? ((await volRes.json()) as VolunteerPayload[]) : [],
      tasks: taskRes.ok ? ((await taskRes.json()) as TaskPayload[]) : [],
      latestRun: latestRes.ok ? ((await latestRes.json()) as AllocationResponse | null) : null,
      runs: runsRes.ok ? ((await runsRes.json()) as RunSummary[]) : [],
      settings: setRes.ok ? ((await setRes.json()) as ScoringSettings) : DEFAULT_SCORING_SETTINGS,
      providerStatus: provRes.ok ? ((await provRes.json()) as ProviderStatus) : null,
    };
  } catch {
    return {
      connected: false,
      volunteers: [],
      tasks: [],
      latestRun: null,
      runs: [],
      settings: DEFAULT_SCORING_SETTINGS,
      providerStatus: null,
    };
  }
}

export async function syncVolunteersApi(volunteers: VolunteerPayload[]): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/volunteers`, {
      method: 'PUT',
      headers: buildHeaders(),
      body: JSON.stringify(volunteers),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function upsertVolunteerApi(volunteer: VolunteerPayload): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/volunteers`, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(volunteer),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteVolunteerApi(volunteerId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/volunteers/${encodeURIComponent(volunteerId)}`, {
      method: 'DELETE',
      headers: buildHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncTasksApi(tasks: TaskPayload[]): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/tasks`, {
      method: 'PUT',
      headers: buildHeaders(),
      body: JSON.stringify(tasks),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function upsertTaskApi(task: TaskPayload): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/tasks`, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(task),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteTaskApi(taskId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      headers: buildHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function overrideAllocationApi(
  taskId: string,
  volunteerId: string,
  isLocked: boolean,
  reason?: string
): Promise<AllocationResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/allocations/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: buildHeaders(),
      body: JSON.stringify({
        volunteer_id: volunteerId,
        is_locked: isLocked,
        reason,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as AllocationResponse;
  } catch {
    return null;
  }
}

export async function saveSettingsApi(settings: ScoringSettings): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/settings`, {
      method: 'PUT',
      headers: buildHeaders(),
      body: JSON.stringify(settings),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchRunsApi(): Promise<RunSummary[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/runs`, { headers: buildHeaders() });
    if (!res.ok) return [];
    return (await res.json()) as RunSummary[];
  } catch {
    return [];
  }
}

export async function fetchRunDetailApi(runId: string): Promise<RunDetail | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/runs/${encodeURIComponent(runId)}`, {
      headers: buildHeaders(),
    });
    if (!res.ok) return null;
    return (await res.json()) as RunDetail;
  } catch {
    return null;
  }
}

export async function deleteRunApi(runId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/runs/${encodeURIComponent(runId)}`, {
      method: 'DELETE',
      headers: buildHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function dispatchCallingAgentApi(
  req: CallDispatchRequest
): Promise<CallDispatchResponse | ApiError> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/calling-agent/dispatch`, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      return { error: true, message: await parseErrorMessage(res) };
    }
    return (await res.json()) as CallDispatchResponse;
  } catch {
    return { error: true, message: 'Could not reach Calling Agent backend.' };
  }
}

export async function dispatchCallingAgentStream(
  req: CallDispatchRequest,
  onEvent: (evt: CallingStreamEvent) => void
): Promise<CallDispatchResponse | ApiError> {
  const res = await fetch(`${API_BASE}/api/v1/calling-agent/dispatch/stream`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    return { error: true, message: await parseErrorMessage(res) };
  }
  if (!res.body) {
    return dispatchCallingAgentApi(req);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: CallDispatchResponse | null = null;
  let streamErr: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      for (const line of part.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          const evt = JSON.parse(line.slice(6).trim()) as CallingStreamEvent;
          onEvent(evt);
          if (evt.type === 'complete') finalResult = evt.result;
          if (evt.type === 'error') streamErr = evt.message;
        } catch {
          // Ignore malformed chunk
        }
      }
    }
  }
  if (streamErr) return { error: true, message: streamErr };
  if (!finalResult) return { error: true, message: 'Call stream ended unexpectedly.' };
  return finalResult;
}

export async function fetchCallLogsApi(): Promise<CallLogItem[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/calling-agent/logs`, {
      headers: buildHeaders(),
    });
    if (!res.ok) return [];
    return (await res.json()) as CallLogItem[];
  } catch {
    return [];
  }
}

export async function acknowledgeCallApi(
  callId: string,
  decision: 'confirmed' | 'declined' | 'no-answer',
  dtmfDigit?: string
): Promise<CallLogItem | null> {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/calling-agent/logs/${encodeURIComponent(callId)}/acknowledge`,
      {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({ decision, dtmf_digit: dtmfDigit }),
      }
    );
    if (!res.ok) return null;
    return (await res.json()) as CallLogItem;
  } catch {
    return null;
  }
}

export async function clearCallLogsApi(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/calling-agent/logs`, {
      method: 'DELETE',
      headers: buildHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}
