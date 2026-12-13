'use client';
import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  AlertTriangle,
  ThumbsUp,
  ThumbsDown,
  RefreshCw,
  MessageSquare,
  MapPin,
  ShieldCheck,
  Users,
  Copy,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { buildWhatsAppDispatch, MatchResult } from '@/lib/mockData';
import { downloadTextFile } from '@/lib/api';

type SortDir = 'asc' | 'desc' | null;

const URGENCY_COLORS: Record<string, string> = {
  Critical: '#ef4444',
  High: '#f59e0b',
  Medium: '#0ea5e9',
  Low: '#94a3b8',
};

function ConfidenceBar({ score }: { score: number }) {
  const color =
    score >= 85 ? '#10b981' : score >= 70 ? '#f59e0b' : score === 0 ? '#64748b' : '#ef4444';
  const label = score === 0 ? 'Unmatched' : score >= 85 ? 'High' : score >= 70 ? 'Moderate' : 'Low';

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
  const truncated = text.length > 85 && !expanded;
  const hasBreakdown = Object.keys(row.scoreBreakdown).length > 0;

  return (
    <div className="max-w-sm">
      <p className="text-xs leading-relaxed" style={{ color: 'hsl(215 20% 68%)' }}>
        {truncated ? text.slice(0, 85) + '…' : text}
      </p>
      {expanded && hasBreakdown && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {Object.entries(row.scoreBreakdown).map(([k, v]) => (
            <span
              key={k}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded"
              style={{ background: 'hsl(222 47% 8%)', color: 'hsl(215 20% 65%)' }}
            >
              {k}: {v}
            </span>
          ))}
        </div>
      )}
      {(text.length > 85 || hasBreakdown) && (
        <button
          onClick={() => setExpanded((p) => !p)}
          className="text-xs mt-0.5 hover:underline"
          style={{ color: 'hsl(160 84% 39%)' }}
        >
          {expanded ? 'Hide details' : 'Score & details'}
        </button>
      )}
    </div>
  );
}

function exportToCSV(data: MatchResult[]) {
  const headers = [
    'Task Name',
    'Urgency',
    'Location',
    'Assigned Volunteer(s)',
    'Headcount',
    'Zone Match',
    'Certification Status',
    'Confidence Score',
    'Status',
    'Backup #1',
    'AI Reasoning',
  ];
  const rows = data.map((r) => {
    const teamStr =
      r.teamMembers.length > 0
        ? r.teamMembers.map((m) => m.volunteer_name).join(' | ')
        : r.assignedVolunteer;
    const filled =
      r.teamMembers.length > 0 ? r.teamMembers.length : r.status === 'unmatched' ? 0 : 1;
    const backup1 = r.backupCandidates[0]
      ? `${r.backupCandidates[0].volunteer_name} (${r.backupCandidates[0].confidence_score}%)`
      : 'None';
    return [
      `"${r.taskName}"`,
      r.urgencyLevel,
      `"${r.taskLocation}"`,
      `"${teamStr}"`,
      `${filled}/${r.volunteersNeeded}`,
      `"${r.zoneMatch}"`,
      `"${r.certificationStatus}"`,
      r.confidenceScore,
      r.status,
      `"${backup1}"`,
      `"${r.aiReasoning.replace(/"/g, "'")}"`,
    ];
  });
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(csv, `skillmatch-dispatch-${new Date().toISOString().slice(0, 10)}.csv`);
}

