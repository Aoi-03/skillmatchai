'use client';
import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Info,
  Lock,
  Unlock,
  UserCog,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { MatchResult, buildAllocationCsv } from '@/lib/api';

type SortDir = 'asc' | 'desc' | null;

function ConfidenceBar({ score, threshold }: { score: number; threshold: number }) {
  const color =
    score >= threshold ? '#10b981' : score >= 60 ? '#f59e0b' : score === 0 ? '#374151' : '#ef4444';
  const label =
    score === 0 ? 'Unmatched' : score >= threshold ? 'Matched' : score >= 60 ? 'Moderate' : 'Low';

  return (
    <div className="flex items-center gap-2 min-w-[140px]">
      <div className="flex-1 h-1.5 rounded-full" style={{ background: 'hsl(217 25% 18%)' }}>
        <div
          className="h-1.5 rounded-full transition-all duration-500"
          style={{ width: `${score}%`, background: color }}
        />
      </div>
      <span
        className="text-xs font-mono font-semibold tabular-nums w-8 text-right"
        style={{ color }}
      >
        {score > 0 ? `${score}%` : '—'}
      </span>
      <span
        className="text-xs px-1.5 py-0.5 rounded font-medium"
        style={{ background: `${color}18`, color, minWidth: '64px', textAlign: 'center' }}
      >
        {label}
      </span>
    </div>
  );
}

