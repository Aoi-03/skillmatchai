'use client';
import React from 'react';
import { Users, Database } from 'lucide-react';
import { useAllocation } from '@/lib/AllocationContext';
import { toast } from 'sonner';

export default function VolunteersHeader() {
  const { volunteers, results, loadSampleDataset } = useAllocation();

  const assignedIds = new Set(
    results.filter((r) => r.status !== 'unmatched').map((r) => r.assignedVolunteerId)
  );
  const assignedCount = volunteers.filter(
    (v) => v.availability.toLowerCase() === 'assigned' || assignedIds.has(v.id)
  ).length;
  const onLeaveCount = volunteers.filter((v) => v.availability.toLowerCase() === 'on-leave').length;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Users size={16} className="text-emerald-400" />
          <span
            className="text-xs font-mono font-medium uppercase tracking-widest"
            style={{ color: 'hsl(160 84% 39%)' }}
          >
            Volunteer Roster
          </span>
        </div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">Volunteers</h1>
        <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
          {volunteers.length} registered volunteers · {assignedCount} currently assigned ·{' '}
          {onLeaveCount} on leave
        </p>
      </div>
      {volunteers.length === 0 && (
        <button
          type="button"
          onClick={async () => {
            await loadSampleDataset();
            toast.success('Sample NGO dataset loaded');
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
        >
          <Database size={14} className="text-emerald-400" />
          Load Sample Dataset
        </button>
      )}
    </div>
  );
}
