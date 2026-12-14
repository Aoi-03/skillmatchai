'use client';
import React from 'react';
import { ClipboardList, AlertTriangle, Database } from 'lucide-react';
import { useAllocation } from '@/lib/AllocationContext';
import { toast } from 'sonner';

export default function TasksHeader() {
  const { tasks, results, loadSampleDataset } = useAllocation();

  const matchedIds = new Set(results.filter((r) => r.status !== 'unmatched').map((r) => r.taskId));
  const matchedCount = tasks.filter((t) => matchedIds.has(t.id)).length;
  const unassignedCount = tasks.length - matchedCount;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <ClipboardList size={16} className="text-emerald-400" />
          <span
            className="text-xs font-mono font-medium uppercase tracking-widest"
            style={{ color: 'hsl(160 84% 39%)' }}
          >
            Task Database
          </span>
        </div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">Tasks</h1>
        <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
          {tasks.length} tasks · {matchedCount} matched · {unassignedCount} unassigned
        </p>
      </div>
      <div className="flex items-center gap-2">
        {unassignedCount > 0 && (
          <div
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold"
            style={{
              background: 'hsl(38 92% 50% / 0.1)',
              border: '1px solid hsl(38 92% 50% / 0.25)',
              color: 'hsl(38 92% 55%)',
            }}
          >
            <AlertTriangle size={12} />
            {unassignedCount} unassigned task{unassignedCount === 1 ? '' : 's'}
          </div>
        )}
        {tasks.length === 0 && (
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
    </div>
  );
}
