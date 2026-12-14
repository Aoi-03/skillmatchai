import Papa from 'papaparse';

export type UrgencyLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type ExperienceLevel = 'Junior' | 'Mid' | 'Senior' | 'Expert';
export type TaskStatus = 'open' | 'matched' | 'confirmed' | 'completed';

export interface VolunteerPayload {
  id: string;
  name: string;
  skills: string[];
  availability: string;
  phone_number?: string | null;
  role?: string | null;
  experience_level?: ExperienceLevel | null;
  location?: string | null;
  languages?: string[];
  success_rate?: number | null;
  max_tasks?: number;
  max_hours?: number | null;
  total_matches?: number;
  last_active?: string | null;
}

export interface TaskPayload {
  id: string;
  title: string;
  required_skills: string[];
  urgency_level: UrgencyLevel;
  category?: string | null;
  deadline?: string | null;
  estimated_hours?: number | null;
  location?: string | null;
  required_languages?: string[];
  status?: TaskStatus;
}

export interface MatchResult {
  id: string;
  taskId: string;
  taskName: string;
  taskCategory: string;
  urgencyLevel: UrgencyLevel;
  assignedVolunteerId: string;
  assignedVolunteer: string;
  volunteerSkills: string[];
  matchedSkills: string[];
  missingSkills: string[];
  skillMatchScore: number;
  confidenceScore: number;
  aiReasoning: string;
  isLocked: boolean;
  status: 'matched' | 'partial' | 'unmatched' | 'confirmed';
}

export function normalizeStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const delimiter = trimmed.includes('|') ? '|' : ',';
    return trimmed
      .split(delimiter)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function parseRows(text: string, filename: string, rootKey: string): Record<string, unknown>[] {
  const isJson = filename.toLowerCase().endsWith('.json');
  if (isJson) {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object')
      );
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as Record<string, unknown>)[rootKey])
    ) {
      return ((parsed as Record<string, unknown>)[rootKey] as unknown[]).filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
    }
    throw new Error(`JSON must be an array of objects or contain a "${rootKey}" array.`);
  }

  const result = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim().toLowerCase().replace(/\s+/g, '_'),
  });

  if (result.errors.length > 0 && result.data.length === 0) {
    throw new Error(`CSV parse error: ${result.errors[0].message}`);
  }

  return result.data;
}

function normalizeUrgency(raw: unknown): UrgencyLevel {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (value === 'critical') return 'Critical';
  if (value === 'high') return 'High';
  if (value === 'low') return 'Low';
  return 'Medium';
}

function normalizeExperience(raw: unknown): ExperienceLevel | undefined {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (value === 'junior') return 'Junior';
  if (value === 'mid') return 'Mid';
  if (value === 'senior') return 'Senior';
  if (value === 'expert') return 'Expert';
  return undefined;
}

function optionalNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

export function parseVolunteers(text: string, filename: string): VolunteerPayload[] {
  const rows = parseRows(text, filename, 'volunteers');
  const volunteers = rows.map((r, i) => {
    const skills = normalizeStringList(r.skills);
    if (skills.length === 0) {
      throw new Error(`Volunteer row ${i + 1} is missing skills.`);
    }
    const maxTasksRaw = optionalNumber(r.max_tasks);
    const phoneRaw = String(
      r.phone_number ?? r.phone ?? r.mobile ?? r.contact_number ?? r.contact ?? ''
    ).trim();
    return {
      id: String(r.id ?? '').trim() || `vol-${i + 1}`,
      name: String(r.name ?? '').trim() || `Volunteer ${i + 1}`,
      skills,
      availability: String(r.availability ?? '').trim() || 'available',
      phone_number: phoneRaw || undefined,
      role: String(r.role ?? '').trim() || undefined,
      experience_level: normalizeExperience(r.experience_level ?? r.experienceLevel),
      location: String(r.location ?? '').trim() || undefined,
      languages: normalizeStringList(r.languages),
      success_rate: optionalNumber(r.success_rate ?? r.successRate),
      max_tasks: maxTasksRaw && maxTasksRaw >= 1 ? Math.floor(maxTasksRaw) : 1,
      max_hours: optionalNumber(r.max_hours ?? r.maxHours),
      total_matches: optionalNumber(r.total_matches ?? r.totalMatches) ?? 0,
      last_active: String(r.last_active ?? r.lastActive ?? '').trim() || undefined,
    };
  });
  return volunteers;
}

