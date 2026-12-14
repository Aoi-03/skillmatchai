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
  Database,
  Download,
  UserPlus,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import TerminalEngine from './TerminalEngine';
import {
  TaskPayload,
  UrgencyLevel,
  VolunteerPayload,
  parseVolunteers,
  parseTasks,
  syncVolunteersApi,
  syncTasksApi,
} from '@/lib/api';
import { SAMPLE_TASKS_CSV, SAMPLE_VOLUNTEERS_CSV } from '@/lib/csv';
import { useAllocation } from '@/lib/AllocationContext';

interface FileState {
  file: File | null;
  recordCount: number | null;
  error: string | null;
  status: 'idle' | 'success' | 'error';
}

const INITIAL_FILE_STATE: FileState = {
  file: null,
  recordCount: null,
  error: null,
  status: 'idle',
};

function downloadTemplate(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function FileUploadZone({
  label,
  description,
  state,
  contextCount,
  onFileAccepted,
  onClear,
  onDownloadSample,
}: {
  label: string;
  description: string;
  state: FileState;
  contextCount: number;
  onFileAccepted: (file: File) => void;
  onClear: () => void;
  onDownloadSample: () => void;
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

  const isSuccess = state.status === 'success' || contextCount > 0;
  const isError = state.status === 'error';

  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between mb-2">
        <p
          className="text-xs font-semibold uppercase tracking-widest"
          style={{ color: 'hsl(215 20% 55%)' }}
        >
          {label}
        </p>
        <button
          type="button"
          onClick={onDownloadSample}
          className="flex items-center gap-1 text-[11px] hover:underline"
          style={{ color: 'hsl(160 84% 39%)' }}
        >
          <Download size={11} />
          Sample CSV
        </button>
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isSuccess && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!isSuccess && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`relative rounded-xl border-2 border-dashed p-5 transition-all duration-200 cursor-pointer ${
          isSuccess
            ? 'cursor-default border-emerald-500/50 bg-emerald-950/20'
            : isError
              ? 'border-red-500/50 bg-red-950/10'
              : dragging
                ? 'border-emerald-400 bg-emerald-950/20 scale-[1.01]'
                : 'border-slate-700 hover:border-slate-500 bg-navy-800/30'
        }`}
        style={{ minHeight: '120px' }}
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
        {isSuccess ? (
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} className="text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-emerald-300 truncate">
                {state.file?.name ?? `${label} (Active Workspace)`}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
                {state.recordCount ?? contextCount} records ready
              </p>
              <p className="text-xs mt-1 font-mono" style={{ color: 'hsl(160 84% 39%)' }}>
                ✓ Ready for optimization
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (inputRef.current) inputRef.current.value = '';
                onClear();
              }}
              className="p-1 rounded hover:bg-slate-700 transition-colors"
              aria-label="Remove file"
            >
              <X size={14} className="text-slate-400" />
            </button>
          </div>
        ) : isError ? (
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-300">Upload Failed</p>
              <p className="text-xs mt-0.5 text-red-400">{state.error}</p>
              <p className="text-xs mt-1" style={{ color: 'hsl(215 20% 55%)' }}>
                Click to try again
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center gap-2 py-2">
            <div
              className={`p-2.5 rounded-lg transition-colors ${
                dragging ? 'bg-emerald-500/20' : 'bg-slate-800'
              }`}
            >
              <Upload size={18} className={dragging ? 'text-emerald-400' : 'text-slate-400'} />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-300">
                {dragging ? 'Drop to upload' : 'Drop file here'}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
                {description}
              </p>
            </div>
            <span
              className="text-xs px-2 py-0.5 rounded"
              style={{ background: 'hsl(217 25% 18%)', color: 'hsl(215 20% 55%)' }}
            >
              CSV / JSON
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function UploadSection() {
  const [inputMode, setInputMode] = useState<'single' | 'bulk'>('single');
  const [volunteerFile, setVolunteerFile] = useState<FileState>(INITIAL_FILE_STATE);
  const [taskFile, setTaskFile] = useState<FileState>(INITIAL_FILE_STATE);
  const [engineRunning, setEngineRunning] = useState(false);
  const [engineComplete, setEngineComplete] = useState(false);

  // Single-entry front-side form states
  const [volName, setVolName] = useState('');
  const [volPhone, setVolPhone] = useState('');
  const [volSkills, setVolSkills] = useState('');
  const [volAvailability, setVolAvailability] = useState('available');
  const [volLocation, setVolLocation] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskSkills, setTaskSkills] = useState('');
  const [taskUrgency, setTaskUrgency] = useState<UrgencyLevel>('High');
  const [taskLocation, setTaskLocation] = useState('');

  const {
    volunteers,
    tasks,
    setVolunteers,
    setTasks,
    setResults,
    saveVolunteer,
    removeVolunteer,
    saveTask,
    removeTask,
    loadSampleDataset,
    lockedAssignments,
    scoringSettings,
  } = useAllocation();

  const handleFileAccepted = async (
    file: File,
    setter: React.Dispatch<React.SetStateAction<FileState>>,
    type: 'volunteer' | 'task',
    label: string
  ) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.json')) {
      setter({
        file,
        recordCount: null,
        error: 'Only CSV and JSON files are accepted.',
        status: 'error',
      });
      return;
    }
    const text = await file.text();
    if (!text.trim()) {
      setter({ file, recordCount: null, error: 'File is empty.', status: 'error' });
      return;
    }
    try {
      if (type === 'volunteer') {
        const parsed = parseVolunteers(text, file.name);
        if (parsed.length === 0) throw new Error('No valid records found.');
        setVolunteers(parsed);
        void syncVolunteersApi(parsed);
        setter({ file, recordCount: parsed.length, error: null, status: 'success' });
      } else {
        const parsed = parseTasks(text, file.name);
        if (parsed.length === 0) throw new Error('No valid records found.');
        setTasks(parsed);
        void syncTasksApi(parsed);
        setter({ file, recordCount: parsed.length, error: null, status: 'success' });
      }
      setEngineComplete(false);
      toast.success(`${label} uploaded`, {
        description: `${file.name} parsed successfully`,
        duration: 4000,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to parse file.';
      setter({ file, recordCount: null, error: msg, status: 'error' });
    }
  };

  const handleSingleVolunteerAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const skills = volSkills
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!volName.trim() || skills.length === 0) {
      toast.error('Volunteer name and at least one skill are required.');
      return;
    }
    const newVol: VolunteerPayload = {
      id: `vol-${Date.now().toString(36)}`,
      name: volName.trim(),
      phone_number: volPhone.trim() || undefined,
      skills,
      availability: volAvailability,
      location: volLocation.trim() || undefined,
      max_tasks: 1,
    };
    await saveVolunteer(newVol);
    setVolName('');
    setVolPhone('');
    setVolSkills('');
    setVolLocation('');
    setEngineComplete(false);
    toast.success('Volunteer added to session', { description: newVol.name });
  };

  const handleSingleTaskAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const required_skills = taskSkills
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!taskTitle.trim() || required_skills.length === 0) {
      toast.error('Task title and at least one required skill are needed.');
      return;
    }
    const newTask: TaskPayload = {
      id: `task-${Date.now().toString(36)}`,
      title: taskTitle.trim(),
      required_skills,
      urgency_level: taskUrgency,
      location: taskLocation.trim() || undefined,
      status: 'open',
    };
    await saveTask(newTask);
    setTaskTitle('');
    setTaskSkills('');
    setTaskLocation('');
    setEngineComplete(false);
    toast.success('Task added to session', { description: newTask.title });
  };

  const handleClearWorkspace = () => {
    setVolunteers([]);
    setTasks([]);
    setResults([]);
    setVolunteerFile(INITIAL_FILE_STATE);
    setTaskFile(INITIAL_FILE_STATE);
    setEngineComplete(false);
    void Promise.all([syncVolunteersApi([]), syncTasksApi([])]);
    toast.info('Workspace cleared for fresh entry');
  };

  const canRun = volunteers.length > 0 && tasks.length > 0;

  const handleRunEngine = () => {
    if (!canRun) {
      toast.error('Dataset required', {
        description: 'Add at least 1 volunteer and 1 task (or upload files) before running.',
      });
      return;
    }
    setEngineRunning(true);
    setEngineComplete(false);
  };

  const handleLoadSample = async () => {
    const loaded = await loadSampleDataset();
    setVolunteerFile({
      file: null,
      recordCount: loaded.volunteers.length,
      error: null,
      status: 'success',
    });
    setTaskFile({
      file: null,
      recordCount: loaded.tasks.length,
      error: null,
      status: 'success',
    });
    setEngineComplete(false);
    toast.success('Sample NGO dataset loaded', {
      description: `${loaded.volunteers.length} volunteers and ${loaded.tasks.length} tasks ready.`,
    });
  };

  const handleEngineComplete = () => {
    setEngineRunning(false);
    setEngineComplete(true);
    toast.success('Matchmaking complete', {
      description: 'Optimal allocations saved to session history.',
      duration: 5000,
    });
  };

  const handleEngineError = (msg: string) => {
    setEngineRunning(false);
    toast.error('Allocation failed', { description: msg, duration: 8000 });
  };

  if (engineRunning) {
    return (
      <TerminalEngine
        volunteers={volunteers}
        tasks={tasks}
        lockedAssignments={lockedAssignments}
        scoringSettings={scoringSettings}
        onComplete={handleEngineComplete}
        onError={handleEngineError}
      />
    );
  }

  return (
    <div
      className="rounded-xl p-5 mb-6"
      style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 18%)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Data Ingestion</h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(215 20% 55%)' }}>
            Add a single volunteer &amp; task right here or upload bulk CSV / JSON files
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Input mode toggle */}
          <div
            className="flex items-center p-0.5 rounded-lg"
            style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 20%)' }}
          >
            <button
              type="button"
              onClick={() => setInputMode('single')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                inputMode === 'single'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Single Entry
            </button>
            <button
              type="button"
              onClick={() => setInputMode('bulk')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                inputMode === 'bulk'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Bulk CSV / JSON
            </button>
          </div>

          <button
            type="button"
            onClick={handleLoadSample}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors hover:bg-slate-800"
            style={{
              background: 'hsl(217 25% 15%)',
              border: '1px solid hsl(217 25% 22%)',
              color: 'hsl(215 20% 75%)',
            }}
          >
            <Database size={12} className="text-emerald-400" />
            Load Sample
          </button>

          {(volunteers.length > 0 || tasks.length > 0) && (
            <button
              type="button"
              onClick={handleClearWorkspace}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-950/40 transition-colors"
              title="Clear active volunteers and tasks"
            >
              <Trash2 size={12} />
              Clear
            </button>
          )}

          {engineComplete && (
            <div
              className="flex items-center gap-1.5 text-xs font-mono font-medium px-3 py-1.5 rounded-lg"
              style={{
                background: 'hsl(160 84% 39% / 0.1)',
                border: '1px solid hsl(160 84% 39% / 0.3)',
                color: 'hsl(160 84% 39%)',
              }}
            >
              <CheckCircle2 size={12} />
              Saved to history
            </div>
          )}
        </div>
      </div>

      {inputMode === 'single' ? (
        <div className="space-y-4 mb-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Single Volunteer Form */}
            <form
              onSubmit={handleSingleVolunteerAdd}
              className="rounded-xl p-4 space-y-3"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 18%)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <UserPlus size={13} />
                  Add Single Volunteer
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  {volunteers.length} queued
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="text"
                  placeholder="Volunteer Name (e.g. Jane Smith)"
                  value={volName}
                  onChange={(e) => setVolName(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                />
                <input
                  type="tel"
                  placeholder="Phone Number (e.g. +14155550199)"
                  value={volPhone}
                  onChange={(e) => setVolPhone(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                />
                <input
                  type="text"
                  placeholder="Skills (e.g. Python, Teaching)"
                  value={volSkills}
                  onChange={(e) => setVolSkills(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                />
                <div className="flex gap-2">
                  <select
                    aria-label="Single volunteer availability"
                    value={volAvailability}
                    onChange={(e) => setVolAvailability(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white outline-none focus:border-emerald-500"
                  >
                    <option value="available">Available</option>
                    <option value="assigned">Assigned</option>
                    <option value="on-leave">On Leave</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Location"
                    value={volLocation}
                    onChange={(e) => setVolLocation(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shrink-0 transition-colors"
                  >
                    + Add
                  </button>
                </div>
              </div>
              {volunteers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 max-h-20 overflow-y-auto">
                  {volunteers.map((v) => (
                    <span
                      key={v.id}
                      className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-slate-800/90 text-slate-200 border border-slate-700"
                    >
                      <span className="font-medium">{v.name}</span>
                      {v.phone_number && (
                        <span className="text-emerald-400 font-mono">{v.phone_number}</span>
                      )}
                      <span className="text-slate-400">({v.skills.slice(0, 2).join(', ')})</span>
                      <button
                        type="button"
                        onClick={() => void removeVolunteer(v.id)}
                        className="text-slate-400 hover:text-red-400"
                        aria-label={`Remove ${v.name}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Single Task Form */}
            <form
              onSubmit={handleSingleTaskAdd}
              className="rounded-xl p-4 space-y-3"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 18%)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                  <PlusCircle size={13} />
                  Add Single Task
                </span>
                <span className="text-[11px] font-mono text-slate-500">{tasks.length} queued</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input
                  type="text"
                  placeholder="Task Title (e.g. Youth Coding Workshop)"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  placeholder="Required Skills (e.g. Python, Teaching)"
                  value={taskSkills}
                  onChange={(e) => setTaskSkills(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-sky-500"
                />
                <select
                  aria-label="Single task urgency"
                  value={taskUrgency}
                  onChange={(e) => setTaskUrgency(e.target.value as UrgencyLevel)}
                  className="px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white outline-none focus:border-sky-500"
                >
                  <option value="Critical">Critical Urgency</option>
                  <option value="High">High Urgency</option>
                  <option value="Medium">Medium Urgency</option>
                  <option value="Low">Low Urgency</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Location / Remote"
                    value={taskLocation}
                    onChange={(e) => setTaskLocation(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-navy-900 border border-slate-700 text-white placeholder-slate-500 outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold shrink-0 transition-colors"
                  >
                    + Add
                  </button>
                </div>
              </div>
              {tasks.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 max-h-20 overflow-y-auto">
                  {tasks.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-slate-800/90 text-slate-200 border border-slate-700"
                    >
                      <span className="font-medium">{t.title}</span>
                      <span className="text-slate-400">[{t.urgency_level}]</span>
                      <button
                        type="button"
                        onClick={() => void removeTask(t.id)}
                        className="text-slate-400 hover:text-red-400"
                        aria-label={`Remove ${t.title}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </form>
          </div>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row gap-4 mb-4">
          <FileUploadZone
            label="Volunteer Roster"
            description="id, name, skills (pipe or JSON array), availability"
            state={volunteerFile}
            contextCount={volunteers.length}
            onFileAccepted={(f) =>
              handleFileAccepted(f, setVolunteerFile, 'volunteer', 'Volunteer Roster')
            }
            onClear={() => {
              setVolunteerFile(INITIAL_FILE_STATE);
              setVolunteers([]);
              void syncVolunteersApi([]);
            }}
            onDownloadSample={() =>
              downloadTemplate('sample-volunteers.csv', SAMPLE_VOLUNTEERS_CSV)
            }
          />
          <div className="hidden md:flex items-center justify-center shrink-0">
            <ChevronRight size={18} style={{ color: 'hsl(215 20% 40%)' }} />
          </div>
          <FileUploadZone
            label="Task Database"
            description="id, title, required_skills (pipe or JSON array), urgency_level"
            state={taskFile}
            contextCount={tasks.length}
            onFileAccepted={(f) => handleFileAccepted(f, setTaskFile, 'task', 'Task Database')}
            onClear={() => {
              setTaskFile(INITIAL_FILE_STATE);
              setTasks([]);
              void syncTasksApi([]);
            }}
            onDownloadSample={() => downloadTemplate('sample-tasks.csv', SAMPLE_TASKS_CSV)}
          />
        </div>
      )}

      <div
        className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t"
        style={{ borderColor: 'hsl(217 25% 18%)' }}
      >
        <div className="flex items-center gap-4 text-xs" style={{ color: 'hsl(215 20% 55%)' }}>
          <div className="flex items-center gap-1.5">
            <FileText size={12} />
            <span>
              Volunteers:{' '}
              <span className={volunteers.length > 0 ? 'text-emerald-400 font-medium' : ''}>
                {volunteers.length > 0 ? `${volunteers.length} records` : 'None yet'}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <FileText size={12} />
            <span>
              Tasks:{' '}
              <span className={tasks.length > 0 ? 'text-emerald-400 font-medium' : ''}>
                {tasks.length > 0 ? `${tasks.length} records` : 'None yet'}
              </span>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRunEngine}
          disabled={!canRun}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
            canRun
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95 shadow-lg shadow-emerald-900/40'
              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
          }`}
        >
          <Play size={14} />
          Run Matchmaking Engine
        </button>
      </div>
    </div>
  );
}
