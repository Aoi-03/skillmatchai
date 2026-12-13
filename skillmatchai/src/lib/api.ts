// ── Types matching backend v2.0 schema ────────────────────────────────────────

export interface VolunteerPayload {
  id: string;
  name: string;
  skills: string[];
  availability: string;
  location: string;
  district?: string;
  certifications: string[];
  languages: string[];
  max_tasks: number;
  verified: boolean;
  phone: string;
}

export interface TaskPayload {
  id: string;
  title: string;
  required_skills: string[];
  urgency_level: 'Critical' | 'High' | 'Medium' | 'Low';
  location: string;
  category: string;
  required_certifications: string[];
  volunteers_needed: number;
  language_preference: string;
  shift_hours: number;
}

export interface FeedbackRule {
  task_id: string;
  task_title?: string;
  volunteer_id: string;
  volunteer_name?: string;
  decision: 'confirmed' | 'rejected';
  reason: string;
}

export interface OptimizationOptions {
  prefer_local_zone: boolean;
  strict_certification: boolean;
  offline_mode: boolean;
  allow_multi_volunteer: boolean;
  top_k_shortlist: number;
}

export interface BackupCandidate {
  volunteer_id: string;
  volunteer_name: string;
  confidence_score: number;
  location: string;
  zone_match: string;
  reasoning: string;
}

export interface AssignedMember {
  volunteer_id: string;
  volunteer_name: string;
  confidence_score: number;
  location: string;
  zone_match: string;
  phone: string;
  verified: boolean;
  matched_skills: string[];
  reasoning: string;
}

export interface AllocationResult {
  task_id: string;
  volunteer_id: string;
  volunteer_name?: string;
  confidence_score: number;
  allocation_reasoning: string;
  matched_skills?: string[];
  missing_skills?: string[];
  zone_match?: string;
  distance_km?: number | null;
  certification_status?: string;
  volunteers_needed?: number;
  team_members?: AssignedMember[];
  backup_candidates?: BackupCandidate[];
  score_breakdown?: Record<string, number>;
}

export interface ShortageAlert {
  task_id: string;
  task_title: string;
  urgency_level: string;
  location: string;
  needed: number;
  assigned: number;
  missing_skills: string[];
  missing_certifications: string[];
  severity: 'critical' | 'warning';
  message: string;
}

export interface StageMetrics {
  engine_mode: 'gemini' | 'groq' | 'deterministic_fallback';
  cached: boolean;
  duration_ms: number;
  volunteers_total: number;
  volunteers_available: number;
  volunteers_filtered_out: number;
  tasks_total: number;
  candidates_evaluated: number;
  shortlisted_pairs: number;
  constraints_enforced: string[];
}

export interface AllocationResponse {
  allocations: AllocationResult[];
  shortage_alerts?: ShortageAlert[];
  stage_metrics?: StageMetrics;
}

export interface ApiError {
  error: true;
  message: string;
}

export interface HealthResponse {
  status: string;
  gemini_configured: boolean;
  groq_configured: boolean;
  offline_fallback_ready: boolean;
  mode: string;
}

// ── RFC-4180 aware CSV parser & list helpers ──────────────────────────────────

function splitCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCSVRows(text: string): Record<string, string>[] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCSVLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).map((line) => {
    const values = splitCSVLine(line);
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? '']));
  });
}

function parseMultiValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const delimiter = trimmed.includes('|') ? '|' : trimmed.includes(';') ? ';' : ',';
  return trimmed
    .split(delimiter)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseVolunteers(text: string, filename: string): VolunteerPayload[] {
  const isJson = filename.toLowerCase().endsWith('.json');
  const rows: Record<string, unknown>[] = isJson ? JSON.parse(text) : parseCSVRows(text);
  return rows.map((r, i) => ({
    id: String(r.id || `vol-${i + 1}`),
    name: String(r.name || `Volunteer ${i + 1}`),
    skills: parseMultiValue(r.skills),
    availability: String(r.availability || 'available').toLowerCase(),
    location: String(r.location || r.block || 'Hooghly'),
    district: String(r.district || ''),
    certifications: parseMultiValue(r.certifications),
    languages:
      parseMultiValue(r.languages).length > 0 ? parseMultiValue(r.languages) : ['Bengali', 'Hindi'],
    max_tasks: Math.min(5, Math.max(1, Number(r.max_tasks) || 1)),
    verified:
      String(r.verified).toLowerCase() === 'true' ||
      r.verified === true ||
      parseMultiValue(r.certifications).length > 0,
    phone: String(r.phone || ''),
  }));
}

