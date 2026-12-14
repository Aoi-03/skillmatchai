'use client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AllocationResponse,
  AllocationResult,
  ApiError,
  CallDispatchResponse,
  CallLogItem,
  DEFAULT_SCORING_SETTINGS,
  DisasterSeverity,
  LockedAssignment,
  MatchResult,
  ProviderStatus,
  RunSummary,
  ScoringSettings,
  SolverDiagnostics,
  TaskPayload,
  VolunteerPayload,
  acknowledgeCallApi,
  clearCallLogsApi,
  deleteRunApi,
  deleteTaskApi,
  deleteVolunteerApi,
  dispatchCallingAgentStream,
  fetchBackendHydration,
  fetchCallLogsApi,
  fetchRunDetailApi,
  fetchRunsApi,
  overrideAllocationApi,
  parseTasks,
  parseVolunteers,
  saveSettingsApi,
  syncTasksApi,
  syncVolunteersApi,
  upsertTaskApi,
  upsertVolunteerApi,
} from './api';
import { SAMPLE_TASKS_CSV, SAMPLE_VOLUNTEERS_CSV } from './csv';
import {
  SessionRecord,
  clearLocalSessions,
  deleteLocalSession,
  getLocalSession,
  listLocalSessions,
  loadWorkspaceSnapshot,
  saveSessionToLocalDb,
  saveWorkspaceSnapshot,
} from './localDb';

export function mapToMatchResult(
  alloc: AllocationResult,
  tasks: TaskPayload[],
  volunteers: VolunteerPayload[],
  matchedThreshold = 75
): MatchResult {
  const task = tasks.find((t) => t.id === alloc.task_id);
  const volunteer = volunteers.find((v) => v.id === alloc.volunteer_id);
  const score = alloc.confidence_score;
  const derivedStatus =
    alloc.status ??
    (score === 0
      ? 'unmatched'
      : alloc.is_locked
        ? 'confirmed'
        : score >= matchedThreshold
          ? 'matched'
          : 'partial');

  return {
    id: `match-${alloc.task_id}`,
    taskId: alloc.task_id,
    taskName: task?.title ?? alloc.task_id,
    taskCategory: task?.category ?? task?.urgency_level ?? 'General',
    urgencyLevel: task?.urgency_level ?? 'Medium',
    assignedVolunteerId: alloc.volunteer_id,
    assignedVolunteer:
      volunteer?.name ?? (alloc.volunteer_id === 'unassigned' ? 'Unassigned' : alloc.volunteer_id),
    volunteerSkills: volunteer?.skills ?? [],
    matchedSkills: alloc.matched_skills ?? [],
    missingSkills: alloc.missing_skills ?? [],
    skillMatchScore: alloc.skill_match_score ?? score,
    confidenceScore: score,
    aiReasoning: alloc.allocation_reasoning,
    isLocked: Boolean(alloc.is_locked),
    status: derivedStatus,
  };
}

function mergeScoringSettings(partial?: Partial<ScoringSettings> | null): ScoringSettings {
  return {
    ...DEFAULT_SCORING_SETTINGS,
    ...(partial ?? {}),
    auto_call_on_match: Boolean(
      partial?.auto_call_on_match ?? DEFAULT_SCORING_SETTINGS.auto_call_on_match
    ),
    disaster_severity: partial?.disaster_severity ?? DEFAULT_SCORING_SETTINGS.disaster_severity,
    disaster_name: partial?.disaster_name ?? DEFAULT_SCORING_SETTINGS.disaster_name,
  };
}

function buildSessionRecord(
  res: AllocationResponse,
  volunteers: VolunteerPayload[],
  tasks: TaskPayload[],
  source: 'local-db' | 'synced'
): SessionRecord {
  return {
    run_id: res.run_id,
    timestamp: res.timestamp,
    campaign_name: res.campaign_name,
    volunteer_count: volunteers.length,
    task_count: tasks.length,
    matched_count: res.diagnostics.matched_count,
    unmatched_count: res.diagnostics.unmatched_count,
    avg_confidence: res.diagnostics.avg_confidence,
    embedding_provider: res.diagnostics.embedding_provider,
    reasoning_provider: res.diagnostics.reasoning_provider,
    elapsed_ms: res.diagnostics.elapsed_ms,
    volunteers,
    tasks,
    response: res,
    source,
  };
}

