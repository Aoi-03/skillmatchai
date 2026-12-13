'use client';
import React, { useState } from 'react';
import { Users, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { VolunteerModal } from '@/components/QuickAddModals';

export default function VolunteersHeader() {
  const { volunteers, results, addVolunteer } = useAllocation();
  const [openAdd, setOpenAdd] = useState(false);

  const assignedIds = new Set<string>();
  results.forEach((r) => {
    r.teamMembers.forEach((m) => assignedIds.add(m.volunteer_id));
    if (r.assignedVolunteerId && r.assignedVolunteerId !== 'unassigned') {
      assignedIds.add(r.assignedVolunteerId);
    }
  });

  const onLeave = volunteers.filter((v) =>
    ['on-leave', 'on leave', 'unavailable', 'no-show'].includes(v.availability.toLowerCase())
  ).length;

  return (
    <>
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
            {volunteers.length} registered · {assignedIds.size} deployed in active run · {onLeave}{' '}
            unavailable/on leave
          </p>
        </div>
        <button
          onClick={() => setOpenAdd(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all duration-150 active:scale-95 shadow-lg shadow-emerald-900/30"
        >
          <UserPlus size={15} />
          Add Volunteer
        </button>
      </div>

      <VolunteerModal
        open={openAdd}
        onClose={() => setOpenAdd(false)}
        onSave={(vol) => {
          addVolunteer(vol);
          toast.success(`Added volunteer ${vol.name}`);
        }}
      />
    </>
  );
}
