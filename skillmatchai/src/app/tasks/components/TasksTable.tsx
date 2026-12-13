'use client';
import React, { useState, useMemo } from 'react';
import {
  Search,
  Edit2,
  Trash2,
  AlertTriangle,
  MapPin,
  ShieldCheck,
  Sparkles,
  ClipboardList,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { TaskPayload } from '@/lib/api';
import { TaskModal } from '@/components/QuickAddModals';

const PRIORITY_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  Critical: { bg: 'hsl(0 72% 51% / 0.12)', text: 'hsl(0 72% 65%)', border: 'hsl(0 72% 51% / 0.3)' },
  High: { bg: 'hsl(38 92% 50% / 0.12)', text: 'hsl(38 92% 55%)', border: 'hsl(38 92% 50% / 0.3)' },
  Medium: {
    bg: 'hsl(217 91% 60% / 0.1)',
    text: 'hsl(217 91% 65%)',
    border: 'hsl(217 91% 60% / 0.25)',
  },
  Low: { bg: 'hsl(215 20% 18%)', text: 'hsl(215 20% 55%)', border: 'hsl(215 20% 25%)' },
};

export default function TasksTable() {
  const { tasks, results, updateTask, deleteTask, loadDisasterSample } = useAllocation();
  const [search, setSearch] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [editingTask, setEditingTask] = useState<TaskPayload | null>(null);

  const matchByTaskId = useMemo(() => {
    const map = new Map<string, (typeof results)[number]>();
    results.forEach((r) => map.set(r.taskId, r));
    return map;
  }, [results]);

  const filtered = useMemo(() => {
    let data = [...tasks];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.location.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.required_skills.some((s) => s.toLowerCase().includes(q))
      );
    }
    if (urgencyFilter !== 'all') {
      data = data.filter((t) => t.urgency_level === urgencyFilter);
    }
    return data;
  }, [tasks, search, urgencyFilter]);

  return (
    <>
      <div
        className="rounded-xl"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'Critical', 'High', 'Medium', 'Low'].map((lvl) => (
              <button
                key={lvl}
                onClick={() => setUrgencyFilter(lvl)}
                className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-150"
                style={
                  urgencyFilter === lvl
                    ? {
                        background: 'hsl(160 84% 39% / 0.15)',
                        color: 'hsl(160 84% 39%)',
                        border: '1px solid hsl(160 84% 39% / 0.3)',
                      }
                    : {
                        background: 'hsl(217 25% 15%)',
                        color: 'hsl(215 20% 55%)',
                        border: '1px solid hsl(217 25% 20%)',
                      }
                }
              >
                {lvl === 'all' ? 'All Priorities' : lvl}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'hsl(215 20% 50%)' }}
            />
            <input
              type="text"
              placeholder="Search task, block, skill..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none w-56 transition-colors"
              style={{
                background: 'hsl(222 47% 8%)',
                border: '1px solid hsl(217 25% 22%)',
                color: 'hsl(210 40% 95%)',
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid hsl(217 25% 18%)' }}>
                {[
                  'Task & Zone',
                  'Required Skills',
                  'Cert Gate',
                  'Urgency',
                  'Headcount',
                  'Assigned Team',
                  'Confidence',
                  'Actions',
                ].map((label) => (
                  <th
                    key={label}
                    className="text-left px-5 py-3 whitespace-nowrap"
                    style={{
                      color: 'hsl(215 20% 50%)',
                      fontSize: '11px',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <ClipboardList size={26} style={{ color: 'hsl(215 20% 35%)' }} />
                      <p className="text-sm font-medium text-slate-400">
                        {tasks.length === 0
                          ? 'No tasks queued in workspace'
                          : 'No tasks match this filter'}
                      </p>
                      {tasks.length === 0 && (
                        <button
                          onClick={() => {
                            loadDisasterSample();
                            toast.success('Loaded 8 Hooghly & Nadia disaster tasks');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
                        >
                          <Sparkles size={13} />
                          Load Hooghly Sample Tasks
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((task, i) => {
                  const priority = PRIORITY_STYLES[task.urgency_level] ?? PRIORITY_STYLES.Medium;
                  const match = matchByTaskId.get(task.id);
                  const filled = match
                    ? match.teamMembers.length > 0
                      ? match.teamMembers.length
                      : match.status === 'unmatched'
                        ? 0
                        : 1
                    : 0;

                  return (
                    <tr
                      key={task.id}
                      className="group transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom:
                          i < filtered.length - 1 ? '1px solid hsl(217 25% 15%)' : 'none',
                      }}
                    >
                      <td className="px-5 py-3.5">
                        <p className="text-sm font-semibold text-slate-200">{task.title}</p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                          <MapPin size={11} className="text-emerald-400" />
                          <span>{task.location}</span>
                          <span className="text-slate-600">·</span>
                          <span>{task.category}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 max-w-[200px]">
                        <div className="flex flex-wrap gap-1">
                          {task.required_skills.map((s) => (
                            <span
                              key={`${task.id}-${s}`}
                              className="text-xs px-2 py-0.5 rounded-md"
                              style={{ background: 'hsl(217 25% 18%)', color: 'hsl(215 20% 72%)' }}
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        {task.required_certifications.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                            <ShieldCheck size={12} />
                            {task.required_certifications.join(', ')}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">None</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <span
                          className="text-xs font-semibold px-2.5 py-1 rounded-full"
                          style={{
                            background: priority.bg,
                            color: priority.text,
                            border: `1px solid ${priority.border}`,
                          }}
                        >
                          {task.urgency_level}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 font-mono text-xs text-slate-300">
                        {filled}/{task.volunteers_needed}
                      </td>

                      <td className="px-5 py-3.5">
                        {!match ? (
                          <span className="text-xs text-slate-500">Pending run</span>
                        ) : match.status === 'unmatched' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-red-400 font-medium">
                            <AlertTriangle size={12} />
                            Unassigned
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-200">
                            {match.teamMembers.length > 0
                              ? match.teamMembers.map((m) => m.volunteer_name).join(', ')
                              : match.assignedVolunteer}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        {match ? (
                          <span className="text-xs font-mono font-semibold text-emerald-400">
                            {match.confidenceScore > 0 ? `${match.confidenceScore}%` : '—'}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setEditingTask(task)}
                            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                            title="Edit task"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => {
                              deleteTask(task.id);
                              toast.info(`Deleted task "${task.title}"`);
                            }}
                            className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-400 transition-colors"
                            title="Delete task"
                          >
                            <Trash2 size={14} />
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

      <TaskModal
        open={Boolean(editingTask)}
        initial={editingTask}
        onClose={() => setEditingTask(null)}
        onSave={(updated) => {
          updateTask(updated);
          toast.success(`Updated "${updated.title}"`);
        }}
      />
    </>
  );
}