interface AllocationState {
  results: MatchResult[];
  diagnostics: SolverDiagnostics | null;
  activeRunId: string | null;
  lastRunTimestamp: string | null;
  runHistory: RunSummary[];
  sessionHistory: SessionRecord[];
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  lockedAssignments: LockedAssignment[];
  scoringSettings: ScoringSettings;
  providerStatus: ProviderStatus | null;
  backendConnected: boolean;
  isLoading: boolean;
  error: string | null;
  callLogs: CallLogItem[];
  isCalling: boolean;
  callingProgress: number;
  setResults: (r: MatchResult[]) => void;
  setVolunteers: (v: VolunteerPayload[]) => void;
  setTasks: (t: TaskPayload[]) => void;
  setLoading: (b: boolean) => void;
  setError: (e: string | null) => void;
  applyAllocationResponse: (
    res: AllocationResponse,
    vList?: VolunteerPayload[],
    tList?: TaskPayload[]
  ) => void;
  refreshFromBackend: () => Promise<void>;
  loadSampleDataset: () => Promise<{ volunteers: VolunteerPayload[]; tasks: TaskPayload[] }>;
  loadSessionById: (runId: string) => Promise<boolean>;
  deleteSessionById: (runId: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  saveVolunteer: (v: VolunteerPayload) => Promise<void>;
  removeVolunteer: (id: string) => Promise<void>;
  saveTask: (t: TaskPayload) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  manualAssignTask: (
    taskId: string,
    volunteerId: string,
    lock: boolean,
    reason?: string
  ) => Promise<void>;
  toggleLockForTask: (taskId: string) => Promise<void>;
  updateScoringSettings: (next: ScoringSettings) => Promise<boolean>;
  dispatchPriorityCalls: (opts?: {
    disaster_severity?: DisasterSeverity;
    disaster_name?: string;
    include_partial?: boolean;
    task_ids?: string[];
  }) => Promise<CallDispatchResponse | ApiError>;
  acknowledgeCallById: (
    callId: string,
    decision: 'confirmed' | 'declined' | 'no-answer',
    dtmfDigit?: string
  ) => Promise<void>;
  clearCallHistory: () => Promise<void>;
  refreshCallLogs: () => Promise<void>;
}

const AllocationContext = createContext<AllocationState | null>(null);

export function AllocationProvider({ children }: { children: React.ReactNode }) {
  const [results, setResults] = useState<MatchResult[]>([]);
  const [diagnostics, setDiagnostics] = useState<SolverDiagnostics | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [lastRunTimestamp, setLastRunTimestamp] = useState<string | null>(null);
  const [runHistory, setRunHistory] = useState<RunSummary[]>([]);
  const [sessionHistory, setSessionHistory] = useState<SessionRecord[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerPayload[]>([]);
  const [tasks, setTasks] = useState<TaskPayload[]>([]);
  const [lockedAssignments, setLockedAssignments] = useState<LockedAssignment[]>([]);
  const [scoringSettings, setScoringSettings] = useState<ScoringSettings>(DEFAULT_SCORING_SETTINGS);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [callLogs, setCallLogs] = useState<CallLogItem[]>([]);
  const [isCalling, setIsCalling] = useState(false);
  const [callingProgress, setCallingProgress] = useState(0);
  const hydratedRef = useRef(false);

  const persistWorkspace = useCallback(
    (
      vols: VolunteerPayload[],
      tsks: TaskPayload[],
      settingsObj: ScoringSettings,
      runId: string | null
    ) => {
      void saveWorkspaceSnapshot({
        key: 'current',
        volunteers: vols,
        tasks: tsks,
        settings: settingsObj,
        active_run_id: runId,
        updated_at: new Date().toISOString(),
      });
    },
    []
  );

  const applyAllocationResponse = useCallback(
    (res: AllocationResponse, vList?: VolunteerPayload[], tList?: TaskPayload[]) => {
      const vols = vList ?? volunteers;
      const tsks = tList ?? tasks;
      const mapped = res.allocations.map((a) =>
        mapToMatchResult(a, tsks, vols, scoringSettings.matched_threshold)
      );
      setResults(mapped);
      setDiagnostics(res.diagnostics);
      setActiveRunId(res.run_id);
      setLastRunTimestamp(res.timestamp);
      setLockedAssignments(
        mapped
          .filter((m) => m.isLocked && m.assignedVolunteerId !== 'unassigned')
          .map((m) => ({ task_id: m.taskId, volunteer_id: m.assignedVolunteerId }))
      );

      const sessionRec = buildSessionRecord(
        res,
        vols,
        tsks,
        backendConnected ? 'synced' : 'local-db'
      );
      void saveSessionToLocalDb(sessionRec);
      setSessionHistory((prev) => {
        const filtered = prev.filter((s) => s.run_id !== sessionRec.run_id);
        return [sessionRec, ...filtered].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      });
      persistWorkspace(vols, tsks, scoringSettings, res.run_id);

      void fetchRunsApi().then((runs) => {
        if (runs.length > 0) setRunHistory(runs);
      });
    },
    [volunteers, tasks, scoringSettings, backendConnected, persistWorkspace]
  );

  const refreshFromBackend = useCallback(async () => {
    // 1. Hydrate immediately from browser IndexedDB local DB
    const [localSnap, localSessions] = await Promise.all([
      loadWorkspaceSnapshot(),
      listLocalSessions(),
    ]);

    if (localSessions.length > 0) {
      setSessionHistory(localSessions);
      setRunHistory(localSessions);
    }

    if (localSnap) {
      if (localSnap.volunteers.length > 0) setVolunteers(localSnap.volunteers);
      if (localSnap.tasks.length > 0) setTasks(localSnap.tasks);
      if (localSnap.settings) setScoringSettings(mergeScoringSettings(localSnap.settings));
      if (localSnap.active_run_id) {
        const activeSession = localSessions.find((s) => s.run_id === localSnap.active_run_id);
        if (activeSession) {
          const threshold = localSnap.settings?.matched_threshold ?? 75;
          const mapped = activeSession.response.allocations.map((a) =>
            mapToMatchResult(a, activeSession.tasks, activeSession.volunteers, threshold)
          );
          setResults(mapped);
          setDiagnostics(activeSession.response.diagnostics);
          setActiveRunId(activeSession.run_id);
          setLastRunTimestamp(activeSession.timestamp);
        }
      }
    }

    // 2. Sync with backend SQLite store if reachable
    const hydrated = await fetchBackendHydration();
    setBackendConnected(hydrated.connected);
    if (!hydrated.connected) {
      hydratedRef.current = true;
      return;
    }

    const mergedRemoteSettings = mergeScoringSettings(hydrated.settings);
    setScoringSettings(mergedRemoteSettings);
    setProviderStatus(hydrated.providerStatus);
    void fetchCallLogsApi().then((logs) => {
      if (logs.length > 0) setCallLogs(logs);
    });

    const activeVols =
      hydrated.volunteers.length > 0 ? hydrated.volunteers : (localSnap?.volunteers ?? []);
    const activeTasks = hydrated.tasks.length > 0 ? hydrated.tasks : (localSnap?.tasks ?? []);

    if (hydrated.volunteers.length > 0) setVolunteers(hydrated.volunteers);
    if (hydrated.tasks.length > 0) setTasks(hydrated.tasks);

    // Merge backend runs into local IndexedDB session history
    const localMap = new Map(localSessions.map((s) => [s.run_id, s]));
    const missingFromLocal = hydrated.runs.filter((r) => !localMap.has(r.run_id)).slice(0, 15);
    if (missingFromLocal.length > 0) {
      const fetchedDetails = await Promise.all(
        missingFromLocal.map((r) => fetchRunDetailApi(r.run_id))
      );
      for (const detail of fetchedDetails) {
        if (!detail) continue;
        const volsForRun = detail.volunteers.length > 0 ? detail.volunteers : activeVols;
        const tasksForRun = detail.tasks.length > 0 ? detail.tasks : activeTasks;
        const rec = buildSessionRecord(detail.response, volsForRun, tasksForRun, 'synced');
        localMap.set(rec.run_id, rec);
        void saveSessionToLocalDb(rec);
      }
    }

    const mergedSessions = Array.from(localMap.values()).sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp)
    );
    if (mergedSessions.length > 0) {
      setSessionHistory(mergedSessions);
    }
    if (hydrated.runs.length > 0) {
      setRunHistory(hydrated.runs);
    }

    if (hydrated.latestRun) {
      const mapped = hydrated.latestRun.allocations.map((a) =>
        mapToMatchResult(a, activeTasks, activeVols, hydrated.settings.matched_threshold)
      );
      setResults(mapped);
      setDiagnostics(hydrated.latestRun.diagnostics);
      setActiveRunId(hydrated.latestRun.run_id);
      setLastRunTimestamp(hydrated.latestRun.timestamp);
      setLockedAssignments(
        mapped
          .filter((m) => m.isLocked && m.assignedVolunteerId !== 'unassigned')
          .map((m) => ({ task_id: m.taskId, volunteer_id: m.assignedVolunteerId }))
      );
      persistWorkspace(activeVols, activeTasks, hydrated.settings, hydrated.latestRun.run_id);
    }
    hydratedRef.current = true;
  }, [persistWorkspace]);

