'use client';
import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import {
  Settings,
  ShieldCheck,
  WifiOff,
  MapPin,
  Users,
  RefreshCw,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAllocation } from '@/lib/AllocationContext';
import { checkBackendHealth, HealthResponse } from '@/lib/api';

export default function SettingsPage() {
  const {
    campaignName,
    setCampaignName,
    dispatchLang,
    setDispatchLang,
    options,
    setOptions,
    feedbackHistory,
    resetWorkspace,
  } = useAllocation();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const probeHealth = async () => {
    setCheckingHealth(true);
    const res = await checkBackendHealth();
    setHealth(res);
    setCheckingHealth(false);
  };

  useEffect(() => {
    probeHealth();
  }, []);

  return (
    <AppLayout>
      <div className="min-h-screen px-6 py-6 xl:px-8 2xl:px-10 max-w-4xl">
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-1">
            <Settings size={16} className="text-emerald-400" />
            <span
              className="text-xs font-mono font-medium uppercase tracking-widest"
              style={{ color: 'hsl(160 84% 39%)' }}
            >
              Engine &amp; Field Operations
            </span>
          </div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">Platform Settings</h1>
          <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
            Configure optimization constraints, offline fallback mode, and regional dispatch
            defaults
          </p>
        </div>

        {/* Campaign & Dispatch Preferences */}
        <div
          className="rounded-xl p-5 mb-5 space-y-4"
          style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
        >
          <h2 className="text-sm font-semibold text-white">Campaign &amp; Dispatch Language</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Active Relief Campaign Title
              </label>
              <input
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm text-white outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Default WhatsApp / SMS Dispatch Language
              </label>
              <select
                value={dispatchLang}
                onChange={(e) => setDispatchLang(e.target.value as 'en' | 'bn' | 'hi')}
                className="w-full px-3 py-2 rounded-lg text-sm text-white outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              >
                <option value="en">English (EN)</option>
                <option value="bn">Bengali (বাংলা)</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Optimization Constraints */}
        <div
          className="rounded-xl p-5 mb-5 space-y-4"
          style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
        >
          <h2 className="text-sm font-semibold text-white">
            Optimization &amp; Safety Constraints
          </h2>

          <label
            className="flex items-start justify-between gap-4 p-3 rounded-lg cursor-pointer hover:bg-white/[0.02]"
            style={{ background: 'hsl(222 47% 8%)' }}
          >
            <div className="flex items-start gap-3">
              <WifiOff size={16} className="text-amber-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  Offline Deterministic Disaster Mode
                </p>
                <p className="text-xs text-slate-400">
                  Bypass cloud LLMs and solve locally using the constraint-verified deterministic
                  optimizer (ideal during connectivity blackouts).
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={options.offline_mode}
              onChange={(e) => setOptions({ offline_mode: e.target.checked })}
              className="mt-1 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
          </label>

          <label
            className="flex items-start justify-between gap-4 p-3 rounded-lg cursor-pointer hover:bg-white/[0.02]"
            style={{ background: 'hsl(222 47% 8%)' }}
          >
            <div className="flex items-start gap-3">
              <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  Strict Safety &amp; Certification Gate
                </p>
                <p className="text-xs text-slate-400">
                  Prevent uncertified volunteers from being assigned to MBBS triage, phlebotomy, or
                  swift-water rescue tasks.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={options.strict_certification}
              onChange={(e) => setOptions({ strict_certification: e.target.checked })}
              className="mt-1 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
          </label>

          <label
            className="flex items-start justify-between gap-4 p-3 rounded-lg cursor-pointer hover:bg-white/[0.02]"
            style={{ background: 'hsl(222 47% 8%)' }}
          >
            <div className="flex items-start gap-3">
              <MapPin size={16} className="text-sky-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  Prioritize Local Block / Zone Proximity
                </p>
                <p className="text-xs text-slate-400">
                  Weight Hooghly &amp; Nadia block proximity heavily to reduce flood travel delays.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={options.prefer_local_zone}
              onChange={(e) => setOptions({ prefer_local_zone: e.target.checked })}
              className="mt-1 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
          </label>

          <label
            className="flex items-start justify-between gap-4 p-3 rounded-lg cursor-pointer hover:bg-white/[0.02]"
            style={{ background: 'hsl(222 47% 8%)' }}
          >
            <div className="flex items-start gap-3">
              <Users size={16} className="text-purple-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-200">Multi-Volunteer Team Staffing</p>
                <p className="text-xs text-slate-400">
                  Staff tasks up to their full headcount (`volunteers_needed`) instead of
                  restricting to 1-to-1 assignments.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={options.allow_multi_volunteer}
              onChange={(e) => setOptions({ allow_multi_volunteer: e.target.checked })}
              className="mt-1 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
          </label>
        </div>

        {/* Backend Health & Workspace Reset */}
        <div
          className="rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
          style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
        >
          <div>
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 size={15} className={health ? 'text-emerald-400' : 'text-amber-400'} />
              <span className="text-sm font-semibold text-white">
                Backend Status:{' '}
                {health ? `Connected (${health.mode})` : 'Unreachable (Check API URL)'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {health
                ? `Gemini: ${health.gemini_configured ? 'Configured' : 'Not set'} · Groq: ${health.groq_configured ? 'Configured' : 'Not set'} · Offline Fallback: Ready`
                : 'Start FastAPI on port 8000 or check NEXT_PUBLIC_API_URL'}
              {' · '}
              {feedbackHistory.length} coordinator feedback rule(s) stored
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={probeHealth}
              disabled={checkingHealth}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-slate-800"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            >
              <RefreshCw size={13} className={checkingHealth ? 'animate-spin' : ''} />
              Check Health
            </button>
            <button
              onClick={() => {
                resetWorkspace();
                toast.success('Workspace reset');
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-red-950/70 text-red-300 border border-red-500/30 hover:bg-red-900/70"
            >
              <Trash2 size={13} />
              Reset Workspace
            </button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
