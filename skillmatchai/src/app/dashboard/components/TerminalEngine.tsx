'use client';
import React, { useState, useEffect, useRef } from 'react';
import { Terminal, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import { VolunteerPayload, TaskPayload, optimizeAllocation } from '@/lib/api';
import { useAllocation, mapToMatchResult } from '@/lib/AllocationContext';

interface TerminalStep {
  id: string;
  text: string;
  type: 'info' | 'success' | 'warn' | 'done' | 'error';
}

interface TerminalEngineProps {
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  onComplete: () => void;
  onError: (msg: string) => void;
}

export default function TerminalEngine({
  volunteers,
  tasks,
  onComplete,
  onError,
}: TerminalEngineProps) {
  const [visibleSteps, setVisibleSteps] = useState<TerminalStep[]>([]);
  const [progress, setProgress] = useState(10);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const {
    feedbackHistory,
    options,
    setResults,
    setShortageAlerts,
    setStageMetrics,
    setLastRunAt,
    setLoading,
    setError,
  } = useAllocation();

  useEffect(() => {
    let cancelled = false;

    const pushStep = (step: TerminalStep, pct: number) => {
      if (cancelled) return;
      setVisibleSteps((prev) => [...prev, step]);
      setProgress(pct);
    };

    const runPipeline = async () => {
      setLoading(true);
      setVisibleSteps([]);

      const availCount = volunteers.filter(
        (v) =>
          !['on-leave', 'on leave', 'unavailable', 'no-show', 'busy'].includes(
            v.availability.toLowerCase()
          )
      ).length;

      pushStep(
        { id: 'init', text: 'Starting SkillMatch Hybrid Optimizer v2.0...', type: 'info' },
        15
      );
      pushStep(
        {
          id: 'ingest',
          text: `Ingested ${volunteers.length} volunteers (${availCount} available) & ${tasks.length} tasks`,
          type: 'success',
        },
        30
      );
      pushStep(
        {
          id: 'constraints',
          text: `Enforcing constraints: availability filter${options.strict_certification ? ', safety certification gate' : ''}${options.prefer_local_zone ? ', Hooghly/Nadia zone proximity' : ''}${feedbackHistory.length > 0 ? `, ${feedbackHistory.length} coordinator feedback rule(s)` : ''}`,
          type: 'info',
        },
        50
      );
      pushStep(
        {
          id: 'dispatch',
          text: options.offline_mode
            ? 'Offline Disaster Mode enabled — solving locally with deterministic optimizer...'
            : 'Shortlisting Top-K candidates and calling Gemini 2.0 Flash (Groq + deterministic fallback ready)...',
          type: 'info',
        },
        70
      );

      const response = await optimizeAllocation(volunteers, tasks, feedbackHistory, options);
      if (cancelled) return;

      if ('error' in response) {
        setFailed(true);
        setLoading(false);
        setError(response.message);
        pushStep({ id: 'err', text: `ERROR: ${response.message}`, type: 'error' }, 100);
        onError(response.message);
        return;
      }

      const metrics = response.stage_metrics;
      const alerts = response.shortage_alerts ?? [];
      const mapped = response.allocations.map((a) =>
        mapToMatchResult(a, tasks, volunteers, feedbackHistory)
      );

      setResults(mapped);
      setShortageAlerts(alerts);
      setStageMetrics(metrics ?? null);
      setLastRunAt(new Date().toISOString());
      setLoading(false);
      setError(null);

      if (metrics) {
        pushStep(
          {
            id: 'telemetry',
            text: `Stage metrics: ${metrics.shortlisted_pairs}/${metrics.candidates_evaluated} pairs shortlisted · engine=${metrics.engine_mode}${metrics.cached ? ' (cached)' : ''} · ${metrics.duration_ms}ms`,
            type: 'success',
          },
          88
        );
      }

      const matched = mapped.filter((r) => r.status !== 'unmatched').length;
      const unmatched = mapped.filter((r) => r.status === 'unmatched').length;

      pushStep(
        {
          id: 'resolved',
          text: `Allocated ${matched} of ${mapped.length} tasks with Top-3 backup queues generated`,
          type: 'success',
        },
        95
      );

      if (alerts.length > 0 || unmatched > 0) {
        pushStep(
          {
            id: 'warn',
            text: `ALERT: ${alerts.length || unmatched} staffing/certification gap(s) flagged for coordinator review`,
            type: 'warn',
          },
          98
        );
      }

      pushStep(
        { id: 'done', text: 'Optimization complete. Opening live results...', type: 'done' },
        100
      );
      setDone(true);

      setTimeout(() => {
        if (!cancelled) onComplete();
      }, 650);
    };

    runPipeline();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleSteps]);

  const getStepColor = (type: string) => {
    switch (type) {
      case 'success':
        return 'text-emerald-400';
      case 'warn':
        return 'text-amber-400';
      case 'done':
        return 'text-emerald-300';
      case 'error':
        return 'text-red-400';
      default:
        return 'text-slate-300';
    }
  };

  const getStepPrefix = (type: string) => {
    switch (type) {
      case 'success':
        return '✓';
      case 'warn':
        return '⚠';
      case 'done':
        return '●';
      case 'error':
        return '✗';
      default:
        return '›';
    }
  };

  return (
    <div
      className="rounded-xl p-5 mb-6"
      style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Terminal size={16} className="text-emerald-400" />
          <span className="text-sm font-semibold text-white font-mono">
            SkillMatch Hybrid Engine
          </span>
          <span
            className="text-xs px-2 py-0.5 rounded font-mono"
            style={{
              background: 'hsl(160 84% 39% / 0.1)',
              color: 'hsl(160 84% 39%)',
              border: '1px solid hsl(160 84% 39% / 0.2)',
            }}
          >
            v2.0
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!done && !failed && <Loader2 size={14} className="text-emerald-400 animate-spin" />}
          {done && <CheckCircle2 size={14} className="text-emerald-400" />}
          {failed && <AlertTriangle size={14} className="text-red-400" />}
          <span
            className="text-xs font-mono font-medium"
            style={{
              color: failed ? 'hsl(0 72% 60%)' : done ? 'hsl(160 84% 39%)' : 'hsl(215 20% 55%)',
            }}
          >
            {failed ? 'FAILED' : done ? 'COMPLETE' : `${progress}%`}
          </span>
        </div>
      </div>

      <div className="w-full h-1 rounded-full mb-4" style={{ background: 'hsl(217 25% 18%)' }}>
        <div
          className="h-1 rounded-full transition-all duration-300 ease-out"
          style={{ width: `${progress}%`, background: failed ? '#ef4444' : 'hsl(160 84% 39%)' }}
        />
      </div>

      <div
        className="rounded-lg p-4 font-mono text-xs leading-relaxed overflow-y-auto"
        style={{
          background: 'hsl(222 47% 8%)',
          border: '1px solid hsl(217 25% 15%)',
          maxHeight: '240px',
          minHeight: '180px',
        }}
      >
        <div className="mb-2" style={{ color: 'hsl(215 20% 45%)' }}>
          # Real-time Pipeline Execution — {volunteers.length} volunteers · {tasks.length} tasks
        </div>
        {visibleSteps.map((step) => (
          <div key={step.id} className={`flex items-start gap-2 mb-1.5 ${getStepColor(step.type)}`}>
            <span className="shrink-0 w-3 text-center">{getStepPrefix(step.type)}</span>
            <span>{step.text}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