function ReasoningCell({ row }: { row: MatchResult }) {
  const [expanded, setExpanded] = useState(false);
  const text = row.aiReasoning;
  const truncated = text.length > 90 && !expanded;
  return (
    <div className="max-w-xs">
      <p className="text-xs leading-relaxed" style={{ color: 'hsl(215 20% 65%)' }}>
        {truncated ? text.slice(0, 90) + '…' : text}
      </p>
      {text.length > 90 && (
        <button
          type="button"
          onClick={() => setExpanded((p) => !p)}
          className="text-xs mt-0.5 hover:underline"
          style={{ color: 'hsl(160 84% 39%)' }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
      {(row.matchedSkills.length > 0 || row.missingSkills.length > 0) && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {row.matchedSkills.map((s) => (
            <span
              key={`${row.id}-hit-${s}`}
              className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-400 border border-emerald-500/20"
            >
              ✓ {s}
            </span>
          ))}
          {row.missingSkills.map((s) => (
            <span
              key={`${row.id}-miss-${s}`}
              className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-500/20"
            >
              Gap: {s}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const CATEGORY_COLORS: Record<string, string> = {
  Healthcare: '#0ea5e9',
  Legal: '#a855f7',
  Education: '#f59e0b',
  Emergency: '#ef4444',
  Finance: '#10b981',
  Environment: '#22c55e',
  'Social Services': '#ec4899',
  Community: '#f97316',
  Administration: '#94a3b8',
  Critical: '#ef4444',
  High: '#f59e0b',
  Medium: '#60a5fa',
  Low: '#94a3b8',
};

function exportToCSV(data: MatchResult[]) {
  const csv = buildAllocationCsv(data);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `skillmatch-schedule-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ResultsSection() {
  const {
    results,
    volunteers,
    diagnostics,
    lastRunTimestamp,
    scoringSettings,
    manualAssignTask,
    toggleLockForTask,
  } = useAllocation();

  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    let source = [...results];
    if (search.trim()) {
      const q = search.toLowerCase();
      source = source.filter(
        (r) =>
          r.assignedVolunteer.toLowerCase().includes(q) ||
          r.taskName.toLowerCase().includes(q) ||
          r.taskCategory.toLowerCase().includes(q)
      );
    }
    if (sortDir) {
      source.sort((a, b) =>
        sortDir === 'desc'
          ? b.confidenceScore - a.confidenceScore
          : a.confidenceScore - b.confidenceScore
      );
    }
    return source;
  }, [search, sortDir, results]);

  const handleSort = () => {
    setSortDir((prev) => (prev === 'desc' ? 'asc' : prev === 'asc' ? null : 'desc'));
  };

  const handleExport = () => {
    if (filtered.length === 0) return;
    exportToCSV(filtered);
    toast.success('Schedule exported', {
      description: `${filtered.length} allocations downloaded as CSV`,
    });
  };

  const SortIcon =
    sortDir === 'desc' ? ChevronDown : sortDir === 'asc' ? ChevronUp : ChevronsUpDown;

  const formattedUpdated = lastRunTimestamp
    ? new Date(lastRunTimestamp).toLocaleString()
    : 'Awaiting first optimization run';

  return (
    <div
      className="rounded-xl mb-8"
      style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
    >
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
        style={{ borderColor: 'hsl(217 25% 18%)' }}
      >
        <div>
          <h2 className="text-sm font-semibold text-white">Allocation Results</h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
            {filtered.length} of {results.length} matches shown
            {diagnostics && (
              <span className="ml-2 text-emerald-400 font-medium">
                · {diagnostics.solver} ({diagnostics.embedding_dim}-dim)
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'hsl(215 20% 50%)' }}
            />
            <input
              type="text"
              placeholder="Search volunteer, task, category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none transition-colors w-56"
              style={{
                background: 'hsl(222 47% 8%)',
                border: '1px solid hsl(217 25% 22%)',
                color: 'hsl(210 40% 95%)',
              }}
            />
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
            style={{
              background: 'hsl(160 84% 39% / 0.15)',
              border: '1px solid hsl(160 84% 39% / 0.3)',
              color: 'hsl(160 84% 39%)',
            }}
          >
            <Download size={13} />
            Export Schedule
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr style={{ borderBottom: '1px solid hsl(217 25% 18%)' }}>
              {[
                { key: 'th-task', label: 'Task Name', sortable: false },
                { key: 'th-category', label: 'Category', sortable: false },
                { key: 'th-volunteer', label: 'Assigned Volunteer', sortable: false },
                { key: 'th-confidence', label: 'Confidence Score', sortable: true },
                { key: 'th-reasoning', label: 'AI Reasoning & Skill Coverage', sortable: false },
                { key: 'th-actions', label: 'Coordinator', sortable: false },
              ].map((col) => (
                <th
                  key={col.key}
                  className="text-left px-5 py-3"
                  style={{
                    color: 'hsl(215 20% 50%)',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={handleSort}
                      className="flex items-center gap-1 hover:text-white transition-colors"
                    >
                      {col.label}
                      <SortIcon size={12} className={sortDir ? 'text-emerald-400' : ''} />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Search size={24} style={{ color: 'hsl(215 20% 35%)' }} />
                    <p className="text-sm font-medium" style={{ color: 'hsl(215 20% 50%)' }}>
                      {results.length === 0 ? 'No optimization results yet' : 'No matches found'}
                    </p>
                    <p className="text-xs" style={{ color: 'hsl(215 20% 35%)' }}>
                      {results.length === 0
                        ? 'Upload CSV/JSON files or load the sample dataset above and run the engine'
                        : 'Try a different volunteer name or task keyword'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((row, i) => (
                <tr
                  key={row.id}
                  className="group transition-colors hover:bg-white/[0.02]"
                  style={{
                    borderBottom: i < filtered.length - 1 ? '1px solid hsl(217 25% 16%)' : 'none',
                    background: row.status === 'unmatched' ? 'hsl(0 72% 51% / 0.04)' : undefined,
                  }}
                >
                  <td className="px-5 py-3.5">
                    <span className="text-sm font-medium text-slate-200">{row.taskName}</span>
                    <p className="text-[11px] text-slate-500 font-mono">{row.urgencyLevel}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className="text-xs font-semibold px-2 py-0.5 rounded-full"
                      style={{
                        background: `${CATEGORY_COLORS[row.taskCategory] ?? '#94a3b8'}18`,
                        color: CATEGORY_COLORS[row.taskCategory] ?? '#94a3b8',
                        border: `1px solid ${CATEGORY_COLORS[row.taskCategory] ?? '#94a3b8'}30`,
                      }}
                    >
                      {row.taskCategory}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    {editingTaskId === row.taskId ? (
                      <select
                        aria-label={`Assign volunteer for ${row.taskName}`}
                        value={row.assignedVolunteerId}
                        onChange={async (e) => {
                          const nextVolId = e.target.value;
                          setEditingTaskId(null);
                          await manualAssignTask(row.taskId, nextVolId, nextVolId !== 'unassigned');
                          toast.success('Assignment updated', {
                            description: `Updated "${row.taskName}" assignment.`,
                          });
                        }}
                        onBlur={() => setEditingTaskId(null)}
                        autoFocus
                        className="text-xs rounded-lg px-2.5 py-1.5 outline-none"
                        style={{
                          background: 'hsl(222 47% 8%)',
                          border: '1px solid hsl(160 84% 39% / 0.5)',
                          color: '#fff',
                        }}
                      >
                        <option value="unassigned">Unassigned</option>
                        {volunteers.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.availability})
                          </option>
                        ))}
                      </select>
                    ) : row.status === 'unmatched' ? (
                      <span
                        className="flex items-center gap-1.5 text-xs font-medium"
                        style={{ color: 'hsl(0 72% 60%)' }}
                      >
                        <Info size={12} />
                        Unassigned
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm text-slate-300 font-medium">
                          {row.assignedVolunteer}
                        </span>
                        {row.isLocked && (
                          <span title="Locked for re-optimization">
                            <Lock size={12} className="text-sky-400" />
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <ConfidenceBar
                      score={row.confidenceScore}
                      threshold={scoringSettings.matched_threshold}
                    />
                  </td>
                  <td className="px-5 py-3.5">
                    <ReasoningCell row={row} />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(row.taskId)}
                        className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                        title="Override assigned volunteer"
                        aria-label={`Override volunteer for ${row.taskName}`}
                      >
                        <UserCog size={14} />
                      </button>
                      {row.assignedVolunteerId !== 'unassigned' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleLockForTask(row.taskId);
                            toast.info(
                              row.isLocked
                                ? `Unlocked "${row.taskName}"`
                                : `Locked "${row.taskName}"`
                            );
                          }}
                          className={`p-1.5 rounded-lg transition-colors ${
                            row.isLocked
                              ? 'bg-sky-950 text-sky-400 hover:bg-sky-900'
                              : 'hover:bg-slate-700 text-slate-400 hover:text-white'
                          }`}
                          title={
                            row.isLocked
                              ? 'Unlock assignment'
                              : 'Lock assignment for next optimization run'
                          }
                          aria-label={`Toggle lock for ${row.taskName}`}
                        >
                          {row.isLocked ? <Lock size={14} /> : <Unlock size={14} />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div
        className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-t"
        style={{ borderColor: 'hsl(217 25% 18%)' }}
      >
        <p className="text-xs" style={{ color: 'hsl(215 20% 45%)' }}>
          Showing {filtered.length} allocations · {formattedUpdated}
        </p>
        <div className="flex items-center gap-3 text-xs" style={{ color: 'hsl(215 20% 50%)' }}>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Matched ≥{scoringSettings.matched_threshold}%</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-amber-500" />
            <span>Moderate 60–{scoringSettings.matched_threshold - 1}%</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-red-500" />
            <span>Low &lt;60%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
