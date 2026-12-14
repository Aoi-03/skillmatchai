'use client';
import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import { useAllocation, mapToMatchResult } from '@/lib/AllocationContext';
import { buildAllocationCsv } from '@/lib/api';
import {
  History,
  Database,
  Eye,
  Trash2,
  Download,
  Search,
  CheckCircle2,
  Clock,
  Cpu,
} from 'lucide-react';
import { toast } from 'sonner';

export default function HistoryPage() {
  const router = useRouter();
  const {
    sessionHistory,
    activeRunId,
    backendConnected,
    scoringSettings,
    loadSessionById,
    deleteSessionById,
    clearAllHistory,
  } = useAllocation();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!search.trim()) return sessionHistory;
    const q = search.toLowerCase();
    return sessionHistory.filter(
      (s) =>
        s.campaign_name.toLowerCase().includes(q) ||
        s.run_id.toLowerCase().includes(q) ||
        s.reasoning_provider.toLowerCase().includes(q) ||
        s.embedding_provider.toLowerCase().includes(q)
    );
  }, [sessionHistory, search]);

  const totalMatches = sessionHistory.reduce((sum, s) => sum + s.matched_count, 0);
  const overallAvgConfidence =
    sessionHistory.length > 0
      ? (
          sessionHistory.reduce((sum, s) => sum + s.avg_confidence, 0) / sessionHistory.length
        ).toFixed(1)
      : '0.0';

  const handleRestore = async (runId: string) => {
    const ok = await loadSessionById(runId);
    if (ok) {
      toast.success('Session restored', { description: `Loaded run ${runId} onto Dashboard.` });
      router.push('/dashboard');
    } else {
      toast.error('Could not load session snapshot.');
    }
  };

  const handleExportSession = (runId: string) => {
    const session = sessionHistory.find((s) => s.run_id === runId);
    if (!session) return;
    const mapped = session.response.allocations.map((a) =>
      mapToMatchResult(a, session.tasks, session.volunteers, scoringSettings.matched_threshold)
    );
    const csv = buildAllocationCsv(mapped);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skillmatch-${session.run_id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Session exported', { description: `${mapped.length} rows downloaded.` });
  };

  return (
    <AppLayout>
      <div className="min-h-screen px-6 py-6 xl:px-8 2xl:px-10 max-w-screen-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <History size={16} className="text-emerald-400" />
              <span
                className="text-xs font-mono font-medium uppercase tracking-widest"
                style={{ color: 'hsl(160 84% 39%)' }}
              >
                Local DB &amp; Run Snapshots
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-white tracking-tight">Session History</h1>
            <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
              Every optimization session stored in browser IndexedDB
              {backendConnected ? ' + backend SQLite' : ' (offline local persistence)'}
            </p>
          </div>
          {sessionHistory.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await clearAllHistory();
                toast.info('Session history cleared');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-500/30 transition-colors"
            >
              <Trash2 size={13} />
              Clear History
            </button>
          )}
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div
            className="rounded-xl p-5"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          >
            <p className="text-xs uppercase tracking-widest text-slate-400 mb-2">Saved Sessions</p>
            <p className="text-3xl font-bold text-white tabular-nums">{sessionHistory.length}</p>
            <p className="text-xs text-emerald-400 mt-1 flex items-center gap-1">
              <Database size={12} />
              IndexedDB {backendConnected ? '+ SQLite Synced' : 'Local Only'}
            </p>
          </div>
          <div
            className="rounded-xl p-5"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          >
            <p className="text-xs uppercase tracking-widest text-slate-400 mb-2">
              Cumulative Matches
            </p>
            <p className="text-3xl font-bold text-white tabular-nums">{totalMatches}</p>
            <p className="text-xs text-slate-400 mt-1">Across all stored optimization runs</p>
          </div>
          <div
            className="rounded-xl p-5"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          >
            <p className="text-xs uppercase tracking-widest text-slate-400 mb-2">
              Mean Session Confidence
            </p>
            <p className="text-3xl font-bold text-white tabular-nums">{overallAvgConfidence}%</p>
            <p className="text-xs text-slate-400 mt-1">Calibrated solver + skill score</p>
          </div>
        </div>

        {/* History Table */}
        <div
          className="rounded-xl"
          style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
            style={{ borderColor: 'hsl(217 25% 18%)' }}
          >
            <div>
              <h2 className="text-sm font-semibold text-white">Recorded Sessions</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {filtered.length} of {sessionHistory.length} sessions shown
              </p>
            </div>
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Search campaign, run ID, provider..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none w-64 bg-navy-950 border border-slate-700 text-slate-200"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(217 25% 18%)' }}>
                  {[
                    'Session / Timestamp',
                    'Campaign',
                    'Roster × Tasks',
                    'Matched',
                    'Avg Confidence',
                    'Providers',
                    'Latency',
                    'Actions',
                  ].map((col) => (
                    <th
                      key={col}
                      className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-12 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <History size={24} className="text-slate-600" />
                        <p className="text-sm font-medium text-slate-400">
                          No optimization sessions recorded yet
                        </p>
                        <p className="text-xs text-slate-500">
                          Run the Matchmaking Engine on the Dashboard to record a persistent session
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((s, idx) => {
                    const isActive = activeRunId === s.run_id;
                    return (
                      <tr
                        key={s.run_id}
                        className="hover:bg-white/[0.02] transition-colors"
                        style={{
                          borderBottom:
                            idx < filtered.length - 1 ? '1px solid hsl(217 25% 16%)' : 'none',
                          background: isActive ? 'hsl(160 84% 39% / 0.04)' : undefined,
                        }}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-white">{s.run_id}</span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30">
                                <CheckCircle2 size={10} />
                                Active
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Clock size={10} />
                            {new Date(s.timestamp).toLocaleString()}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-200">
                          {s.campaign_name}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono text-slate-300">
                          {s.volunteer_count} vols × {s.task_count} tasks
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono">
                          <span className="text-emerald-400 font-semibold">{s.matched_count}</span>
                          {s.unmatched_count > 0 && (
                            <span className="text-amber-400 ml-1">({s.unmatched_count} open)</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono font-semibold text-emerald-400">
                          {s.avg_confidence}%
                        </td>
                        <td className="px-5 py-3.5 text-[11px] font-mono text-slate-400">
                          <div className="flex items-center gap-1 text-slate-300">
                            <Cpu size={11} className="text-emerald-400" />
                            <span>{s.reasoning_provider}</span>
                          </div>
                          <span className="text-slate-500">{s.embedding_provider}</span>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono text-slate-300">
                          {s.elapsed_ms}ms
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRestore(s.run_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition-colors"
                              title="View & restore this session on Dashboard"
                            >
                              <Eye size={12} />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportSession(s.run_id)}
                              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 transition-colors"
                              title="Export session CSV"
                              aria-label={`Export ${s.run_id}`}
                            >
                              <Download size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteSessionById(s.run_id);
                                toast.info('Session removed', { description: s.run_id });
                              }}
                              className="p-1.5 rounded-lg hover:bg-red-950/60 text-red-400 transition-colors"
                              title="Delete session"
                              aria-label={`Delete ${s.run_id}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
