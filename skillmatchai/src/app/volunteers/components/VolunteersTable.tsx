'use client';
import React, { useState, useMemo } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Eye,
  Edit2,
  Trash2,
  UserPlus,
  Filter,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { ExperienceLevel, VolunteerPayload } from '@/lib/api';

const AVAILABILITY_STYLES: Record<
  string,
  { bg: string; text: string; dot: string; label: string }
> = {
  available: {
    bg: 'hsl(160 84% 39% / 0.12)',
    text: 'hsl(160 84% 39%)',
    dot: '#10b981',
    label: 'Available',
  },
  assigned: {
    bg: 'hsl(217 91% 60% / 0.12)',
    text: 'hsl(217 91% 65%)',
    dot: '#60a5fa',
    label: 'Assigned',
  },
  'on-leave': {
    bg: 'hsl(38 92% 50% / 0.12)',
    text: 'hsl(38 92% 55%)',
    dot: '#f59e0b',
    label: 'On Leave',
  },
};

const EXPERIENCE_STYLES: Record<string, { bg: string; text: string }> = {
  Junior: { bg: 'hsl(215 20% 20%)', text: 'hsl(215 20% 65%)' },
  Mid: { bg: 'hsl(217 91% 60% / 0.1)', text: 'hsl(217 91% 65%)' },
  Senior: { bg: 'hsl(160 84% 39% / 0.1)', text: 'hsl(160 84% 39%)' },
  Expert: { bg: 'hsl(270 70% 60% / 0.1)', text: 'hsl(270 70% 70%)' },
};

type SortField = 'name' | 'total_matches' | 'success_rate' | null;
type SortDir = 'asc' | 'desc';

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

function SuccessBar({ rate }: { rate: number | null | undefined }) {
  if (rate === null || rate === undefined) {
    return (
      <span className="text-xs font-mono" style={{ color: 'hsl(215 20% 45%)' }}>
        —
      </span>
    );
  }
  const color = rate >= 90 ? '#10b981' : rate >= 75 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full" style={{ background: 'hsl(217 25% 18%)' }}>
        <div className="h-1.5 rounded-full" style={{ width: `${rate}%`, background: color }} />
      </div>
      <span className="text-xs font-mono tabular-nums" style={{ color }}>
        {rate}%
      </span>
    </div>
  );
}

