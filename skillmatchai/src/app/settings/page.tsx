'use client';
import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAllocation } from '@/lib/AllocationContext';
import { DEFAULT_SCORING_SETTINGS, DisasterSeverity, ScoringSettings } from '@/lib/api';
import { Settings, Save, RotateCcw, Cpu, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function SettingsPage() {
  const { scoringSettings, updateScoringSettings, providerStatus, backendConnected } =
    useAllocation();
  const [draft, setDraft] = useState<ScoringSettings>({
    ...DEFAULT_SCORING_SETTINGS,
    ...scoringSettings,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      ...DEFAULT_SCORING_SETTINGS,
      ...scoringSettings,
      auto_call_on_match: Boolean(scoringSettings.auto_call_on_match),
      disaster_name: scoringSettings.disaster_name ?? DEFAULT_SCORING_SETTINGS.disaster_name,
      disaster_severity:
        scoringSettings.disaster_severity ?? DEFAULT_SCORING_SETTINGS.disaster_severity,
    });
  }, [scoringSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const savedRemote = await updateScoringSettings(draft);
    setSaving(false);
    toast.success('Settings saved', {
      description: savedRemote
        ? 'Persisted to backend SQLite store.'
        : 'Saved for this browser session (backend offline).',
    });
  };

  const handleReset = async () => {
    setDraft(DEFAULT_SCORING_SETTINGS);
    await updateScoringSettings(DEFAULT_SCORING_SETTINGS);
    toast.info('Reset to default scoring weights');
  };

  return (
    <AppLayout>
      <div className="min-h-screen px-6 py-6 xl:px-8 2xl:px-10 max-w-screen-xl">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Settings size={16} className="text-emerald-400" />
              <span
                className="text-xs font-mono font-medium uppercase tracking-widest"
                style={{ color: 'hsl(160 84% 39%)' }}
              >
                Engine Configuration
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-white tracking-tight">
              Campaign &amp; Scoring Settings
            </h1>
            <p className="text-sm mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
              Configure optimization weights, feasibility thresholds, and AI reasoning providers
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSave}
            className="lg:col-span-2 rounded-xl p-6 space-y-6"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          >
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Active Campaign Name
              </label>
              <input
                type="text"
                value={draft.campaign_name}
                onChange={(e) => setDraft({ ...draft, campaign_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-navy-900 border border-slate-700 text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-medium">Skill Weight</span>
                  <span className="font-mono text-emerald-400">
                    {Math.round(draft.skill_weight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.skill_weight}
                  onChange={(e) => setDraft({ ...draft, skill_weight: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-medium">Urgency Priority Boost</span>
                  <span className="font-mono text-emerald-400">
                    {Math.round(draft.urgency_weight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.urgency_weight}
                  onChange={(e) => setDraft({ ...draft, urgency_weight: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-medium">Operational Fit Weight</span>
                  <span className="font-mono text-emerald-400">
                    {Math.round(draft.operational_weight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.operational_weight}
                  onChange={(e) =>
                    setDraft({ ...draft, operational_weight: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Matched Threshold ({draft.matched_threshold}%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={draft.matched_threshold}
                  onChange={(e) =>
                    setDraft({ ...draft, matched_threshold: Number(e.target.value) || 75 })
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm bg-navy-900 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Minimum Feasible Cutoff ({draft.min_feasible_score}%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={draft.min_feasible_score}
                  onChange={(e) =>
                    setDraft({ ...draft, min_feasible_score: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm bg-navy-900 border border-slate-700 text-white"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'hsl(217 25% 18%)' }}>
              <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                <span>Strict Availability Filter (exclude assigned / on-leave volunteers)</span>
                <input
                  type="checkbox"
                  checked={draft.strict_availability}
                  onChange={(e) => setDraft({ ...draft, strict_availability: e.target.checked })}
                  className="rounded accent-emerald-500"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                <span>Strict Location Matching (require same city or Remote task)</span>
                <input
                  type="checkbox"
                  checked={draft.strict_location}
                  onChange={(e) => setDraft({ ...draft, strict_location: e.target.checked })}
                  className="rounded accent-emerald-500"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                <span>
                  Enable LLM Reasoning Enrichment (Gemini / Groq + deterministic fallback)
                </span>
                <input
                  type="checkbox"
                  checked={draft.use_llm_reasoning}
                  onChange={(e) => setDraft({ ...draft, use_llm_reasoning: e.target.checked })}
                  className="rounded accent-emerald-500"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                <span>Auto-Call Volunteers After Matchmaking</span>
                <input
                  type="checkbox"
                  checked={Boolean(draft.auto_call_on_match)}
                  onChange={(e) => setDraft({ ...draft, auto_call_on_match: e.target.checked })}
                  className="rounded accent-rose-500"
                />
              </label>
            </div>

            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t"
              style={{ borderColor: 'hsl(217 25% 18%)' }}
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Default Disaster / Incident Name
                </label>
                <input
                  type="text"
                  value={draft.disaster_name ?? ''}
                  onChange={(e) => setDraft({ ...draft, disaster_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-navy-900 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Default Disaster Severity
                </label>
                <select
                  value={draft.disaster_severity ?? 'Severe'}
                  onChange={(e) =>
                    setDraft({ ...draft, disaster_severity: e.target.value as DisasterSeverity })
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm bg-navy-900 border border-slate-700 text-white"
                >
                  <option value="Catastrophic">Catastrophic</option>
                  <option value="Severe">Severe</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Minor">Minor</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <RotateCcw size={13} />
                Reset Defaults
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <Save size={14} />
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </form>

          <div
            className="rounded-xl p-6 space-y-4 h-fit"
            style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
          >
            <div className="flex items-center gap-2">
              <Cpu size={16} className="text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Runtime Provider Status</h2>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {backendConnected ? (
                <CheckCircle2 size={14} className="text-emerald-400" />
              ) : (
                <AlertCircle size={14} className="text-amber-400" />
              )}
              <span className={backendConnected ? 'text-emerald-300' : 'text-amber-300'}>
                {backendConnected ? 'FastAPI Backend Connected' : 'Backend Unreachable'}
              </span>
            </div>

            {providerStatus ? (
              <div className="space-y-2 text-xs text-slate-300 font-mono pt-2 border-t border-slate-800">
                <div className="flex justify-between">
                  <span className="text-slate-500">Embeddings</span>
                  <span>{providerStatus.embedding_provider}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Vector Dim</span>
                  <span>{providerStatus.embedding_dim}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Primary LLM</span>
                  <span>
                    {providerStatus.primary_llm} (
                    {providerStatus.gemini_configured ? 'key set' : 'no key'})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Fallback LLM</span>
                  <span>
                    {providerStatus.fallback_llm} (
                    {providerStatus.groq_configured ? 'key set' : 'no key'})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Calling Agent</span>
                  <span>
                    {providerStatus.twilio_configured
                      ? 'Twilio Live'
                      : providerStatus.bland_configured
                        ? 'Bland AI Live'
                        : 'Voice Simulator + TTS'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">API Auth</span>
                  <span>{providerStatus.auth_enabled ? 'Enabled' : 'Open (Dev)'}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Start `uvicorn main:app --port 8000` inside `skillmatchai-backend` to view live
                provider readiness.
              </p>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