  useEffect(() => {
    void refreshFromBackend();
  }, [refreshFromBackend]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    persistWorkspace(volunteers, tasks, scoringSettings, activeRunId);
  }, [volunteers, tasks, scoringSettings, activeRunId, persistWorkspace]);

  const loadSampleDataset = useCallback(async () => {
    const sampleVols = parseVolunteers(SAMPLE_VOLUNTEERS_CSV, 'sample-volunteers.csv');
    const sampleTasks = parseTasks(SAMPLE_TASKS_CSV, 'sample-tasks.csv');
    setVolunteers(sampleVols);
    setTasks(sampleTasks);
    setResults([]);
    setLockedAssignments([]);
    setDiagnostics(null);
    setActiveRunId(null);
    await Promise.all([syncVolunteersApi(sampleVols), syncTasksApi(sampleTasks)]);
    return { volunteers: sampleVols, tasks: sampleTasks };
  }, []);

  const loadSessionById = useCallback(
    async (runId: string): Promise<boolean> => {
      let record = sessionHistory.find((s) => s.run_id === runId) ?? (await getLocalSession(runId));
      if (!record && backendConnected) {
        const detail = await fetchRunDetailApi(runId);
        if (detail) {
          record = buildSessionRecord(detail.response, detail.volunteers, detail.tasks, 'synced');
          void saveSessionToLocalDb(record);
        }
      }
      if (!record) return false;

      const vols = record.volunteers.length > 0 ? record.volunteers : volunteers;
      const tsks = record.tasks.length > 0 ? record.tasks : tasks;
      setVolunteers(vols);
      setTasks(tsks);
      const mapped = record.response.allocations.map((a) =>
        mapToMatchResult(a, tsks, vols, scoringSettings.matched_threshold)
      );
      setResults(mapped);
      setDiagnostics(record.response.diagnostics);
      setActiveRunId(record.run_id);
      setLastRunTimestamp(record.timestamp);
      setLockedAssignments(
        mapped
          .filter((m) => m.isLocked && m.assignedVolunteerId !== 'unassigned')
          .map((m) => ({ task_id: m.taskId, volunteer_id: m.assignedVolunteerId }))
      );
      persistWorkspace(vols, tsks, scoringSettings, record.run_id);
      return true;
    },
    [sessionHistory, backendConnected, volunteers, tasks, scoringSettings, persistWorkspace]
  );

  const deleteSessionById = useCallback(
    async (runId: string) => {
      await deleteLocalSession(runId);
      setSessionHistory((prev) => prev.filter((s) => s.run_id !== runId));
      setRunHistory((prev) => prev.filter((r) => r.run_id !== runId));
      if (backendConnected) {
        await deleteRunApi(runId);
      }
    },
    [backendConnected]
  );

  const clearAllHistory = useCallback(async () => {
    const ids = sessionHistory.map((s) => s.run_id);
    await clearLocalSessions();
    setSessionHistory([]);
    setRunHistory([]);
    if (backendConnected) {
      await Promise.all(ids.map((id) => deleteRunApi(id)));
    }
  }, [sessionHistory, backendConnected]);

  const saveVolunteer = useCallback(async (v: VolunteerPayload) => {
    setVolunteers((prev) => {
      const idx = prev.findIndex((item) => item.id === v.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = v;
        return next;
      }
      return [...prev, v];
    });
    await upsertVolunteerApi(v);
  }, []);

  const removeVolunteer = useCallback(async (id: string) => {
    setVolunteers((prev) => prev.filter((v) => v.id !== id));
    setLockedAssignments((prev) => prev.filter((l) => l.volunteer_id !== id));
    await deleteVolunteerApi(id);
  }, []);

  const saveTask = useCallback(async (t: TaskPayload) => {
    setTasks((prev) => {
      const idx = prev.findIndex((item) => item.id === t.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = t;
        return next;
      }
      return [...prev, t];
    });
    await upsertTaskApi(t);
  }, []);

  const removeTask = useCallback(async (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setResults((prev) => prev.filter((r) => r.taskId !== id));
    setLockedAssignments((prev) => prev.filter((l) => l.task_id !== id));
    await deleteTaskApi(id);
  }, []);

  const manualAssignTask = useCallback(
    async (taskId: string, volunteerId: string, lock: boolean, reason?: string) => {
      const backendRes = await overrideAllocationApi(taskId, volunteerId, lock, reason);
      if (backendRes) {
        applyAllocationResponse(backendRes);
        return;
      }

      const vol = volunteers.find((v) => v.id === volunteerId);
      const task = tasks.find((t) => t.id === taskId);
      setResults((prev) => {
        const exists = prev.some((r) => r.taskId === taskId);
        const updatedItem: MatchResult = {
          id: `match-${taskId}`,
          taskId,
          taskName: task?.title ?? taskId,
          taskCategory: task?.category ?? task?.urgency_level ?? 'General',
          urgencyLevel: task?.urgency_level ?? 'Medium',
          assignedVolunteerId: volunteerId,
          assignedVolunteer:
            volunteerId === 'unassigned' ? 'Unassigned' : (vol?.name ?? volunteerId),
          volunteerSkills: vol?.skills ?? [],
          matchedSkills: [],
          missingSkills: [],
          skillMatchScore: volunteerId === 'unassigned' ? 0 : 85,
          confidenceScore: volunteerId === 'unassigned' ? 0 : 85,
          aiReasoning:
            reason ||
            (volunteerId === 'unassigned'
              ? 'Manually unassigned by coordinator.'
              : `Manually assigned to ${vol?.name ?? volunteerId}.`),
          isLocked: volunteerId !== 'unassigned' && lock,
          status: volunteerId === 'unassigned' ? 'unmatched' : lock ? 'confirmed' : 'matched',
        };
        if (!exists) return [...prev, updatedItem];
        return prev.map((r) => (r.taskId === taskId ? updatedItem : r));
      });

      setLockedAssignments((prev) => {
        const filtered = prev.filter((l) => l.task_id !== taskId);
        if (lock && volunteerId !== 'unassigned') {
          return [...filtered, { task_id: taskId, volunteer_id: volunteerId }];
        }
        return filtered;
      });
    },
    [volunteers, tasks, applyAllocationResponse]
  );

  const toggleLockForTask = useCallback(
    async (taskId: string) => {
      const current = results.find((r) => r.taskId === taskId);
      if (!current || current.assignedVolunteerId === 'unassigned') return;
      await manualAssignTask(
        taskId,
        current.assignedVolunteerId,
        !current.isLocked,
        !current.isLocked
          ? `Coordinator locked assignment to ${current.assignedVolunteer}.`
          : `Coordinator unlocked assignment for re-optimization.`
      );
    },
    [results, manualAssignTask]
  );

  const updateScoringSettings = useCallback(async (next: ScoringSettings) => {
    setScoringSettings(next);
    return await saveSettingsApi(next);
  }, []);

  const refreshCallLogs = useCallback(async () => {
    const logs = await fetchCallLogsApi();
    setCallLogs(logs);
  }, []);

  const dispatchPriorityCalls = useCallback(
    async (opts?: {
      disaster_severity?: DisasterSeverity;
      disaster_name?: string;
      include_partial?: boolean;
      task_ids?: string[];
    }): Promise<CallDispatchResponse | ApiError> => {
      setIsCalling(true);
      setCallingProgress(10);
      try {
        const res = await dispatchCallingAgentStream(
          {
            run_id: activeRunId,
            disaster_severity: opts?.disaster_severity ?? scoringSettings.disaster_severity,
            disaster_name: opts?.disaster_name ?? scoringSettings.disaster_name,
            include_partial: opts?.include_partial ?? true,
            task_ids: opts?.task_ids ?? null,
            use_ai_script: scoringSettings.use_llm_reasoning,
          },
          (evt) => {
            if (evt.type === 'stage') {
              setCallingProgress(evt.progress);
            } else if (evt.type === 'call') {
              setCallingProgress(evt.progress);
              setCallLogs((prev) => [
                evt.call,
                ...prev.filter((c) => c.call_id !== evt.call.call_id),
              ]);
            } else if (evt.type === 'complete') {
              setCallingProgress(100);
            }
          }
        );

        if (!('error' in res)) {
          await refreshCallLogs();
        }
        return res;
      } finally {
        setIsCalling(false);
      }
    },
    [activeRunId, scoringSettings, refreshCallLogs]
  );

  const acknowledgeCallById = useCallback(
    async (
      callId: string,
      decision: 'confirmed' | 'declined' | 'no-answer',
      dtmfDigit?: string
    ) => {
      const updated = await acknowledgeCallApi(callId, decision, dtmfDigit);
      if (updated) {
        setCallLogs((prev) => prev.map((c) => (c.call_id === callId ? updated : c)));
        if (decision === 'confirmed') {
          await manualAssignTask(
            updated.task_id,
            updated.volunteer_id,
            true,
            `Confirmed via emergency calling agent (DTMF ${updated.dtmf_response ?? '1'}).`
          );
        }
      }
    },
    [manualAssignTask]
  );

  const clearCallHistory = useCallback(async () => {
    await clearCallLogsApi();
    setCallLogs([]);
  }, []);

  return (
    <AllocationContext.Provider
      value={{
        results,
        diagnostics,
        activeRunId,
        lastRunTimestamp,
        runHistory,
        sessionHistory,
        volunteers,
        tasks,
        lockedAssignments,
        scoringSettings,
        providerStatus,
        backendConnected,
        isLoading,
        error,
        callLogs,
        isCalling,
        callingProgress,
        setResults,
        setVolunteers,
        setTasks,
        setLoading,
        setError,
        applyAllocationResponse,
        refreshFromBackend,
        loadSampleDataset,
        loadSessionById,
        deleteSessionById,
        clearAllHistory,
        saveVolunteer,
        removeVolunteer,
        saveTask,
        removeTask,
        manualAssignTask,
        toggleLockForTask,
        updateScoringSettings,
        dispatchPriorityCalls,
        acknowledgeCallById,
        clearCallHistory,
        refreshCallLogs,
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