function SortButton({
  field,
  currentField,
  dir,
  onClick,
}: {
  field: SortField;
  currentField: SortField;
  dir: SortDir;
  onClick: () => void;
}) {
  const active = currentField === field;
  const SortIco = active ? (dir === 'asc' ? ChevronUp : ChevronDown) : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ml-1 inline-flex ${
        active ? 'text-emerald-400' : 'text-slate-600 hover:text-slate-400'
      }`}
    >
      <SortIco size={12} />
    </button>
  );
}

const FILTER_OPTIONS = [
  { key: 'filter-all', value: 'all', label: 'All' },
  { key: 'filter-available', value: 'available', label: 'Available' },
  { key: 'filter-assigned', value: 'assigned', label: 'Assigned' },
  { key: 'filter-on-leave', value: 'on-leave', label: 'On Leave' },
];

interface VolunteerFormState {
  id: string;
  name: string;
  phone_number: string;
  role: string;
  skillsText: string;
  availability: string;
  experience_level: ExperienceLevel;
  location: string;
  languagesText: string;
  max_tasks: number;
}

export default function VolunteersTable() {
  const { volunteers, results, saveVolunteer, removeVolunteer } = useAllocation();
  const [search, setSearch] = useState('');
  const [availFilter, setAvailFilter] = useState('all');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [page, setPage] = useState(1);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [form, setForm] = useState<VolunteerFormState>({
    id: '',
    name: '',
    phone_number: '',
    role: '',
    skillsText: '',
    availability: 'available',
    experience_level: 'Mid',
    location: '',
    languagesText: 'English',
    max_tasks: 1,
  });

  const PER_PAGE = 10;

  const assignedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of results) {
      if (r.status !== 'unmatched') {
        map.set(r.assignedVolunteerId, r.taskName);
      }
    }
    return map;
  }, [results]);

  const enriched = useMemo(() => {
    return volunteers.map((v) => {
      const activeTask = assignedMap.get(v.id);
      const effectiveAvail =
        v.availability.toLowerCase() === 'on-leave'
          ? 'on-leave'
          : activeTask
            ? 'assigned'
            : v.availability.toLowerCase() || 'available';
      return { ...v, effectiveAvail, activeTask };
    });
  }, [volunteers, assignedMap]);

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
    let data = [...enriched];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          (v.role ?? '').toLowerCase().includes(q) ||
          v.skills.some((s) => s.toLowerCase().includes(q))
      );
    }
    if (availFilter !== 'all') {
      data = data.filter((v) => v.effectiveAvail === availFilter);
    }
    if (sortField) {
      data.sort((a, b) => {
        if (sortField === 'name') {
          return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
        }
        if (sortField === 'total_matches') {
          const av = a.total_matches ?? 0;
          const bv = b.total_matches ?? 0;
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        const ar = a.success_rate ?? -1;
        const br = b.success_rate ?? -1;
        return sortDir === 'asc' ? ar - br : br - ar;
      });
    }
    return data;
  }, [enriched, search, availFilter, sortField, sortDir]);

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const openCreateModal = () => {
    setForm({
      id: `vol-${String(volunteers.length + 1).padStart(3, '0')}`,
      name: '',
      phone_number: '',
      role: 'Volunteer',
      skillsText: '',
      availability: 'available',
      experience_level: 'Mid',
      location: 'Remote',
      languagesText: 'English',
      max_tasks: 1,
    });
    setModalMode('create');
  };

  const openRowModal = (vol: VolunteerPayload, mode: 'view' | 'edit') => {
    setForm({
      id: vol.id,
      name: vol.name,
      phone_number: vol.phone_number ?? '',
      role: vol.role ?? '',
      skillsText: vol.skills.join(', '),
      availability: vol.availability,
      experience_level: vol.experience_level ?? 'Mid',
      location: vol.location ?? '',
      languagesText: (vol.languages ?? []).join(', '),
      max_tasks: vol.max_tasks ?? 1,
    });
    setModalMode(mode);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const skills = form.skillsText
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!form.name.trim() || skills.length === 0) {
      toast.error('Validation error', { description: 'Name and at least one skill are required.' });
      return;
    }
    const payload: VolunteerPayload = {
      id: form.id.trim() || `vol-${Date.now()}`,
      name: form.name.trim(),
      phone_number: form.phone_number.trim() || undefined,
      role: form.role.trim() || undefined,
      skills,
      availability: form.availability,
      experience_level: form.experience_level,
      location: form.location.trim() || undefined,
      languages: form.languagesText
        .split(/[,|]/)
        .map((s) => s.trim())
        .filter(Boolean),
      max_tasks: Math.max(1, form.max_tasks),
    };
    await saveVolunteer(payload);
    setModalMode(null);
    toast.success(modalMode === 'create' ? 'Volunteer added' : 'Volunteer updated', {
      description: payload.name,
    });
  };

  return (
    <>
      <div
        className="rounded-xl"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
      >
        {/* Toolbar */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setAvailFilter(opt.value);
                  setPage(1);
                }}
                className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-150"
                style={
                  availFilter === opt.value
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
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'hsl(215 20% 50%)' }}
              />
              <input
                type="text"
                placeholder="Search name, role, or skill..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none w-56 transition-colors"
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
              <UserPlus size={14} />
              Add Volunteer
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid hsl(217 25% 18%)' }}>
                {[
                  { key: 'col-name', label: 'Volunteer', field: 'name' as SortField },
                  { key: 'col-role', label: 'Role / Assignment', field: null },
                  { key: 'col-skills', label: 'Skills', field: null },
                  { key: 'col-avail', label: 'Availability', field: null },
                  { key: 'col-exp', label: 'Level', field: null },
                  { key: 'col-rate', label: 'Success Rate', field: 'success_rate' as SortField },
                  { key: 'col-actions', label: 'Actions', field: null },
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
                    {col.label}
                    {col.field && (
                      <SortButton
                        field={col.field}
                        currentField={sortField}
                        dir={sortDir}
                        onClick={() => handleSort(col.field)}
                      />
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Filter size={24} style={{ color: 'hsl(215 20% 35%)' }} />
                      <p className="text-sm font-medium" style={{ color: 'hsl(215 20% 50%)' }}>
                        {volunteers.length === 0
                          ? 'No volunteers in workspace'
                          : 'No volunteers match this filter'}
                      </p>
                      <p className="text-xs" style={{ color: 'hsl(215 20% 35%)' }}>
                        Upload a roster on Dashboard, load the sample dataset, or click Add
                        Volunteer
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((vol, i) => {
                  const avail =
                    AVAILABILITY_STYLES[vol.effectiveAvail] ?? AVAILABILITY_STYLES.available;
                  const exp =
                    EXPERIENCE_STYLES[vol.experience_level ?? 'Mid'] ?? EXPERIENCE_STYLES.Mid;
                  return (
                    <tr
                      key={vol.id}
                      className="group transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom:
                          i < paginated.length - 1 ? '1px solid hsl(217 25% 15%)' : 'none',
                      }}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                            style={{
                              background: 'hsl(160 84% 39% / 0.15)',
                              color: 'hsl(160 84% 39%)',
                            }}
                          >
                            {vol.name
                              .split(' ')
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join('')}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-200 leading-tight">
                              {vol.name}
                            </p>
                            <p className="text-xs" style={{ color: 'hsl(215 20% 50%)' }}>
                              {vol.location ?? vol.id}
                              {vol.phone_number && (
                                <span className="ml-2 font-mono text-emerald-400">
                                  · {vol.phone_number}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-sm text-slate-300">{vol.role ?? 'Volunteer'}</span>
                        {vol.activeTask && (
                          <p className="text-[11px] text-emerald-400 truncate max-w-[180px]">
                            → {vol.activeTask}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 max-w-[220px]">
                        <div className="flex flex-wrap">
                          {vol.skills.slice(0, 3).map((s) => (
                            <SkillTag key={`${vol.id}-skill-${s}`} skill={s} />
                          ))}
                          {vol.skills.length > 3 && (
                            <span
                              className="text-xs px-2 py-0.5 rounded-md font-medium"
                              style={{
                                background: 'hsl(217 25% 18%)',
                                color: 'hsl(215 20% 45%)',
                              }}
                            >
                              +{vol.skills.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                          style={{ background: avail.bg, color: avail.text }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ background: avail.dot }}
                          />
                          {avail.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className="text-xs font-semibold px-2 py-0.5 rounded"
                          style={{ background: exp.bg, color: exp.text }}
                        >
                          {vol.experience_level ?? 'Mid'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <SuccessBar rate={vol.success_rate} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openRowModal(vol, 'view')}
                            className="p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                            title="View profile"
                            aria-label={`View ${vol.name}`}
                          >
                            <Eye size={14} className="text-slate-400" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openRowModal(vol, 'edit')}
                            className="p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                            title="Edit volunteer"
                            aria-label={`Edit ${vol.name}`}
                          >
                            <Edit2 size={14} className="text-slate-400" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeVolunteer(vol.id);
                              toast.info('Volunteer removed', { description: vol.name });
                            }}
                            className="p-1.5 rounded-lg hover:bg-red-950/60 transition-colors"
                            title="Delete volunteer"
                            aria-label={`Delete ${vol.name}`}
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
              ? 'No results'
              : `Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, filtered.length)} of ${filtered.length} volunteers`}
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
                  ? 'Add Volunteer'
                  : modalMode === 'edit'
                    ? 'Edit Volunteer'
                    : 'Volunteer Profile'}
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    disabled={modalMode === 'view'}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    disabled={modalMode === 'view'}
                    value={form.phone_number}
                    onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                    placeholder="+14155550199"
                    className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Role</label>
                  <input
                    type="text"
                    disabled={modalMode === 'view'}
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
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
                  Skills (comma or pipe separated)
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'view'}
                  value={form.skillsText}
                  onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                  placeholder="Python, Teaching, Data Analysis"
                  className="w-full px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Availability</label>
                  <select
                    disabled={modalMode === 'view'}
                    value={form.availability}
                    onChange={(e) => setForm({ ...form, availability: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  >
                    <option value="available">Available</option>
                    <option value="assigned">Assigned</option>
                    <option value="on-leave">On Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Experience</label>
                  <select
                    disabled={modalMode === 'view'}
                    value={form.experience_level}
                    onChange={(e) =>
                      setForm({ ...form, experience_level: e.target.value as ExperienceLevel })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white"
                  >
                    <option value="Junior">Junior</option>
                    <option value="Mid">Mid</option>
                    <option value="Senior">Senior</option>
                    <option value="Expert">Expert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Max Tasks</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    disabled={modalMode === 'view'}
                    value={form.max_tasks}
                    onChange={(e) => setForm({ ...form, max_tasks: Number(e.target.value) || 1 })}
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
                    Save Volunteer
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