export default function ResultsSection() {
  const { results, shortageAlerts, lastRunAt, dispatchLang, recordFeedback, promoteBackup } =
    useAllocation();

  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [dispatchModalRow, setDispatchModalRow] = useState<MatchResult | null>(null);
  const [rejectModalRow, setRejectModalRow] = useState<MatchResult | null>(null);
  const [rejectReason, setRejectReason] = useState('Too far from zone');

  const filtered = useMemo(() => {
    let source = [...results];
    if (search.trim()) {
      const q = search.toLowerCase();
      source = source.filter(
        (r) =>
          r.assignedVolunteer.toLowerCase().includes(q) ||
          r.taskName.toLowerCase().includes(q) ||
          r.taskLocation.toLowerCase().includes(q) ||
          r.teamMembers.some((m) => m.volunteer_name.toLowerCase().includes(q))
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
    if (filtered.length === 0) {
      toast.info('Run the optimization engine first to export allocations.');
      return;
    }
    exportToCSV(filtered);
    toast.success('Dispatch schedule exported', {
      description: `${filtered.length} task allocations downloaded as CSV`,
    });
  };

  const SortIcon =
    sortDir === 'desc' ? ChevronDown : sortDir === 'asc' ? ChevronUp : ChevronsUpDown;
  const formattedUpdated = lastRunAt
    ? new Date(lastRunAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : 'Not yet generated';

  return (
    <>
      {/* Critical Shortage Alerts Banner */}
      {shortageAlerts.length > 0 && (
        <div
          className="rounded-xl p-4 mb-5"
          style={{ background: 'hsl(0 72% 51% / 0.08)', border: '1px solid hsl(0 72% 51% / 0.35)' }}
        >
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={16} className="text-red-400 shrink-0" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-red-300">
              Critical Skill &amp; Staffing Gaps ({shortageAlerts.length})
            </h3>
          </div>
          <ul className="space-y-1 text-xs text-red-200/90">
            {shortageAlerts.map((al) => (
              <li key={al.task_id} className="flex items-start gap-2">
                <span className="text-red-400">•</span>
                <span>{al.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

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
            <h2 className="text-sm font-semibold text-white">
              Allocation Results &amp; Field Dispatch
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
              {filtered.length} of {results.length} allocations shown
              {results.length > 0 && (
                <span className="ml-2 text-emerald-400 font-medium">· Constraint-verified</span>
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
                placeholder="Search task, volunteer, zone..."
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
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 hover:bg-emerald-700 hover:text-white active:scale-95"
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
                <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Task &amp; Zone
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Urgency
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Assigned Team &amp; Backup
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <button
                    onClick={handleSort}
                    className="flex items-center gap-1 hover:text-white transition-colors"
                  >
                    Confidence
                    <SortIcon size={12} className={sortDir ? 'text-emerald-400' : ''} />
                  </button>
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Explainable Reasoning
                </th>
                <th className="text-right px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Dispatch &amp; Feedback
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Search size={24} style={{ color: 'hsl(215 20% 35%)' }} />
                      <p className="text-sm font-medium" style={{ color: 'hsl(215 20% 50%)' }}>
                        {results.length === 0 ? 'No optimization run yet' : 'No matches found'}
                      </p>
                      <p className="text-xs" style={{ color: 'hsl(215 20% 40%)' }}>
                        {results.length === 0
                          ? 'Click "Load Hooghly Flood Sample" above and run the engine.'
                          : 'Try a different volunteer name, task, or zone keyword.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((row, i) => {
                  const urgColor = URGENCY_COLORS[row.urgencyLevel] ?? '#94a3b8';
                  const filled =
                    row.teamMembers.length > 0
                      ? row.teamMembers.length
                      : row.status === 'unmatched'
                        ? 0
                        : 1;
                  const topBackup = row.backupCandidates[0];

                  return (
                    <tr
                      key={row.id}
                      className="group transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom:
                          i < filtered.length - 1 ? '1px solid hsl(217 25% 16%)' : 'none',
                        background:
                          row.status === 'unmatched' ? 'hsl(0 72% 51% / 0.05)' : undefined,
                      }}
                    >
                      <td className="px-5 py-3.5 align-top">
                        <p className="text-sm font-medium text-slate-100">{row.taskName}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} className="text-emerald-400" />
                            {row.taskLocation}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span>{row.zoneMatch}</span>
                          {row.distanceKm !== null && row.distanceKm > 0 && (
                            <span className="font-mono text-[11px] text-slate-500">
                              ({row.distanceKm} km)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <span
                          className="text-xs font-semibold px-2.5 py-0.5 rounded-full inline-block"
                          style={{
                            background: `${urgColor}18`,
                            color: urgColor,
                            border: `1px solid ${urgColor}30`,
                          }}
                        >
                          {row.urgencyLevel}
                        </span>
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">
                          <ShieldCheck
                            size={11}
                            className={
                              row.certificationStatus === 'Verified'
                                ? 'text-emerald-400'
                                : 'text-slate-500'
                            }
                          />
                          <span>{row.certificationStatus}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        {row.status === 'unmatched' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400">
                            <AlertTriangle size={12} />
                            Unassigned (0/{row.volunteersNeeded})
                          </span>
                        ) : (
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm text-slate-200 font-medium">
                                {row.teamMembers.length > 0
                                  ? row.teamMembers.map((m) => m.volunteer_name).join(', ')
                                  : row.assignedVolunteer}
                              </span>
                              <span
                                className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded font-mono"
                                style={{
                                  background:
                                    filled < row.volunteersNeeded
                                      ? 'hsl(38 92% 50% / 0.15)'
                                      : 'hsl(160 84% 39% / 0.12)',
                                  color: filled < row.volunteersNeeded ? '#fbbf24' : '#34d399',
                                }}
                              >
                                <Users size={10} />
                                {filled}/{row.volunteersNeeded}
                              </span>
                            </div>
                            {topBackup && (
                              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                                <span>
                                  Backup:{' '}
                                  <strong className="text-slate-300">
                                    {topBackup.volunteer_name}
                                  </strong>{' '}
                                  ({topBackup.confidence_score}%)
                                </span>
                                <button
                                  onClick={() => {
                                    promoteBackup(row.taskId, topBackup.volunteer_id);
                                    toast.success(
                                      `Swapped to backup: ${topBackup.volunteer_name}`,
                                      {
                                        description: `${row.assignedVolunteer} marked no-show and logged for future runs.`,
                                      }
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/30 hover:bg-amber-900/60"
                                  title="Mark lead volunteer no-show and auto-promote backup"
                                >
                                  <RefreshCw size={10} />
                                  Swap
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <ConfidenceBar score={row.confidenceScore} />
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <ReasoningCell row={row} />
                      </td>

                      <td className="px-5 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {row.status !== 'unmatched' && (
                            <>
                              <button
                                onClick={() => setDispatchModalRow(row)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-emerald-950/70 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-900/70"
                                title="Preview bilingual WhatsApp/SMS dispatch message"
                              >
                                <MessageSquare size={12} />
                                Dispatch
                              </button>
                              <button
                                onClick={() => {
                                  recordFeedback(
                                    row.taskId,
                                    row.assignedVolunteerId,
                                    'confirmed',
                                    'Coordinator confirmed'
                                  );
                                  toast.success('Match confirmed', {
                                    description: 'Preference saved for next optimization run.',
                                  });
                                }}
                                className={`p-1.5 rounded border transition-colors ${
                                  row.feedbackDecision === 'confirmed'
                                    ? 'bg-emerald-600 text-white border-emerald-500'
                                    : 'border-slate-700 text-slate-400 hover:text-emerald-400'
                                }`}
                                title="Confirm match (positive feedback)"
                              >
                                <ThumbsUp size={12} />
                              </button>
                              <button
                                onClick={() => setRejectModalRow(row)}
                                className={`p-1.5 rounded border transition-colors ${
                                  row.feedbackDecision === 'rejected'
                                    ? 'bg-red-600 text-white border-red-500'
                                    : 'border-slate-700 text-slate-400 hover:text-red-400'
                                }`}
                                title="Reject match with reason"
                              >
                                <ThumbsDown size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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
            Showing {filtered.length} allocations · Last updated: {formattedUpdated}
          </p>
          <div className="flex items-center gap-3 text-xs" style={{ color: 'hsl(215 20% 50%)' }}>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>High ≥85%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Moderate 70–84%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-red-500" />
              <span>Low &lt;70%</span>
            </div>
          </div>
        </div>
      </div>

      {/* WhatsApp / SMS Dispatch Drawer Modal */}
      {dispatchModalRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-xl p-5 shadow-2xl"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 22%)' }}
          >
            <div
              className="flex items-center justify-between mb-3 pb-2 border-b"
              style={{ borderColor: 'hsl(217 25% 18%)' }}
            >
              <h3 className="text-sm font-semibold text-white">
                Field Dispatch Alert ({dispatchLang.toUpperCase()})
              </h3>
              <button
                onClick={() => setDispatchModalRow(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <pre
              className="whitespace-pre-wrap text-xs p-3 rounded-lg font-sans leading-relaxed text-slate-200 mb-4"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 18%)' }}
            >
              {buildWhatsAppDispatch(dispatchModalRow, dispatchLang)}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(
                    buildWhatsAppDispatch(dispatchModalRow, dispatchLang)
                  );
                  toast.success('Dispatch message copied to clipboard');
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <Copy size={13} />
                Copy WhatsApp / SMS Text
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Feedback Modal */}
      {rejectModalRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div
            className="w-full max-w-sm rounded-xl p-5 shadow-2xl"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 22%)' }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">
                Reject Match &amp; Train Next Run
              </h3>
              <button
                onClick={() => setRejectModalRow(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Excluding{' '}
              <strong className="text-slate-200">{rejectModalRow.assignedVolunteer}</strong> from{' '}
              <strong className="text-slate-200">{rejectModalRow.taskName}</strong>:
            </p>
            <select
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-xs text-slate-100 mb-4"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            >
              <option value="Too far from zone">Too far from zone</option>
              <option value="Missing practical field skill">Missing practical field skill</option>
              <option value="Volunteer unreachable / unavailable">
                Volunteer unreachable / unavailable
              </option>
              <option value="Language barrier for field block">
                Language barrier for field block
              </option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectModalRow(null)}
                className="px-3 py-1.5 text-xs text-slate-400"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  recordFeedback(
                    rejectModalRow.taskId,
                    rejectModalRow.assignedVolunteerId,
                    'rejected',
                    rejectReason
                  );
                  toast.info('Feedback rule recorded', {
                    description:
                      'Re-run the optimization engine to generate an alternative allocation.',
                  });
                  setRejectModalRow(null);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white"
              >
                Save Exclusion Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
