import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearLocalSessions,
  deleteLocalSession,
  getLocalSession,
  listLocalSessions,
  loadWorkspaceSnapshot,
  saveSessionToLocalDb,
  saveWorkspaceSnapshot,
} from '../localDb';

function createStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

describe('localDb session and workspace persistence', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mockStorage = createStorageMock();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockStorage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('saves, lists, retrieves, and deletes session snapshots', async () => {
    await saveSessionToLocalDb({
      run_id: 'run-1',
      timestamp: '2026-12-14T10:00:00Z',
      campaign_name: 'Winter Drive',
      volunteer_count: 1,
      task_count: 1,
      matched_count: 1,
      unmatched_count: 0,
      avg_confidence: 92,
      embedding_provider: 'local-semantic-projection-768',
      reasoning_provider: 'deterministic-skill-analysis',
      elapsed_ms: 14,
      volunteers: [{ id: 'v1', name: 'Jane', skills: ['Python'], availability: 'available' }],
      tasks: [{ id: 't1', title: 'Workshop', required_skills: ['Python'], urgency_level: 'High' }],
      response: {
        run_id: 'run-1',
        timestamp: '2026-12-14T10:00:00Z',
        campaign_name: 'Winter Drive',
        allocations: [
          {
            task_id: 't1',
            volunteer_id: 'v1',
            confidence_score: 92,
            allocation_reasoning: 'Matched via Python.',
          },
        ],
        diagnostics: {
          embedding_provider: 'local-semantic-projection-768',
          embedding_dim: 768,
          solver: 'scipy.optimize.linear_sum_assignment',
          reasoning_provider: 'deterministic-skill-analysis',
          matrix_shape: [1, 1],
          matched_count: 1,
          unmatched_count: 0,
          avg_confidence: 92,
          elapsed_ms: 14,
        },
      },
      source: 'local-db',
    });

    const list = await listLocalSessions();
    expect(list).toHaveLength(1);
    expect(list[0].run_id).toBe('run-1');

    const loaded = await getLocalSession('run-1');
    expect(loaded?.volunteers[0].name).toBe('Jane');

    await deleteLocalSession('run-1');
    expect(await listLocalSessions()).toHaveLength(0);

    await saveSessionToLocalDb({ ...list[0], run_id: 'run-2' });
    await clearLocalSessions();
    expect(await listLocalSessions()).toHaveLength(0);
  });

  it('persists and restores current workspace snapshot', async () => {
    await saveWorkspaceSnapshot({
      key: 'current',
      volunteers: [{ id: 'v1', name: 'Alice', skills: ['Medical'], availability: 'available' }],
      tasks: [
        { id: 't1', title: 'Clinic', required_skills: ['Medical'], urgency_level: 'Critical' },
      ],
      active_run_id: 'run-1',
      updated_at: '2026-12-14T10:05:00Z',
    });

    const snap = await loadWorkspaceSnapshot();
    expect(snap?.volunteers[0].name).toBe('Alice');
    expect(snap?.tasks[0].title).toBe('Clinic');
    expect(snap?.active_run_id).toBe('run-1');
  });
});
