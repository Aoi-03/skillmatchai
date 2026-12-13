'use client';
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AllocationResult,
  FeedbackRule,
  OptimizationOptions,
  ShortageAlert,
  StageMetrics,
  TaskPayload,
  VolunteerPayload,
} from './api';
import {
  DispatchLanguage,
  HOOGHLY_SAMPLE_TASKS,
  HOOGHLY_SAMPLE_VOLUNTEERS,
  MatchResult,
} from './mockData';

const STORAGE_KEY = 'skillmatch_workspace_v2';

export function mapToMatchResult(
  alloc: AllocationResult,
  tasks: TaskPayload[],
  volunteers: VolunteerPayload[],
  feedbackHistory: FeedbackRule[] = []
): MatchResult {
  const task = tasks.find((t) => t.id === alloc.task_id);
  const volunteer = volunteers.find((v) => v.id === alloc.volunteer_id);
  const score = alloc.confidence_score;
  const needed = alloc.volunteers_needed ?? task?.volunteers_needed ?? 1;
  const team = alloc.team_members ?? [];
  const existingFb = feedbackHistory.find(
    (f) => f.task_id === alloc.task_id && f.volunteer_id === alloc.volunteer_id
  );

  let status: MatchResult['status'] = 'unmatched';
  if (score === 0 || alloc.volunteer_id === 'unassigned') {
    status = 'unmatched';
  } else if (team.length > 0 && team.length < needed) {
    status = 'partial';
  } else if (score >= 75) {
    status = 'matched';
  } else {
    status = 'partial';
  }

  return {
    id: `match-${alloc.task_id}`,
    taskId: alloc.task_id,
    taskName: task?.title ?? alloc.task_id,
    taskCategory: task?.category ?? task?.urgency_level ?? 'Relief',
    urgencyLevel: task?.urgency_level ?? 'Medium',
    taskLocation: task?.location ?? 'Hooghly',
    assignedVolunteerId: alloc.volunteer_id,
    assignedVolunteer:
      alloc.volunteer_name ??
      volunteer?.name ??
      (alloc.volunteer_id === 'unassigned' ? 'Unassigned' : alloc.volunteer_id),
    volunteerSkills: volunteer?.skills ?? [],
    confidenceScore: score,
    aiReasoning: alloc.allocation_reasoning,
    status,
    matchedSkills: alloc.matched_skills ?? [],
    missingSkills: alloc.missing_skills ?? [],
    zoneMatch: alloc.zone_match ?? 'General',
    distanceKm: alloc.distance_km ?? null,
    certificationStatus: alloc.certification_status ?? 'Not Required',
    volunteersNeeded: needed,
    teamMembers: team,
    backupCandidates: alloc.backup_candidates ?? [],
    scoreBreakdown: alloc.score_breakdown ?? {},
    feedbackDecision: existingFb?.decision,
    feedbackReason: existingFb?.reason,
  };
}

interface AllocationState {
  results: MatchResult[];
  shortageAlerts: ShortageAlert[];
  stageMetrics: StageMetrics | null;
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  feedbackHistory: FeedbackRule[];
  options: OptimizationOptions;
  campaignName: string;
  dispatchLang: DispatchLanguage;
  lastRunAt: string | null;
  isLoading: boolean;
  error: string | null;
  setResults: (r: MatchResult[]) => void;
  setShortageAlerts: (a: ShortageAlert[]) => void;
  setStageMetrics: (m: StageMetrics | null) => void;
  setVolunteers: (v: VolunteerPayload[]) => void;
  setTasks: (t: TaskPayload[]) => void;
  addVolunteer: (v: VolunteerPayload) => void;
  updateVolunteer: (v: VolunteerPayload) => void;
  deleteVolunteer: (id: string) => void;
  addTask: (t: TaskPayload) => void;
  updateTask: (t: TaskPayload) => void;
  deleteTask: (id: string) => void;
  loadDisasterSample: () => { volunteers: VolunteerPayload[]; tasks: TaskPayload[] };
  recordFeedback: (
    taskId: string,
    volunteerId: string,
    decision: 'confirmed' | 'rejected',
    reason?: string
  ) => void;
  promoteBackup: (taskId: string, backupVolunteerId: string) => void;
  setOptions: (opts: Partial<OptimizationOptions>) => void;
  setCampaignName: (name: string) => void;
  setDispatchLang: (lang: DispatchLanguage) => void;
  setLastRunAt: (iso: string | null) => void;
  setLoading: (b: boolean) => void;
  setError: (e: string | null) => void;
  resetWorkspace: () => void;
}

