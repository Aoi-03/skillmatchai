'use client';
import React, { useState, useEffect } from 'react';
import { X, Plus, UserPlus } from 'lucide-react';
import { TaskPayload, VolunteerPayload } from '@/lib/api';

const ZONE_SUGGESTIONS = [
  'Chinsurah',
  'Arambagh',
  'Singur',
  'Chandannagar',
  'Serampore',
  'Tarakeswar',
  'Kalyani',
  'Nabadwip',
  'Krishnanagar',
  'Ranaghat',
  'Remote',
];

interface AddVolunteerModalProps {
  open: boolean;
  initial?: VolunteerPayload | null;
  onClose: () => void;
  onSave: (vol: VolunteerPayload) => void;
}

export function VolunteerModal({ open, initial, onClose, onSave }: AddVolunteerModalProps) {
  const [name, setName] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [availability, setAvailability] = useState('available');
  const [location, setLocation] = useState('Chinsurah');
  const [certsText, setCertsText] = useState('');
  const [languagesText, setLanguagesText] = useState('Bengali, Hindi');
  const [phone, setPhone] = useState('');
  const [maxTasks, setMaxTasks] = useState(1);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (initial) {
      setName(initial.name);
      setSkillsText(initial.skills.join(', '));
      setAvailability(initial.availability);
      setLocation(initial.location || 'Chinsurah');
      setCertsText(initial.certifications.join(', '));
      setLanguagesText(initial.languages.join(', '));
      setPhone(initial.phone || '');
      setMaxTasks(initial.max_tasks || 1);
      setVerified(initial.verified);
    } else {
      setName('');
      setSkillsText('');
      setAvailability('available');
      setLocation('Chinsurah');
      setCertsText('');
      setLanguagesText('Bengali, Hindi');
      setPhone('');
      setMaxTasks(1);
      setVerified(false);
    }
  }, [initial, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const skills = skillsText
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!name.trim() || skills.length === 0) return;
    const certs = certsText
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const langs = languagesText
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    onSave({
      id: initial?.id ?? `vol-${Date.now().toString().slice(-4)}`,
      name: name.trim(),
      skills,
      availability,
      location: location.trim() || 'Hooghly',
      district: ['Kalyani', 'Nabadwip', 'Krishnanagar', 'Ranaghat', 'Santipur'].includes(location)
        ? 'Nadia'
        : 'Hooghly',
      certifications: certs,
      languages: langs.length > 0 ? langs : ['Bengali'],
      max_tasks: maxTasks,
      verified: verified || certs.length > 0,
      phone: phone.trim(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        className="w-full max-w-lg rounded-xl p-6 shadow-2xl"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 22%)' }}
      >
        <div
          className="flex items-center justify-between mb-4 pb-3 border-b"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <div className="flex items-center gap-2">
            <UserPlus size={16} className="text-emerald-400" />
            <h3 className="text-base font-semibold text-white">
              {initial ? 'Edit Volunteer' : 'Quick-Add Volunteer'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Full Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Soma Roy"
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Block / Location</label>
              <input
                list="wb-zones-vol"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
              <datalist id="wb-zones-vol">
                {ZONE_SUGGESTIONS.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">
              Skills (comma or pipe separated) *
            </label>
            <input
              required
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="e.g. First Aid, Triage, Logistics"
              className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              >
                <option value="available">Available</option>
                <option value="assigned">Assigned</option>
                <option value="on-leave">On Leave</option>
                <option value="no-show">No-Show</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Max Shift Tasks</label>
              <input
                type="number"
                min={1}
                max={5}
                value={maxTasks}
                onChange={(e) => setMaxTasks(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Phone / WhatsApp</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-98301-..."
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Certifications (optional)
              </label>
              <input
                value={certsText}
                onChange={(e) => setCertsText(e.target.value)}
                placeholder="e.g. MBBS, NSS Certified, BLS"
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Languages</label>
              <input
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                placeholder="Bengali, Hindi, English"
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
            <span>Safety / ID verified for critical medical or rescue duty</span>
          </label>

          <div
            className="flex justify-end gap-2 pt-3 border-t"
            style={{ borderColor: 'hsl(217 25% 18%)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {initial ? 'Save Changes' : 'Add Volunteer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface TaskModalProps {
  open: boolean;
  initial?: TaskPayload | null;
  onClose: () => void;
  onSave: (task: TaskPayload) => void;
}

export function TaskModal({ open, initial, onClose, onSave }: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [urgency, setUrgency] = useState<TaskPayload['urgency_level']>('High');
  const [location, setLocation] = useState('Arambagh');
  const [category, setCategory] = useState('Flood Rescue');
  const [certsText, setCertsText] = useState('');
  const [volunteersNeeded, setVolunteersNeeded] = useState(1);
  const [langPref, setLangPref] = useState('Bengali');
  const [shiftHours, setShiftHours] = useState(6);

  useEffect(() => {
    if (initial) {
      setTitle(initial.title);
      setSkillsText(initial.required_skills.join(', '));
      setUrgency(initial.urgency_level);
      setLocation(initial.location || 'Arambagh');
      setCategory(initial.category || 'Relief');
      setCertsText(initial.required_certifications.join(', '));
      setVolunteersNeeded(initial.volunteers_needed || 1);
      setLangPref(initial.language_preference || 'Bengali');
      setShiftHours(initial.shift_hours || 6);
    } else {
      setTitle('');
      setSkillsText('');
      setUrgency('High');
      setLocation('Arambagh');
      setCategory('Flood Relief');
      setCertsText('');
      setVolunteersNeeded(1);
      setLangPref('Bengali');
      setShiftHours(6);
    }
  }, [initial, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const required_skills = skillsText
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!title.trim() || required_skills.length === 0) return;
    const required_certifications = certsText
      .split(/[|,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    onSave({
      id: initial?.id ?? `task-${Date.now().toString().slice(-4)}`,
      title: title.trim(),
      required_skills,
      urgency_level: urgency,
      location: location.trim() || 'Hooghly',
      category: category.trim() || 'Relief',
      required_certifications,
      volunteers_needed: volunteersNeeded,
      language_preference: langPref.trim(),
      shift_hours: shiftHours,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        className="w-full max-w-lg rounded-xl p-6 shadow-2xl"
        style={{ background: 'hsl(217 30% 11%)', border: '1px solid hsl(217 25% 22%)' }}
      >
        <div
          className="flex items-center justify-between mb-4 pb-3 border-b"
          style={{ borderColor: 'hsl(217 25% 18%)' }}
        >
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-emerald-400" />
            <h3 className="text-base font-semibold text-white">
              {initial ? 'Edit Relief Task' : '10-Second Relief Task Entry'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Task Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Arambagh Relief Medical Camp"
              className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">
              Required Skills (comma or pipe separated) *
            </label>
            <input
              required
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="e.g. First Aid, Triage, Logistics"
              className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Urgency</label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as TaskPayload['urgency_level'])}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Location / Block</label>
              <input
                list="wb-zones-task"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
              <datalist id="wb-zones-task">
                {ZONE_SUGGESTIONS.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Team Headcount</label>
              <input
                type="number"
                min={1}
                max={20}
                value={volunteersNeeded}
                onChange={(e) => setVolunteersNeeded(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              >
                <option value="Medical Camp">Medical Camp</option>
                <option value="Flood Rescue">Flood Rescue</option>
                <option value="Blood Drive">Blood Drive</option>
                <option value="WASH">WASH / Water</option>
                <option value="Relief Logistics">Relief Logistics</option>
                <option value="Shelter Ops">Shelter Ops</option>
                <option value="Coordination">Coordination</option>
                <option value="Community Care">Community Care</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Required Certs</label>
              <input
                value={certsText}
                onChange={(e) => setCertsText(e.target.value)}
                placeholder="e.g. MBBS, Phlebotomy"
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Shift Hours</label>
              <input
                type="number"
                min={1}
                max={72}
                value={shiftHours}
                onChange={(e) => setShiftHours(Math.max(1, Number(e.target.value) || 6))}
                className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
                style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Preferred Language</label>
            <input
              value={langPref}
              onChange={(e) => setLangPref(e.target.value)}
              placeholder="Bengali / Hindi / English"
              className="w-full px-3 py-2 rounded-lg text-slate-100 outline-none"
              style={{ background: 'hsl(222 47% 8%)', border: '1px solid hsl(217 25% 22%)' }}
            />
          </div>

          <div
            className="flex justify-end gap-2 pt-3 border-t"
            style={{ borderColor: 'hsl(217 25% 18%)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {initial ? 'Save Task' : 'Add Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
