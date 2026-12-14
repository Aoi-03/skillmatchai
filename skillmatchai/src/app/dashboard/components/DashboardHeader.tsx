'use client';
import React from 'react';
import Link from 'next/link';
import { Zap, RefreshCw, Lock, History } from 'lucide-react';
import { useAllocation } from '@/lib/AllocationContext';

function formatRelativeOrIso(ts: string | null): string {
  if (!ts) return 'No runs yet';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'Recent run';
  return `Last run: ${date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export default function DashboardHeader() {
  const {
    scoringSettings,
    lastRunTimestamp,
    backendConnected,
    diagnostics,
    lockedAssignments,
    sessionHistory,
  } = useAllocation();

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <div
            className={`w-2 h-2 rounded-full ${
              backendConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span
            className="text-xs font-mono font-medium uppercase tracking-wider"
            style={{ color: 'hsl(160 84% 39%)' }}
          >
            {scoringSettings.campaign_name}
          </span>
        </div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">Allocation Dashboard</h1>
        <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
          Semantic embeddings + Hungarian bipartite assignment + AI reasoning
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/history"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-800 transition-colors"
          style={{
            background: 'hsl(217 30% 11%)',
            border: '1px solid hsl(217 25% 18%)',
            color: 'hsl(215 20% 70%)',
          }}
        >
          <History size={12} className="text-emerald-400" />
          <span>History ({sessionHistory.length})</span>
        </Link>
        {lockedAssignments.length > 0 && (
          <div
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{
              background: 'hsl(217 91% 60% / 0.1)',
              border: '1px solid hsl(217 91% 60% / 0.3)',
              color: 'hsl(217 91% 65%)',
            }}
          >
            <Lock size={12} />
            <span>{lockedAssignments.length} locked</span>
          </div>
        )}
        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
          style={{
            background: 'hsl(217 30% 11%)',
            border: '1px solid hsl(217 25% 18%)',
            color: 'hsl(215 20% 55%)',
          }}
        >
          <RefreshCw size={12} />
          <span>{formatRelativeOrIso(lastRunTimestamp)}</span>
        </div>
        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
          style={{
            background: backendConnected ? 'hsl(160 84% 39% / 0.1)' : 'hsl(38 92% 50% / 0.1)',
            border: backendConnected
              ? '1px solid hsl(160 84% 39% / 0.3)'
              : '1px solid hsl(38 92% 50% / 0.3)',
            color: backendConnected ? 'hsl(160 84% 39%)' : 'hsl(38 92% 55%)',
          }}
        >
          <Zap size={12} />
          <span>
            {diagnostics
              ? `${diagnostics.elapsed_ms}ms · ${diagnostics.reasoning_provider}`
              : backendConnected
                ? 'Engine Ready'
                : 'Backend Offline'}
          </span>
        </div>
      </div>
    </div>
  );
}