const DEFAULT_OPTIONS: OptimizationOptions = {
  prefer_local_zone: true,
  strict_certification: true,
  offline_mode: false,
  allow_multi_volunteer: true,
  top_k_shortlist: 5,
};

const AllocationContext = createContext<AllocationState | null>(null);

export function AllocationProvider({ children }: { children: React.ReactNode }) {
  const [results, setResults] = useState<MatchResult[]>([]);
  const [shortageAlerts, setShortageAlerts] = useState<ShortageAlert[]>([]);
  const [stageMetrics, setStageMetrics] = useState<StageMetrics | null>(null);
  const [volunteers, setVolunteers] = useState<VolunteerPayload[]>([]);
  const [tasks, setTasks] = useState<TaskPayload[]>([]);
  const [feedbackHistory, setFeedbackHistory] = useState<FeedbackRule[]>([]);
  const [options, setOptionsState] = useState<OptimizationOptions>(DEFAULT_OPTIONS);
  const [campaignName, setCampaignName] = useState('Hooghly & Nadia Monsoon Relief 2026');
  const [dispatchLang, setDispatchLang] = useState<DispatchLanguage>('en');
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate persisted workspace from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.volunteers)) setVolunteers(parsed.volunteers);
        if (Array.isArray(parsed.tasks)) setTasks(parsed.tasks);
        if (Array.isArray(parsed.results)) setResults(parsed.results);
        if (Array.isArray(parsed.shortageAlerts)) setShortageAlerts(parsed.shortageAlerts);
        if (parsed.stageMetrics) setStageMetrics(parsed.stageMetrics);
        if (Array.isArray(parsed.feedbackHistory)) setFeedbackHistory(parsed.feedbackHistory);
        if (parsed.options) setOptionsState({ ...DEFAULT_OPTIONS, ...parsed.options });
        if (typeof parsed.campaignName === 'string') setCampaignName(parsed.campaignName);
        if (parsed.dispatchLang) setDispatchLang(parsed.dispatchLang);
        if (parsed.lastRunAt) setLastRunAt(parsed.lastRunAt);
      }
    } catch {
      // Ignore corrupt localStorage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist workspace changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          volunteers,
          tasks,
          results,
          shortageAlerts,
          stageMetrics,
          feedbackHistory,
          options,
          campaignName,
          dispatchLang,
          lastRunAt,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [
    hydrated,
    volunteers,
    tasks,
    results,
    shortageAlerts,
    stageMetrics,
    feedbackHistory,
    options,
    campaignName,
    dispatchLang,
    lastRunAt,
  ]);

  const addVolunteer = (v: VolunteerPayload) => setVolunteers((prev) => [v, ...prev]);
  const updateVolunteer = (v: VolunteerPayload) =>
    setVolunteers((prev) => prev.map((item) => (item.id === v.id ? v : item)));
  const deleteVolunteer = (id: string) =>
    setVolunteers((prev) => prev.filter((item) => item.id !== id));

  const addTask = (t: TaskPayload) => setTasks((prev) => [t, ...prev]);
  const updateTask = (t: TaskPayload) =>
    setTasks((prev) => prev.map((item) => (item.id === t.id ? t : item)));
  const deleteTask = (id: string) => setTasks((prev) => prev.filter((item) => item.id !== id));

  const loadDisasterSample = () => {
    setVolunteers(HOOGHLY_SAMPLE_VOLUNTEERS);
    setTasks(HOOGHLY_SAMPLE_TASKS);
    setResults([]);
    setShortageAlerts([]);
    setStageMetrics(null);
    setError(null);
    return { volunteers: HOOGHLY_SAMPLE_VOLUNTEERS, tasks: HOOGHLY_SAMPLE_TASKS };
  };

  const recordFeedback = (
    taskId: string,
    volunteerId: string,
    decision: 'confirmed' | 'rejected',
    reason = ''
  ) => {
    const task = tasks.find((t) => t.id === taskId);
    const vol = volunteers.find((v) => v.id === volunteerId);
    const rule: FeedbackRule = {
      task_id: taskId,
      task_title: task?.title,
      volunteer_id: volunteerId,
      volunteer_name: vol?.name,
      decision,
      reason,
    };

    setFeedbackHistory((prev) => [
      rule,
      ...prev.filter((f) => !(f.task_id === taskId && f.volunteer_id === volunteerId)),
    ]);

    setResults((prev) =>
      prev.map((r) =>
        r.taskId === taskId && r.assignedVolunteerId === volunteerId
          ? { ...r, feedbackDecision: decision, feedbackReason: reason }
          : r
      )
    );
  };

  const promoteBackup = (taskId: string, backupVolunteerId: string) => {
    let previousLeadId = '';
    setResults((prev) =>
      prev.map((row) => {
        if (row.taskId !== taskId) return row;
        const backup = row.backupCandidates.find((b) => b.volunteer_id === backupVolunteerId);
        if (!backup) return row;
        previousLeadId = row.assignedVolunteerId;
        const volObj = volunteers.find((v) => v.id === backup.volunteer_id);

        return {
          ...row,
          assignedVolunteerId: backup.volunteer_id,
          assignedVolunteer: backup.volunteer_name,
          volunteerSkills: volObj?.skills ?? row.volunteerSkills,
          confidenceScore: backup.confidence_score,
          zoneMatch: backup.zone_match,
          aiReasoning: `Promoted from backup queue after no-show/swap: ${backup.reasoning}`,
          status: backup.confidence_score >= 75 ? 'matched' : 'partial',
          teamMembers: [
            {
              volunteer_id: backup.volunteer_id,
              volunteer_name: backup.volunteer_name,
              confidence_score: backup.confidence_score,
              location: backup.location,
              zone_match: backup.zone_match,
              phone: volObj?.phone ?? '',
              verified: volObj?.verified ?? false,
              matched_skills: row.matchedSkills,
              reasoning: backup.reasoning,
            },
            ...row.teamMembers.slice(1),
          ],
          backupCandidates: row.backupCandidates.filter(
            (b) => b.volunteer_id !== backupVolunteerId
          ),
          feedbackDecision: undefined,
          feedbackReason: undefined,
        };
      })
    );

    if (previousLeadId && previousLeadId !== 'unassigned') {
      setVolunteers((prev) =>
        prev.map((v) => (v.id === previousLeadId ? { ...v, availability: 'no-show' } : v))
      );
      recordFeedback(taskId, previousLeadId, 'rejected', 'Marked no-show & replaced by backup');
    }
  };

  const setOptions = (opts: Partial<OptimizationOptions>) =>
    setOptionsState((prev) => ({ ...prev, ...opts }));

  const resetWorkspace = () => {
    setResults([]);
    setShortageAlerts([]);
    setStageMetrics(null);
    setVolunteers([]);
    setTasks([]);
    setFeedbackHistory([]);
    setOptionsState(DEFAULT_OPTIONS);
    setLastRunAt(null);
    setError(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <AllocationContext.Provider
      value={{
        results,
        shortageAlerts,
        stageMetrics,
        volunteers,
        tasks,
        feedbackHistory,
        options,
        campaignName,
        dispatchLang,
        lastRunAt,
        isLoading,
        error,
        setResults,
        setShortageAlerts,
        setStageMetrics,
        setVolunteers,
        setTasks,
        addVolunteer,
        updateVolunteer,
        deleteVolunteer,
        addTask,
        updateTask,
        deleteTask,
        loadDisasterSample,
        recordFeedback,
        promoteBackup,
        setOptions,
        setCampaignName,
        setDispatchLang,
        setLastRunAt,
        setLoading,
        setError,
        resetWorkspace,
      }}
    >
      {children}
    </AllocationContext.Provider>
  );
}

export function useAllocation() {
  const ctx = useContext(AllocationContext);
  if (!ctx) throw new Error('useAllocation must be used inside AllocationProvider');
  return ctx;
}