export function parseTasks(text: string, filename: string): TaskPayload[] {
  const rows = parseRows(text, filename, 'tasks');
  const tasks = rows.map((r, i) => {
    const requiredSkills = normalizeStringList(r.required_skills ?? r.requiredSkills);
    if (requiredSkills.length === 0) {
      throw new Error(`Task row ${i + 1} is missing required_skills.`);
    }
    const title = String(r.title ?? r.name ?? '').trim() || `Task ${i + 1}`;
    return {
      id: String(r.id ?? '').trim() || `task-${i + 1}`,
      title,
      required_skills: requiredSkills,
      urgency_level: normalizeUrgency(r.urgency_level ?? r.priority),
      category: String(r.category ?? '').trim() || undefined,
      deadline: String(r.deadline ?? '').trim() || undefined,
      estimated_hours: optionalNumber(r.estimated_hours ?? r.estimatedHours),
      location: String(r.location ?? '').trim() || undefined,
      required_languages: normalizeStringList(r.required_languages ?? r.requiredLanguages),
      status: 'open' as TaskStatus,
    };
  });
  return tasks;
}

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildAllocationCsv(data: MatchResult[]): string {
  const headers = [
    'Task ID',
    'Task Name',
    'Category',
    'Urgency',
    'Assigned Volunteer',
    'Confidence Score',
    'Skill Match %',
    'Status',
    'Locked',
    'Matched Skills',
    'Missing Skills',
    'AI Reasoning',
  ];
  const rows = data.map((r) => [
    sanitizeCsvCell(r.taskId),
    sanitizeCsvCell(r.taskName),
    sanitizeCsvCell(r.taskCategory),
    sanitizeCsvCell(r.urgencyLevel),
    sanitizeCsvCell(r.assignedVolunteer),
    sanitizeCsvCell(r.confidenceScore),
    sanitizeCsvCell(r.skillMatchScore),
    sanitizeCsvCell(r.status),
    sanitizeCsvCell(r.isLocked ? 'Yes' : 'No'),
    sanitizeCsvCell(r.matchedSkills.join(' | ')),
    sanitizeCsvCell(r.missingSkills.join(' | ')),
    sanitizeCsvCell(r.aiReasoning),
  ]);
  return [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export const SAMPLE_VOLUNTEERS_CSV = `id,name,phone_number,role,skills,availability,experience_level,location,languages,success_rate
vol-001,Dr. Sarah Chen,+14155550101,Medical Professional,Medical|Data Analysis|Communication|Public Health,available,Expert,"San Francisco, CA",English|Mandarin,96
vol-002,Marcus Williams,+12125550102,Attorney,Law|Advocacy|Documentation|Negotiation,available,Expert,"New York, NY",English|Spanish,94
vol-003,Priya Patel,+15125550103,Software Engineer,Python|Teaching|JavaScript|Data Science,available,Senior,"Austin, TX",English|Hindi,91
vol-004,James Okonkwo,+13125550104,Logistics Coordinator,Logistics|Leadership|First Aid|Supply Chain,available,Mid,"Chicago, IL",English|Igbo,78
vol-005,Elena Vasquez,+13055550105,Financial Analyst,Accounting|Public Speaking|Excel|Budgeting,available,Mid,"Miami, FL",English|Spanish,74
vol-006,Dr. Amir Hassan,+16175550106,Clinical Psychologist,Psychology|Counseling|Crisis Intervention|CBT,available,Expert,"Boston, MA",English|Arabic,97
vol-007,Lena Muller,+12065550107,Environmental Scientist,Environmental Science|Data Collection|GIS|Reporting,available,Mid,"Seattle, WA",English|German,72
vol-008,Fatima Al-Rashid,+13135550108,Social Worker,Arabic|French|Social Work|Case Management,available,Senior,"Detroit, MI",English|Arabic|French,92
vol-009,Tomas Rivera,+12135550109,Community Organizer,Logistics|Physical Labor|Team Coordination|Spanish,available,Mid,"Los Angeles, CA",English|Spanish,83
vol-010,Nadia Osei,+14045550110,IT Support Specialist,IT Support|Communication|Hardware|Windows,available,Junior,"Atlanta, GA",English|Twi,70
vol-011,Dr. Yuki Tanaka,+15035550111,Pediatric Dietitian,Pediatrics|Nutrition|Public Health|Workshop Facilitation,available,Expert,"Portland, OR",English|Japanese,95
vol-012,Kofi Mensah,+12025550112,Grant Writer,Grant Writing|Nonprofit Compliance|Fundraising|Research,on-leave,Senior,"Washington, DC",English|French,89`;

export const SAMPLE_TASKS_CSV = `id,title,category,required_skills,urgency_level,deadline,estimated_hours,location
task-001,Community Health Survey,Healthcare,Medical|Data Analysis|Communication,High,2026-12-22,8,"San Francisco, CA"
task-002,Legal Aid Clinic,Legal,Law|Advocacy|Documentation,Critical,2026-12-16,12,"New York, NY"
task-003,Youth Coding Workshop,Education,Software Engineering|Teaching|Python,Medium,2026-12-28,6,"Austin, TX"
task-004,Disaster Relief Logistics,Emergency,Logistics|Leadership|First Aid,Critical,2026-12-15,24,"Chicago, IL"
task-005,Financial Literacy Program,Finance,Accounting|Public Speaking|Facilitation,Medium,2026-12-30,10,"Miami, FL"
task-006,Mental Health Support Line,Healthcare,Psychology|Counseling|Crisis Intervention,Critical,2026-12-16,20,Remote
task-007,Environmental Audit,Environment,Environmental Science|Data Collection|ISO 14001,Low,2027-01-10,16,"Seattle, WA"
task-008,Refugee Language Support,Social Services,Arabic|French|Social Work,High,2026-12-20,14,"Detroit, MI"
task-009,Food Bank Distribution,Community,Logistics|Physical Labor|Team Coordination,High,2026-12-18,8,"Los Angeles, CA"
task-010,Senior Tech Literacy Class,Education,IT Support|Patience|Communication,Medium,2026-12-24,6,"Atlanta, GA"
task-011,Grant Writing Support,Administration,Grant Writing|Nonprofit Compliance|Research,Critical,2026-12-17,20,Remote
task-012,Child Nutrition Workshop,Healthcare,Pediatrics|Nutrition|Public Health,High,2026-12-23,8,"Portland, OR"`;
