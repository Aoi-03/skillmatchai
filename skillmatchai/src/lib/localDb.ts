import type { AllocationResponse, ScoringSettings, TaskPayload, VolunteerPayload } from './api';

export interface SessionRecord {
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
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  response: AllocationResponse;
  source: 'local-db' | 'synced';
}

export interface WorkspaceSnapshot {
  key: 'current';
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  settings?: ScoringSettings;
  active_run_id?: string | null;
  updated_at: string;
}

const DB_NAME = 'skillmatch_local_db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const WORKSPACE_STORE = 'workspace';
const LS_SESSIONS_KEY = 'skillmatch_local_sessions_v1';
const LS_WORKSPACE_KEY = 'skillmatch_local_workspace_v1';

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        const store = db.createObjectStore(SESSIONS_STORE, { keyPath: 'run_id' });
        store.createIndex('by_timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(WORKSPACE_STORE)) {
        db.createObjectStore(WORKSPACE_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readLocalStorageSessions(): SessionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SessionRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStorageSessions(sessions: SessionRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore quota errors
  }
}

export async function saveSessionToLocalDb(session: SessionRecord): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    const existing = readLocalStorageSessions().filter((s) => s.run_id !== session.run_id);
    writeLocalStorageSessions([session, ...existing]);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readwrite');
      tx.objectStore(SESSIONS_STORE).put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    const existing = readLocalStorageSessions().filter((s) => s.run_id !== session.run_id);
    writeLocalStorageSessions([session, ...existing]);
  }
}

export async function listLocalSessions(): Promise<SessionRecord[]> {
  if (typeof window === 'undefined') return [];
  if (!hasIndexedDb()) {
    return readLocalStorageSessions().sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
  try {
    const db = await openDb();
    const records = await new Promise<SessionRecord[]>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readonly');
      const req = tx.objectStore(SESSIONS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as SessionRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch {
    return readLocalStorageSessions().sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
}

export async function getLocalSession(runId: string): Promise<SessionRecord | null> {
  if (typeof window === 'undefined') return null;
  if (!hasIndexedDb()) {
    return readLocalStorageSessions().find((s) => s.run_id === runId) ?? null;
  }
  try {
    const db = await openDb();
    const record = await new Promise<SessionRecord | null>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readonly');
      const req = tx.objectStore(SESSIONS_STORE).get(runId);
      req.onsuccess = () => resolve((req.result as SessionRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return readLocalStorageSessions().find((s) => s.run_id === runId) ?? null;
  }
}

export async function deleteLocalSession(runId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    writeLocalStorageSessions(readLocalStorageSessions().filter((s) => s.run_id !== runId));
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readwrite');
      tx.objectStore(SESSIONS_STORE).delete(runId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    writeLocalStorageSessions(readLocalStorageSessions().filter((s) => s.run_id !== runId));
  }
}

export async function clearLocalSessions(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    writeLocalStorageSessions([]);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readwrite');
      tx.objectStore(SESSIONS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    writeLocalStorageSessions([]);
  }
}

export async function saveWorkspaceSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!hasIndexedDb()) {
    try {
      window.localStorage.setItem(LS_WORKSPACE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage error
    }
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WORKSPACE_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      window.localStorage.setItem(LS_WORKSPACE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage error
    }
  }
}

export async function loadWorkspaceSnapshot(): Promise<WorkspaceSnapshot | null> {
  if (typeof window === 'undefined') return null;
  if (!hasIndexedDb()) {
    try {
      const raw = window.localStorage.getItem(LS_WORKSPACE_KEY);
      return raw ? (JSON.parse(raw) as WorkspaceSnapshot) : null;
    } catch {
      return null;
    }
  }
  try {
    const db = await openDb();
    const record = await new Promise<WorkspaceSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(WORKSPACE_STORE, 'readonly');
      const req = tx.objectStore(WORKSPACE_STORE).get('current');
      req.onsuccess = () => resolve((req.result as WorkspaceSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}
