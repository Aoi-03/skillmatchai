'use client';
import React from 'react';
import AppLayout from '@/components/AppLayout';
import CallingAgentPanel from '../dashboard/components/CallingAgentPanel';
import { PhoneCall } from 'lucide-react';

export default function CallingAgentPage() {
  return (
    <AppLayout>
      <div className="min-h-screen px-6 py-6 xl:px-8 2xl:px-10 max-w-screen-2xl">
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-1">
            <PhoneCall size={16} className="text-rose-400" />
            <span
              className="text-xs font-mono font-medium uppercase tracking-widest"
              style={{ color: 'hsl(160 84% 39%)' }}
            >
              Emergency Voice Dispatch
            </span>
          </div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">
            Disaster Calling Agent
          </h1>
          <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
            Priority-ordered outbound volunteer alerts scaled to disaster severity and task urgency
          </p>
        </div>
        <CallingAgentPanel />
      </div>
    </AppLayout>
  );
}
