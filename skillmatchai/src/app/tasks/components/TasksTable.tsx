'use client';
import React, { useState, useMemo } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  UserPlus,
  Eye,
  Edit2,
  Trash2,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ClipboardList,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { TaskPayload, UrgencyLevel } from '@/lib/api';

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
};

const PRIORITY_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  Critical: {
    bg: 'hsl(0 72% 51% / 0.12)',
    text: 'hsl(0 72% 65%)',
    border: 'hsl(0 72% 51% / 0.3)',
  },
  High: {
    bg: 'hsl(38 92% 50% / 0.12)',
    text: 'hsl(38 92% 55%)',
    border: 'hsl(38 92% 50% / 0.3)',
  },
  Medium: {
    bg: 'hsl(217 91% 60% / 0.1)',
    text: 'hsl(217 91% 65%)',
    border: 'hsl(217 91% 60% / 0.25)',
  },
  Low: {
    bg: 'hsl(215 20% 18%)',
    text: 'hsl(215 20% 55%)',
    border: 'hsl(215 20% 25%)',
  },
};

const STATUS_STYLES: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  open: { icon: AlertTriangle, color: '#f59e0b', label: 'Open' },
  matched: { icon: CheckCircle2, color: '#10b981', label: 'Matched' },
  partial: { icon: CheckCircle2, color: '#f59e0b', label: 'Partial' },
  confirmed: { icon: CheckCircle2, color: '#34d399', label: 'Confirmed' },
  completed: { icon: CheckCircle2, color: '#6ee7b7', label: 'Completed' },
};

type SortField = 'deadline' | 'confidenceScore' | 'estimatedHours' | null;
type SortDir = 'asc' | 'desc';

const CATEGORY_FILTERS = [
  { key: 'cat-all', value: 'all', label: 'All Categories' },
  { key: 'cat-healthcare', value: 'Healthcare', label: 'Healthcare' },
  { key: 'cat-education', value: 'Education', label: 'Education' },
  { key: 'cat-legal', value: 'Legal', label: 'Legal' },
  { key: 'cat-emergency', value: 'Emergency', label: 'Emergency' },
  { key: 'cat-admin', value: 'Administration', label: 'Admin' },
];

const STATUS_FILTERS = [
  { key: 'status-all', value: 'all', label: 'All Status' },
  { key: 'status-open', value: 'open', label: 'Unassigned' },
  { key: 'status-matched', value: 'matched', label: 'Matched' },
  { key: 'status-confirmed', value: 'confirmed', label: 'Confirmed' },
];

function SkillTag({ skill }: { skill: string }) {
  return (
    <span
      className="inline-block text-xs px-2 py-0.5 rounded-md font-medium mr-1 mb-0.5"
      style={{ background: 'hsl(217 25% 18%)', color: 'hsl(215 20% 65%)' }}
    >
      {skill}
    </span>
  );
}

function ConfidencePill({ score }: { score: number | null }) {
  if (score === null || score === 0) {
    return (
      <span className="text-xs" style={{ color: 'hsl(215 20% 40%)' }}>
        —
      </span>
    );
  }
  const color = score >= 85 ? '#10b981' : score >= 70 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-center gap-2">
      <div className="w-12 h-1.5 rounded-full" style={{ background: 'hsl(217 25% 18%)' }}>
        <div className="h-1.5 rounded-full" style={{ width: `${score}%`, background: color }} />
      </div>
      <span className="text-xs font-mono tabular-nums font-semibold" style={{ color }}>
        {score}%
      </span>
    </div>
  );
}

