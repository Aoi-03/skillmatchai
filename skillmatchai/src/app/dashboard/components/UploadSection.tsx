'use client';
import React, { useState, useRef, useCallback } from 'react';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  X,
  Play,
  ChevronRight,
  Sparkles,
  Plus,
  UserPlus,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import TerminalEngine from './TerminalEngine';
import {
  downloadTextFile,
  parseTasks,
  parseVolunteers,
  tasksToCSV,
  volunteersToCSV,
} from '@/lib/api';
import { useAllocation } from '@/lib/AllocationContext';
import { TaskModal, VolunteerModal } from '@/components/QuickAddModals';
import { HOOGHLY_SAMPLE_TASKS, HOOGHLY_SAMPLE_VOLUNTEERS } from '@/lib/mockData';

interface FileMeta {
  name: string | null;
  error: string | null;
  status: 'idle' | 'success' | 'error';
}

function FileUploadZone({
  label,
  description,
  recordCount,
  meta,
  onFileAccepted,
  onClear,
}: {
  label: string;
  description: string;
  recordCount: number;
  meta: FileMeta;
  onFileAccepted: (file: File) => void;
  onClear: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) onFileAccepted(file);
    },
    [onFileAccepted]
  );

  const hasData = recordCount > 0;
  const isError = meta.status === 'error';

  return (
    <div className="flex-1 min-w-0">
      <p
        className="text-xs font-semibold uppercase tracking-widest mb-2"
        style={{ color: 'hsl(215 20% 55%)' }}
      >
        {label}
      </p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`relative rounded-xl border-2 border-dashed p-4 transition-all duration-200 cursor-pointer ${
          hasData
            ? 'border-emerald-500/50 bg-emerald-950/20'
            : isError
              ? 'border-red-500/50 bg-red-950/10'
              : dragging
                ? 'border-emerald-400 bg-emerald-950/20 scale-[1.01]'
                : 'border-slate-700 hover:border-slate-500 bg-navy-800/30'
        }`}
        style={{ minHeight: '112px' }}
        role="button"
        tabIndex={0}
        aria-label={`Upload ${label}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFileAccepted(f);
            e.target.value = '';
          }}
          aria-label={`File input for ${label}`}
        />
        {hasData ? (
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} className="text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-emerald-300 truncate">
                {meta.name ?? 'Active workspace dataset'}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 60%)' }}>
                {recordCount} record{recordCount === 1 ? '' : 's'} loaded
              </p>
              <p className="text-xs mt-1 font-mono" style={{ color: 'hsl(160 84% 39%)' }}>
                ✓ Click to replace CSV/JSON
              </p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClear();
              }}
              className="p-1 rounded hover:bg-slate-700 transition-colors"
              aria-label="Clear dataset"
            >
              <X size={14} className="text-slate-400" />
            </button>
          </div>
        ) : isError ? (
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-300">Upload Failed</p>
              <p className="text-xs mt-0.5 text-red-400">{meta.error}</p>
              <p className="text-xs mt-1" style={{ color: 'hsl(215 20% 55%)' }}>
                Click to try again
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center gap-1.5 py-1">
            <div
              className={`p-2 rounded-lg transition-colors ${dragging ? 'bg-emerald-500/20' : 'bg-slate-800'}`}
            >
              <Upload size={17} className={dragging ? 'text-emerald-400' : 'text-slate-400'} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-300">
                {dragging ? 'Drop to upload' : 'Drop CSV/JSON here'}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
                {description}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function UploadSection() {
  const {
    volunteers,
    tasks,
    results,
    feedbackHistory,
    setVolunteers,
    setTasks,
    addVolunteer,
    addTask,
    loadDisasterSample,
  } = useAllocation();

  const [volMeta, setVolMeta] = useState<FileMeta>({ name: null, error: null, status: 'idle' });
  const [taskMeta, setTaskMeta] = useState<FileMeta>({ name: null, error: null, status: 'idle' });
  const [engineRunning, setEngineRunning] = useState(false);
  const [showVolModal, setShowVolModal] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);

  const handleFileAccepted = async (
    file: File,
    setter: React.Dispatch<React.SetStateAction<FileMeta>>,
    type: 'volunteer' | 'task',
    label: string
  ) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.json')) {
      setter({ name: file.name, error: 'Only CSV and JSON files are accepted.', status: 'error' });
      return;
    }
    const text = await file.text();
    if (!text.trim()) {
      setter({ name: file.name, error: 'File is empty.', status: 'error' });
      return;
    }
    try {
      if (type === 'volunteer') {
        const parsed = parseVolunteers(text, file.name);
        if (parsed.length === 0) throw new Error('No valid volunteer records found.');
        setVolunteers(parsed);
        setter({ name: file.name, error: null, status: 'success' });
      } else {
        const parsed = parseTasks(text, file.name);
        if (parsed.length === 0) throw new Error('No valid task records found.');
        setTasks(parsed);
        setter({ name: file.name, error: null, status: 'success' });
      }
      toast.success(`${label} loaded`, {
        description: `${file.name} parsed successfully`,
        duration: 3500,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to parse file.';
      setter({ name: file.name, error: msg, status: 'error' });
    }
  };

  const handleLoadSample = () => {
    loadDisasterSample();
    setVolMeta({ name: 'hooghly_nadia_volunteers.sample', error: null, status: 'success' });
    setTaskMeta({ name: 'hooghly_nadia_relief_tasks.sample', error: null, status: 'success' });
    toast.success('Hooghly & Nadia Flood Relief scenario loaded', {
      description:
        '12 volunteers and 8 critical/high disaster tasks ready. Click Run Optimization Engine.',
      duration: 4500,
    });
  };

  const handleDownloadSamples = () => {
    downloadTextFile(volunteersToCSV(HOOGHLY_SAMPLE_VOLUNTEERS), 'hooghly_volunteers.csv');
    downloadTextFile(tasksToCSV(HOOGHLY_SAMPLE_TASKS), 'hooghly_tasks.csv');
    toast.success('Sample CSVs downloaded');
  };

  const canRun = volunteers.length > 0 && tasks.length > 0;

  const handleRunEngine = () => {
    if (!canRun) {
      toast.error('Data required', {
        description: 'Load the Hooghly sample, add tasks/volunteers, or upload CSVs first.',
      });
      return;
    }
    setEngineRunning(true);
  };

  if (engineRunning) {
    return (
      <TerminalEngine
        volunteers={volunteers}
        tasks={tasks}
        onComplete={() => {
          setEngineRunning(false);
          toast.success('Allocation complete', {
            description: 'Review teams, backups, and dispatch alerts below.',
          });
        }}
        onError={(msg) => {
          setEngineRunning(false);
          toast.error('Optimization failed', { description: msg, duration: 7000 });
        }}
      />
    );
  }

  return (
    <>
      <div
        className="rounded-xl p-5 mb-6"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Data Ingestion &amp; Quick Entry</h2>
            <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
              Upload CSV/JSON rosters, add tasks in 10 seconds, or load the Hooghly/Nadia flood
              relief scenario
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleLoadSample}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all hover:brightness-110 active:scale-95"
              style={{
                background: 'hsl(38 92% 50% / 0.14)',
                border: '1px solid hsl(38 92% 50% / 0.35)',
                color: '#fbbf24',
              }}
            >
              <Sparkles size={13} />
              Load Hooghly Flood Sample
            </button>
            <button
              onClick={() => setShowTaskModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            >
              <Plus size={13} className="text-emerald-400" />
              Quick Add Task
            </button>
            <button
              onClick={() => setShowVolModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            >
              <UserPlus size={13} className="text-sky-400" />
              Quick Add Volunteer
            </button>
            <button
              onClick={handleDownloadSamples}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              title="Download Hooghly sample CSV templates"
            >
              <Download size={13} />
              CSV Templates
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-4 mb-4">
          <FileUploadZone
            label="Volunteer Roster"
            description="id, name, skills, availability, location, certifications"
            recordCount={volunteers.length}
            meta={volMeta}
            onFileAccepted={(f) =>
              handleFileAccepted(f, setVolMeta, 'volunteer', 'Volunteer Roster')
            }
            onClear={() => {
              setVolunteers([]);
              setVolMeta({ name: null, error: null, status: 'idle' });
            }}
          />
          <div className="hidden md:flex items-center justify-center shrink-0">
            <ChevronRight size={18} style={{ color: 'hsl(215 20% 40%)' }} />
          </div>
          <FileUploadZone
            label="Task Database"
            description="id, title, required_skills, urgency_level, location, volunteers_needed"
            recordCount={tasks.length}
            meta={taskMeta}
            onFileAccepted={(f) => handleFileAccepted(f, setTaskMeta, 'task', 'Task Database')}
            onClear={() => {
              setTasks([]);
              setTaskMeta({ name: null, error: null, status: 'idle' });
            }}
          />
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <div
            className="flex flex-wrap items-center gap-4 text-xs"
            style={{ color: 'hsl(215 20% 55%)' }}
          >
            <div className="flex items-center gap-1.5">
              <FileText size={12} />
              <span>
                Volunteers:{' '}
                <span className={volunteers.length > 0 ? 'text-emerald-400 font-medium' : ''}>
                  {volunteers.length > 0 ? `${volunteers.length} ready` : 'None'}
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <FileText size={12} />
              <span>
                Tasks:{' '}
                <span className={tasks.length > 0 ? 'text-emerald-400 font-medium' : ''}>
                  {tasks.length > 0 ? `${tasks.length} queued` : 'None'}
                </span>
              </span>
            </div>
            {feedbackHistory.length > 0 && (
              <span className="px-2 py-0.5 rounded bg-sky-950/60 text-sky-300 border border-sky-500/30">
                {feedbackHistory.length} feedback rule{feedbackHistory.length === 1 ? '' : 's'}{' '}
                active
              </span>
            )}
            {results.length > 0 && (
              <span className="text-emerald-400 font-mono">
                ✓ {results.length} allocations loaded
              </span>
            )}
          </div>

          <button
            onClick={handleRunEngine}
            disabled={!canRun}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
              canRun
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95 shadow-lg shadow-emerald-900/40'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Play size={14} />
            Run Hybrid Matchmaking Engine
          </button>
        </div>
      </div>

      <VolunteerModal
        open={showVolModal}
        onClose={() => setShowVolModal(false)}
        onSave={(vol) => {
          addVolunteer(vol);
          toast.success(`Added volunteer ${vol.name}`);
        }}
      />
      <TaskModal
        open={showTaskModal}
        onClose={() => setShowTaskModal(false)}
        onSave={(task) => {
          addTask(task);
          toast.success(`Added task "${task.title}"`);
        }}
      />
    </>
  );
}
