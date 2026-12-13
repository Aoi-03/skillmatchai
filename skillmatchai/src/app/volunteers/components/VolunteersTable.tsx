'use client';
import React, { useState, useMemo } from 'react';
import { Search, Edit2, Trash2, MapPin, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { VolunteerPayload } from '@/lib/api';
import { VolunteerModal } from '@/components/QuickAddModals';

const FILTER_OPTIONS = [
  { key: 'filter-all', value: 'all', label: 'All' },
  { key: 'filter-available', value: 'available', label: 'Available' },
  { key: 'filter-assigned', value: 'assigned', label: 'Deployed' },
  { key: 'filter-unavailable', value: 'unavailable', label: 'On Leave / No-Show' },
];

export default function VolunteersTable() {
  const { volunteers, results, updateVolunteer, deleteVolunteer, loadDisasterSample } =
    useAllocation();

  const [search, setSearch] = useState('');
  const [availFilter, setAvailFilter] = useState('all');
  const [editingVol, setEditingVol] = useState<VolunteerPayload | null>(null);

  const deployedTaskByVol = useMemo(() => {
    const map = new Map<string, string>();
    results.forEach((r) => {
      if (r.teamMembers.length > 0) {
        r.teamMembers.forEach((m) => map.set(m.volunteer_id, r.taskName));
      } else if (r.assignedVolunteerId && r.assignedVolunteerId !== 'unassigned') {
        map.set(r.assignedVolunteerId, r.taskName);
      }
    });
    return map;
  }, [results]);

  const filtered = useMemo(() => {
    let data = [...volunteers];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          v.location.toLowerCase().includes(q) ||
          v.skills.some((s) => s.toLowerCase().includes(q)) ||
          v.certifications.some((c) => c.toLowerCase().includes(q))
      );
    }
    if (availFilter === 'available') {
      data = data.filter(
        (v) => v.availability.toLowerCase() === 'available' && !deployedTaskByVol.has(v.id)
      );
    } else if (availFilter === 'assigned') {
      data = data.filter(
        (v) => deployedTaskByVol.has(v.id) || v.availability.toLowerCase() === 'assigned'
      );
    } else if (availFilter === 'unavailable') {
      data = data.filter((v) =>
        ['on-leave', 'on leave', 'unavailable', 'no-show', 'busy'].includes(
          v.availability.toLowerCase()
        )
      );
    }
    return data;
  }, [volunteers, search, availFilter, deployedTaskByVol]);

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
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setAvailFilter(opt.value)}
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
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'hsl(215 20% 50%)' }}
            />
            <input
              type="text"
              placeholder="Search name, block, skill, cert..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-2 rounded-lg text-xs outline-none w-60 transition-colors"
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
                  'Volunteer',
                  'Zone / Block',
                  'Skills',
                  'Certifications',
                  'Languages',
                  'Status & Deployment',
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
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Users size={26} style={{ color: 'hsl(215 20% 35%)' }} />
                      <p className="text-sm font-medium text-slate-400">
                        {volunteers.length === 0
                          ? 'No volunteers in active workspace'
                          : 'No volunteers match this filter'}
                      </p>
                      {volunteers.length === 0 && (
                        <button
                          onClick={() => {
                            loadDisasterSample();
                            toast.success('Loaded 12 Hooghly & Nadia volunteers');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
                        >
                          <Sparkles size={13} />
                          Load Hooghly Sample Roster
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((vol, i) => {
                  const deployedTo = deployedTaskByVol.get(vol.id);
                  const isUnavail = [
                    'on-leave',
                    'on leave',
                    'unavailable',
                    'no-show',
                    'busy',
                  ].includes(vol.availability.toLowerCase());

                  return (
                    <tr
                      key={vol.id}
                      className="group transition-colors hover:bg-white/[0.02]"
                      style={{
                        borderBottom:
                          i < filtered.length - 1 ? '1px solid hsl(217 25% 15%)' : 'none',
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
                            <p className="text-xs text-slate-500 font-mono">
                              {vol.phone || vol.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                          <MapPin size={12} className="text-emerald-400" />
                          {vol.location}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 max-w-[220px]">
                        <div className="flex flex-wrap gap-1">
                          {vol.skills.map((s) => (
                            <span
                              key={`${vol.id}-${s}`}
                              className="text-xs px-2 py-0.5 rounded-md"
                              style={{ background: 'hsl(217 25% 18%)', color: 'hsl(215 20% 72%)' }}
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        {vol.certifications.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {vol.certifications.map((c) => (
                              <span
                                key={`${vol.id}-cert-${c}`}
                                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-500/25"
                              >
                                <ShieldCheck size={10} />
                                {c}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Standard</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <span className="text-xs text-slate-400">{vol.languages.join(', ')}</span>
                      </td>

                      <td className="px-5 py-3.5">
                        {isUnavail ? (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-950/60 text-amber-400 border border-amber-500/30">
                            {vol.availability}
                          </span>
                        ) : deployedTo ? (
                          <div>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-950/70 text-sky-300 border border-sky-500/30">
                              Deployed
                            </span>
                            <p className="text-[11px] text-slate-400 mt-1 truncate max-w-[180px]">
                              {deployedTo}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-500/30">
                            Available (max {vol.max_tasks})
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setEditingVol(vol)}
                            className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                            title="Edit volunteer"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => {
                              deleteVolunteer(vol.id);
                              toast.info(`Removed ${vol.name}`);
                            }}
                            className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-400 transition-colors"
                            title="Remove volunteer"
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

      <VolunteerModal
        open={Boolean(editingVol)}
        initial={editingVol}
        onClose={() => setEditingVol(null)}
        onSave={(updated) => {
          updateVolunteer(updated);
          toast.success(`Updated ${updated.name}`);
        }}
      />
    </>
  );
}