function DeadlineCell({ deadline }: { deadline?: string | null }) {
  if (!deadline) {
    return (
      <span className="text-xs font-mono" style={{ color: 'hsl(215 20% 45%)' }}>
        Flexible
      </span>
    );
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(deadline);
  if (Number.isNaN(due.getTime())) {
    return <span className="text-xs font-mono text-slate-400">{deadline}</span>;
  }
  const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const isUrgent = diffDays <= 3;
  const isPast = diffDays < 0;

  return (
    <div className="flex items-center gap-1.5">
      <Clock
        size={12}
        style={{ color: isPast ? '#ef4444' : isUrgent ? '#f59e0b' : 'hsl(215 20% 45%)' }}
      />
      <span
        className="text-xs font-mono"
        style={{ color: isPast ? '#ef4444' : isUrgent ? '#f59e0b' : 'hsl(215 20% 60%)' }}
      >
        {deadline}
      </span>
      {isUrgent && !isPast && (
        <span className="text-xs font-semibold" style={{ color: '#f59e0b' }}>
          ({diffDays}d)
        </span>
      )}
      {isPast && (
        <span className="text-xs font-semibold" style={{ color: '#ef4444' }}>
          Overdue
        </span>
      )}
    </div>
  );
}

interface TaskFormState {
  id: string;
  title: string;
  category: string;
  skillsText: string;
  urgency_level: UrgencyLevel;
  deadline: string;
  estimated_hours: number;
  location: string;
}

export default function TasksTable() {
  const { tasks, volunteers, results, saveTask, removeTask, manualAssignTask } = useAllocation();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortField, setSortField] = useState<SortField>('deadline');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [page, setPage] = useState(1);
  const [assignTaskId, setAssignTaskId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [form, setForm] = useState<TaskFormState>({
    id: '',
    title: '',
    category: 'Community',
    skillsText: '',
    urgency_level: 'Medium',
    deadline: '',
    estimated_hours: 8,
    location: 'Remote',
  });

  const PER_PAGE = 10;

  const resultByTaskId = useMemo(() => {
    return new Map(results.map((r) => [r.taskId, r]));
  }, [results]);

  const enrichedTasks = useMemo(() => {
    return tasks.map((t) => {
      const match = resultByTaskId.get(t.id);
      const assignedName = match && match.status !== 'unmatched' ? match.assignedVolunteer : null;
      const effectiveStatus =
        match && match.status !== 'unmatched'
          ? match.isLocked
            ? 'confirmed'
            : match.status === 'partial'
              ? 'partial'
              : 'matched'
          : 'open';
      return {
        ...t,
        assignedVolunteer: assignedName,
        confidenceScore: match && match.status !== 'unmatched' ? match.confidenceScore : null,
        effectiveStatus,
      };
    });
  }, [tasks, resultByTaskId]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    let data = [...enrichedTasks];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.assignedVolunteer ?? '').toLowerCase().includes(q) ||
          t.required_skills.some((s) => s.toLowerCase().includes(q))
      );
    }
    if (categoryFilter !== 'all') data = data.filter((t) => t.category === categoryFilter);
    if (statusFilter !== 'all') data = data.filter((t) => t.effectiveStatus === statusFilter);
    if (sortField) {
      data.sort((a, b) => {
        if (sortField === 'deadline') {
          const ad = a.deadline ?? '9999-12-31';
          const bd = b.deadline ?? '9999-12-31';
          return sortDir === 'asc' ? ad.localeCompare(bd) : bd.localeCompare(ad);
        }
        if (sortField === 'confidenceScore') {
          const aS = a.confidenceScore ?? -1;
          const bS = b.confidenceScore ?? -1;
          return sortDir === 'asc' ? aS - bS : bS - aS;
        }
        const ah = a.estimated_hours ?? 0;
        const bh = b.estimated_hours ?? 0;
        return sortDir === 'asc' ? ah - bh : bh - ah;
      });
    }
    return data;
  }, [enrichedTasks, search, categoryFilter, statusFilter, sortField, sortDir]);

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const SortIcon = (field: SortField) => {
    if (sortField !== field) return <ChevronsUpDown size={11} className="text-slate-600" />;
    return sortDir === 'asc' ? (
      <ChevronUp size={11} className="text-emerald-400" />
    ) : (
      <ChevronDown size={11} className="text-emerald-400" />
    );
  };

  const openCreateModal = () => {
    setForm({
      id: `task-${String(tasks.length + 1).padStart(3, '0')}`,
      title: '',
      category: 'Community',
      skillsText: '',
      urgency_level: 'Medium',
      deadline: '',
      estimated_hours: 8,
      location: 'Remote',
    });
    setModalMode('create');
  };

  const openRowModal = (task: TaskPayload, mode: 'view' | 'edit') => {
    setForm({
      id: task.id,
      title: task.title,
      category: task.category ?? 'General',
      skillsText: task.required_skills.join(', '),
      urgency_level: task.urgency_level,
      deadline: task.deadline ?? '',
      estimated_hours: task.estimated_hours ?? 8,
      location: task.location ?? 'Remote',
    });
    setModalMode(mode);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const required_skills = form.skillsText
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!form.title.trim() || required_skills.length === 0) {
      toast.error('Validation error', {
        description: 'Title and at least one required skill are needed.',
      });
      return;
    }
    const payload: TaskPayload = {
      id: form.id.trim() || `task-${Date.now()}`,
      title: form.title.trim(),
      category: form.category.trim() || undefined,
      required_skills,
      urgency_level: form.urgency_level,
      deadline: form.deadline.trim() || undefined,
      estimated_hours: form.estimated_hours > 0 ? form.estimated_hours : undefined,
      location: form.location.trim() || undefined,
      status: 'open',
    };
    await saveTask(payload);
    setModalMode(null);
    toast.success(modalMode === 'create' ? 'Task added' : 'Task updated', {
      description: payload.title,
    });
  };

  return (
    <>
      <div
        className="rounded-xl"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
      >
        {/* Toolbar */}
        <div className="px-5 py-4 border-b space-y-3" style={{ borderColor: 'hsl(217 25% 18%)' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_FILTERS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(opt.value);
                    setPage(1);
                  }}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-150"
                  style={
                    categoryFilter === opt.value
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
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {STATUS_FILTERS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-150"
                  style={
                    statusFilter === opt.value
                      ? {
                          background: 'hsl(217 91% 60% / 0.15)',
                          color: 'hsl(217 91% 65%)',
                          border: '1px solid hsl(217 91% 60% / 0.3)',
                        }
                      : {
                          background: 'hsl(217 25% 15%)',
                          color: 'hsl(215 20% 55%)',
                          border: '1px solid hsl(217 25% 20%)',
                        }
                  }
                >
                  {opt.label}
                </button>
              ))}
              <div className="relative ml-1">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'hsl(215 20% 50%)' }}
                />
                <input
                  type="text"
                  placeholder="Search task, volunteer, skill..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none w-52 transition-colors"
                  style={{
                    background: 'hsl(222 47% 8%)',
                    border: '1px solid hsl(217 25% 22%)',
                    color: 'hsl(210 40% 95%)',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all active:scale-95"
              >
                <Plus size={14} />
                Add Task
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid hsl(217 25% 18%)' }}>
                {[
                  { key: 'col-task', label: 'Task Name', field: null as SortField },
                  { key: 'col-cat', label: 'Category', field: null as SortField },
                  { key: 'col-skills', label: 'Required Skills', field: null as SortField },
                  { key: 'col-priority', label: 'Urgency', field: null as SortField },
                  { key: 'col-deadline', label: 'Deadline', field: 'deadline' as SortField },
                  { key: 'col-hours', label: 'Hours', field: 'estimatedHours' as SortField },
                  { key: 'col-volunteer', label: 'Assigned Volunteer', field: null as SortField },
                  { key: 'col-status', label: 'Status', field: null as SortField },
                  {
                    key: 'col-confidence',
                    label: 'Confidence',
                    field: 'confidenceScore' as SortField,
                  },
                  { key: 'col-actions', label: 'Actions', field: null as SortField },
                ].map((col) => (
                  <th
                    key={col.key}
                    className="text-left px-5 py-3 whitespace-nowrap"
                    style={{
                      color: 'hsl(215 20% 50%)',
                      fontSize: '11px',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {col.field ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.field)}
                        className="flex items-center gap-1 hover:text-white transition-colors"
                      >
                        {col.label}
                        {SortIcon(col.field)}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <ClipboardList size={24} style={{ color: 'hsl(215 20% 35%)' }} />
                      <p className="text-sm font-medium" style={{ color: 'hsl(215 20% 50%)' }}>
                        {tasks.length === 0
                          ? 'No tasks in workspace'
                          : 'No tasks match this filter'}
                      </p>
                      <p className="text-xs" style={{ color: 'hsl(215 20% 35%)' }}>
                        Upload tasks on Dashboard, load the sample dataset, or click Add Task
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((task, i) => {
                  const catLabel = task.category ?? 'General';
                  const catColor = CATEGORY_COLORS[catLabel] ?? '#94a3b8';
                  const priority = PRIORITY_STYLES[task.urgency_level] ?? PRIORITY_STYLES.Medium;
                  const status = STATUS_STYLES[task.effectiveStatus] ?? STATUS_STYLES.open;
                  const StatusIcon = status.icon;
                  const isUnassigned = task.effectiveStatus === 'open';

                  return (
                    <tr
                      key={task.id}
                      className="group transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom:
                          i < paginated.length - 1 ? '1px solid hsl(217 25% 15%)' : 'none',
                        background: isUnassigned ? 'hsl(38 92% 50% / 0.03)' : undefined,
                      }}
                    >
                      <td className="px-5 py-3.5">
                        <span className="text-sm font-semibold text-slate-200">{task.title}</span>
                        <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 45%)' }}>
                          {task.location ?? task.id}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className="text-xs font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            background: `${catColor}18`,
                            color: catColor,
                            border: `1px solid ${catColor}30`,
                          }}
                        >
                          {catLabel}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 max-w-[180px]">
                        <div className="flex flex-wrap">
                          {task.required_skills.slice(0, 2).map((s) => (
                            <SkillTag key={`${task.id}-req-${s}`} skill={s} />
                          ))}
                          {task.required_skills.length > 2 && (
                            <span
                              className="text-xs px-2 py-0.5 rounded-md font-medium"
                              style={{
                                background: 'hsl(217 25% 18%)',
                                color: 'hsl(215 20% 45%)',
                              }}
                            >
                              +{task.required_skills.length - 2}
                            </span>
                          )}
                        </div>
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
                      <td className="px-5 py-3.5">
                        <DeadlineCell deadline={task.deadline} />
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className="text-xs font-mono tabular-nums"
                          style={{ color: 'hsl(215 20% 60%)' }}
                        >
                          {task.estimated_hours ? `${task.estimated_hours}h` : '—'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        {assignTaskId === task.id ? (
                          <select
                            aria-label={`Select volunteer for ${task.title}`}
                            defaultValue=""
                            onChange={async (e) => {
                              const vid = e.target.value;
                              setAssignTaskId(null);
                              if (!vid) return;
                              await manualAssignTask(task.id, vid, vid !== 'unassigned');
                              toast.success('Volunteer assigned', {
                                description: `Assigned to "${task.title}"`,
                              });
                            }}
                            onBlur={() => setAssignTaskId(null)}
                            autoFocus
                            className="text-xs rounded-lg px-2 py-1 bg-navy-900 border border-emerald-500/40 text-white"
                          >
                            <option value="">Select volunteer...</option>
                            <option value="unassigned">Unassigned</option>
                            {volunteers.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.availability})
                              </option>
                            ))}
                          </select>
                        ) : task.assignedVolunteer ? (
                          <div className="flex items-center gap-2">
                            <div
                              className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                              style={{
                                background: 'hsl(160 84% 39% / 0.15)',
                                color: 'hsl(160 84% 39%)',
                              }}
                            >
                              {task.assignedVolunteer
                                .split(' ')
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join('')}
                            </div>
                            <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                              {task.assignedVolunteer}
                            </span>
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded"
                            style={{
                              background: 'hsl(38 92% 50% / 0.1)',
                              color: 'hsl(38 92% 55%)',
                              border: '1px solid hsl(38 92% 50% / 0.2)',
                            }}
                          >
                            <AlertTriangle size={10} />
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <StatusIcon size={12} style={{ color: status.color }} />
                          <span style={{ color: status.color }}>{status.label}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <ConfidencePill score={task.confidenceScore} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setAssignTaskId(task.id)}
                            className="p-1.5 rounded-lg hover:bg-emerald-950 transition-colors"
                            title="Assign volunteer"
                            aria-label={`Assign volunteer to ${task.title}`}
                          >
                            <UserPlus size={14} className="text-emerald-400" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openRowModal(task, 'view')}
                            className="p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                            title="View task details"
                            aria-label={`View ${task.title}`}
                          >
                            <Eye size={14} className="text-slate-400" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openRowModal(task, 'edit')}
                            className="p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                            title="Edit task"
                            aria-label={`Edit ${task.title}`}
                          >
                            <Edit2 size={14} className="text-slate-400" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeTask(task.id);
                              toast.info('Task removed', { description: task.title });
                            }}
                            className="p-1.5 rounded-lg hover:bg-red-950/60 transition-colors"
                            title="Delete task"
                            aria-label={`Delete ${task.title}`}
                          >
                            <Trash2 size={14} className="text-red-400" />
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

        {/* Pagination */}
        <div
          className="flex items-center justify-between px-5 py-3 border-t"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <p className="text-xs" style={{ color: 'hsl(215 20% 45%)' }}>
            {filtered.length === 0
              ? 'No tasks found'
              : `Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, filtered.length)} of ${filtered.length} tasks`}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-30"
              style={{
                background: 'hsl(217 25% 15%)',
                color: 'hsl(215 20% 60%)',
                border: '1px solid hsl(217 25% 20%)',
              }}
            >
              Previous
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={`page-${p}`}
                type="button"
                onClick={() => setPage(p)}
                className="w-8 h-8 rounded-lg text-xs font-semibold transition-colors"
                style={
                  page === p
                    ? { background: 'hsl(160 84% 39%)', color: '#fff' }
                    : {
                        background: 'hsl(217 25% 15%)',
                        color: 'hsl(215 20% 60%)',
                        border: '1px solid hsl(217 25% 20%)',
                      }
                }
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages || totalPages === 0}
              className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-30"
              style={{
                background: 'hsl(217 25% 15%)',
                color: 'hsl(215 20% 60%)',
                border: '1px solid hsl(217 25% 20%)',
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit / View Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-md rounded-xl p-6"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 22%)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-white">
                {modalMode === 'create'
                  ? 'Add Task'
                  : modalMode === 'edit'
                    ? 'Edit Task'
                    : 'Task Details'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 rounded hover:bg-slate-700 text-slate-400"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Task Title</label>
                <input
                  type="text"
                  disabled={modalMode === 'view'}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Category</label>
                  <input
                    type="text"
                    disabled={modalMode === 'view'}
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Location</label>
                  <input
                    type="text"
                    disabled={modalMode === 'view'}
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Required Skills (comma or pipe separated)
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'view'}
                  value={form.skillsText}
                  onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                  placeholder="Medical, Communication, Data Analysis"
                  className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Urgency</label>
                  <select
                    disabled={modalMode === 'view'}
                    value={form.urgency_level}
                    onChange={(e) =>
                      setForm({ ...form, urgency_level: e.target.value as UrgencyLevel })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Deadline</label>
                  <input
                    type="date"
                    disabled={modalMode === 'view'}
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Est. Hours</label>
                  <input
                    type="number"
                    min={1}
                    disabled={modalMode === 'view'}
                    value={form.estimated_hours}
                    onChange={(e) =>
                      setForm({ ...form, estimated_hours: Number(e.target.value) || 1 })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  />
                </div>
              </div>
              {modalMode !== 'view' && (
                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Save Task
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