export function parseTasks(text: string, filename: string): TaskPayload[] {
  const isJson = filename.toLowerCase().endsWith('.json');
  const rows: Record<string, unknown>[] = isJson ? JSON.parse(text) : parseCSVRows(text);
  const validUrgency = new Set(['Critical', 'High', 'Medium', 'Low']);
  return rows.map((r, i) => {
    const rawUrgency = String(r.urgency_level || r.priority || 'Medium');
    const normalizedUrgency =
      rawUrgency.charAt(0).toUpperCase() + rawUrgency.slice(1).toLowerCase();
    return {
      id: String(r.id || `task-${i + 1}`),
      title: String(r.title || r.name || `Task ${i + 1}`),
      required_skills: parseMultiValue(r.required_skills),
      urgency_level: validUrgency.has(normalizedUrgency)
        ? (normalizedUrgency as TaskPayload['urgency_level'])
        : 'Medium',
      location: String(r.location || r.block || 'Hooghly'),
      category: String(r.category || 'Relief'),
      required_certifications: parseMultiValue(r.required_certifications),
      volunteers_needed: Math.min(20, Math.max(1, Number(r.volunteers_needed) || 1)),
      language_preference: String(r.language_preference || ''),
      shift_hours: Math.min(72, Math.max(1, Number(r.shift_hours) || 6)),
    };
  });
}

export function volunteersToCSV(volunteers: VolunteerPayload[]): string {
  const header =
    'id,name,skills,availability,location,certifications,languages,max_tasks,verified,phone';
  const rows = volunteers.map((v) =>
    [
      v.id,
      `"${v.name.replace(/"/g, '""')}"`,
      `"${v.skills.join('|')}"`,
      v.availability,
      `"${v.location}"`,
      `"${v.certifications.join('|')}"`,
      `"${v.languages.join('|')}"`,
      v.max_tasks,
      v.verified,
      v.phone,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function tasksToCSV(tasks: TaskPayload[]): string {
  const header =
    'id,title,required_skills,urgency_level,location,category,required_certifications,volunteers_needed,language_preference,shift_hours';
  const rows = tasks.map((t) =>
    [
      t.id,
      `"${t.title.replace(/"/g, '""')}"`,
      `"${t.required_skills.join('|')}"`,
      t.urgency_level,
      `"${t.location}"`,
      `"${t.category}"`,
      `"${t.required_certifications.join('|')}"`,
      t.volunteers_needed,
      `"${t.language_preference}"`,
      t.shift_hours,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function downloadTextFile(content: string, filename: string, mime = 'text/csv') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── API client ────────────────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export async function checkBackendHealth(): Promise<HealthResponse | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${API_BASE}/api/v1/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

export async function optimizeAllocation(
  volunteers: VolunteerPayload[],
  tasks: TaskPayload[],
  feedback_history: FeedbackRule[] = [],
  options?: Partial<OptimizationOptions>
): Promise<AllocationResponse | ApiError> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(`${API_BASE}/api/v1/optimize-allocation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        volunteers,
        tasks,
        feedback_history,
        options: {
          prefer_local_zone: options?.prefer_local_zone ?? true,
          strict_certification: options?.strict_certification ?? true,
          offline_mode: options?.offline_mode ?? false,
          allow_multi_volunteer: options?.allow_multi_volunteer ?? true,
          top_k_shortlist: options?.top_k_shortlist ?? 5,
        },
      }),
    });

    const rawText = await res.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawText);
    } catch {
      return { error: true, message: `Backend returned non-JSON response (${res.status}).` };
    }

    if (!res.ok || data.error) {
      return {
        error: true,
        message: String(data.message || data.detail || `Server error (${res.status})`),
      };
    }

    return data as unknown as AllocationResponse;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        error: true,
        message:
          'Request timed out after 45s. Try enabling Offline Deterministic Mode in Settings.',
      };
    }
    return {
      error: true,
      message: 'Could not reach backend API. Check server status or NEXT_PUBLIC_API_URL.',
    };
  } finally {
    clearTimeout(timer);
  }
}
