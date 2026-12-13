'use client';
import React from 'react';
import { Zap, Clock, Shield, Languages } from 'lucide-react';
import { useAllocation } from '@/lib/AllocationContext';
import { DispatchLanguage } from '@/lib/mockData';

const LANG_OPTIONS: { code: DispatchLanguage; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'bn', label: 'বাংলা' },
  { code: 'hi', label: 'हिन्दी' },
];

export default function DashboardHeader() {
  const { campaignName, lastRunAt, stageMetrics, options, dispatchLang, setDispatchLang } =
    useAllocation();

  const formattedLastRun = lastRunAt
    ? new Date(lastRunAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Not run yet';

  const modeBadge = options.offline_mode
    ? 'Offline Solver'
    : stageMetrics?.engine_mode === 'gemini'
      ? `Gemini (${stageMetrics.duration_ms}ms)`
      : stageMetrics?.engine_mode === 'groq'
        ? `Groq Failover (${stageMetrics.duration_ms}ms)`
        : stageMetrics?.engine_mode === 'deterministic_fallback'
          ? `Deterministic (${stageMetrics.duration_ms}ms)`
          : 'Hybrid AI Ready';

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span
            className="text-xs font-mono font-medium uppercase tracking-wider"
            style={{ color: 'hsl(160 84% 39%)' }}
          >
            {campaignName}
          </span>
        </div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">
          Disaster &amp; Relief Allocation Dashboard
        </h1>
        <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
          Constraint-verified, zone-aware volunteer matching with instant backup dispatch
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Dispatch Language Switcher */}
        <div
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs"
          style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          title="Dispatch message language"
        >
          <Languages size={12} className="text-slate-400 mr-1" />
          {LANG_OPTIONS.map((l) => (
            <button
              key={l.code}
              onClick={() => setDispatchLang(l.code)}
              className={`px-2 py-0.5 rounded font-medium transition-colors ${
                dispatchLang === l.code
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
          style={{
            background: 'hsl(217 30% 11%)',
            border: '1px solid hsl(217 25% 18%)',
            color: 'hsl(215 20% 60%)',
          }}
        >
          <Clock size={12} />
          <span>Last run: {formattedLastRun}</span>
        </div>

        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
          style={{
            background: 'hsl(160 84% 39% / 0.1)',
            border: '1px solid hsl(160 84% 39% / 0.3)',
            color: 'hsl(160 84% 39%)',
          }}
        >
          {options.offline_mode ? <Shield size={12} /> : <Zap size={12} />}
          <span>{modeBadge}</span>
        </div>
      </div>
    </div>
  );
}
