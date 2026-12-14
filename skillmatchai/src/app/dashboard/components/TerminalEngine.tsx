'use client';
import React, { useState, useEffect, useRef } from 'react';
import { Terminal, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import {
  LockedAssignment,
  ScoringSettings,
  TaskPayload,
  VolunteerPayload,
  optimizeAllocationStream,
} from '@/lib/api';
import { useAllocation } from '@/lib/AllocationContext';

interface TerminalStep {
  id: string;
  text: string;
  type: 'info' | 'success' | 'warn' | 'done' | 'error';
}

interface TerminalEngineProps {
  volunteers: VolunteerPayload[];
  tasks: TaskPayload[];
  lockedAssignments: LockedAssignment[];
  scoringSettings: ScoringSettings;
  onComplete: () => void;
  onError: (msg: string) => void;
}

export default function TerminalEngine({
  volunteers,
  tasks,
  lockedAssignments,
  scoringSettings,
  onComplete,
  onError,
}: TerminalEngineProps) {
  const [visibleSteps, setVisibleSteps] = useState<TerminalStep[]>([
    {
      id: 'init',
      text: `Initializing SkillMatch Hybrid Engine (${volunteers.length} volunteers · ${tasks.length} tasks)...`,
      type: 'info',
    },
  ]);
  const [activeStep, setActiveStep] = useState<string | null>('init');
  const [progress, setProgress] = useState(5);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { applyAllocationResponse, dispatchPriorityCalls, setLoading, setError } = useAllocation();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    async function executeStream() {
      try {
        const response = await optimizeAllocationStream(
          volunteers,
          tasks,
          (evt) => {
            if (cancelled) return;
            if (evt.type === 'stage') {
              const id = `stage-${evt.stage}-${Date.now()}`;
              setActiveStep(id);
              setProgress(evt.progress);
              setVisibleSteps((prev) => [...prev, { id, text: evt.message, type: 'info' }]);
            }
          },
          lockedAssignments,
          scoringSettings
        );

        if (cancelled) return;

        if ('error' in response) {
          setFailed(true);
          setLoading(false);
          setError(response.message);
          setVisibleSteps((prev) => [
            ...prev,
            { id: 'step-error', text: `ERROR: ${response.message}`, type: 'error' },
          ]);
          onError(response.message);
          return;
        }

        applyAllocationResponse(response, volunteers, tasks);
        setLoading(false);
        setError(null);

        const matched = response.diagnostics.matched_count;
        const unmatched = response.diagnostics.unmatched_count;

        setVisibleSteps((prev) => [
          ...prev,
          {
            id: 'step-diag',
            text: `Solver: ${response.diagnostics.solver} | Embeddings: ${response.diagnostics.embedding_provider} | Reasoning: ${response.diagnostics.reasoning_provider}`,
            type: 'success',
          },
          {
            id: 'step-matches',
            text: `Resolved ${matched} optimal matches (avg confidence ${response.diagnostics.avg_confidence}%) in ${response.diagnostics.elapsed_ms}ms`,
            type: 'success',
          },
          ...(unmatched > 0
            ? [
                {
                  id: 'step-warn',
                  text: `WARNING: ${unmatched} task(s) unmatched — skill gap or availability constraint`,
                  type: 'warn' as const,
                },
              ]
            : []),
          {
            id: 'step-done',
            text: `Matchmaking complete. ${response.allocations.length} allocations persisted.`,
            type: 'done',
          },
        ]);
        setProgress(100);
        setDone(true);

        if (scoringSettings.auto_call_on_match) {
          setVisibleSteps((prev) => [
            ...prev,
            {
              id: 'step-autocall',
              text: `Auto-Call enabled (${scoringSettings.disaster_severity}) — triggering priority alert calls...`,
              type: 'info',
            },
          ]);
          void dispatchPriorityCalls({
            disaster_severity: scoringSettings.disaster_severity,
            disaster_name: scoringSettings.disaster_name,
          });
        }

        setTimeout(() => {
          if (!cancelled) onComplete();
        }, 750);
      } catch {
        if (cancelled) return;
        setFailed(true);
        setLoading(false);
        setError('Could not reach backend server.');
        setVisibleSteps((prev) => [
          ...prev,
          {
            id: 'step-error',
            text: 'ERROR: Could not reach backend. Verify FastAPI server is running.',
            type: 'error',
          },
        ]);
        onError('Could not reach backend. Verify FastAPI server is running.');
      }
    }

    void executeStream();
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
            v2.0 Live SSE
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
          minHeight: '200px',
        }}
      >
        <div className="mb-2" style={{ color: 'hsl(215 20% 40%)' }}>
          # Live Backend Pipeline — {volunteers.length} volunteers · {tasks.length} tasks
        </div>
        {visibleSteps.map((step) => (
          <div key={step.id} className={`flex items-start gap-2 mb-1 ${getStepColor(step.type)}`}>
            <span className="shrink-0 w-3 text-center">{getStepPrefix(step.type)}</span>
            <span>{step.text}</span>
            {activeStep === step.id && !done && !failed && <span className="terminal-cursor" />}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
