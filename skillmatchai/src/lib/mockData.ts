import { AssignedMember, BackupCandidate, TaskPayload, VolunteerPayload } from './api';

export type DispatchLanguage = 'en' | 'bn' | 'hi';

export interface MatchResult {
  id: string;
  taskId: string;
  taskName: string;
  taskCategory: string;
  urgencyLevel: 'Critical' | 'High' | 'Medium' | 'Low';
  taskLocation: string;
  assignedVolunteerId: string;
  assignedVolunteer: string;
  volunteerSkills: string[];
  confidenceScore: number;
  aiReasoning: string;
  status: 'matched' | 'partial' | 'unmatched';
  matchedSkills: string[];
  missingSkills: string[];
  zoneMatch: string;
  distanceKm: number | null;
  certificationStatus: string;
  volunteersNeeded: number;
  teamMembers: AssignedMember[];
  backupCandidates: BackupCandidate[];
  scoreBreakdown: Record<string, number>;
  feedbackDecision?: 'confirmed' | 'rejected';
  feedbackReason?: string;
}

// ── Authentic Hooghly & Nadia (West Bengal) Monsoon Relief Sample Dataset ─────

export const HOOGHLY_SAMPLE_VOLUNTEERS: VolunteerPayload[] = [
  {
    id: 'vol-001',
    name: 'Dr. Ananya Chatterjee',
    skills: ['Medical', 'Triage', 'First Aid', 'Public Health'],
    availability: 'available',
    location: 'Chinsurah',
    district: 'Hooghly',
    certifications: ['MBBS', 'BLS'],
    languages: ['Bengali', 'English', 'Hindi'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11201',
  },
  {
    id: 'vol-002',
    name: 'Subhajit Mondal',
    skills: ['Logistics', 'Supply Chain', 'Crowd Management', 'NSS Relief'],
    availability: 'available',
    location: 'Arambagh',
    district: 'Hooghly',
    certifications: ['NSS Certified'],
    languages: ['Bengali', 'Hindi'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11202',
  },
  {
    id: 'vol-003',
    name: 'Rituparna Sen',
    skills: ['Nursing', 'Blood Collection', 'Donor Screening', 'First Aid'],
    availability: 'available',
    location: 'Chinsurah',
    district: 'Hooghly',
    certifications: ['GNM Nursing', 'Phlebotomy'],
    languages: ['Bengali', 'English'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11203',
  },
  {
    id: 'vol-004',
    name: 'Arka Debnath',
    skills: ['Python', 'GIS', 'Data Analysis', 'Damage Mapping'],
    availability: 'available',
    location: 'Singur',
    district: 'Hooghly',
    certifications: ['Drone Survey'],
    languages: ['Bengali', 'English', 'Hindi'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11204',
  },
  {
    id: 'vol-005',
    name: 'Sourav Bhattacharya',
    skills: ['Water Purification', 'Chlorination', 'WASH', 'Public Health'],
    availability: 'available',
    location: 'Nabadwip',
    district: 'Nadia',
    certifications: ['WASH Field Lead'],
    languages: ['Bengali', 'Hindi'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11205',
  },
  {
    id: 'vol-006',
    name: 'Moumita Das',
    skills: ['Counseling', 'Crisis Intervention', 'Social Work', 'Community Outreach'],
    availability: 'available',
    location: 'Kalyani',
    district: 'Nadia',
    certifications: ['MSW'],
    languages: ['Bengali', 'English'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11206',
  },
  {
    id: 'vol-007',
    name: 'Anuj Neogi',
    skills: ['Logistics', 'Distribution', 'Inventory', 'Team Coordination'],
    availability: 'available',
    location: 'Kalyani',
    district: 'Nadia',
    certifications: ['NSS Certified'],
    languages: ['Bengali', 'Hindi', 'English'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11207',
  },
  {
    id: 'vol-008',
    name: 'Argha Sen',
    skills: ['Registration', 'Donor Screening', 'Communication', 'Health Camp'],
    availability: 'available',
    location: 'Chandannagar',
    district: 'Hooghly',
    certifications: ['Red Cross Volunteer'],
    languages: ['Bengali', 'English'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11208',
  },
  {
    id: 'vol-009',
    name: 'Tanmoy Ghosh',
    skills: ['Shelter Management', 'Distribution', 'Food Distribution', 'Crowd Management'],
    availability: 'available',
    location: 'Serampore',
    district: 'Hooghly',
    certifications: [],
    languages: ['Bengali', 'Hindi'],
    max_tasks: 1,
    verified: false,
    phone: '+91-98301-11209',
  },
  {
    id: 'vol-010',
    name: 'Priyanka Halder',
    skills: ['First Aid', 'Health Camp', 'Community Outreach'],
    availability: 'available',
    location: 'Tarakeswar',
    district: 'Hooghly',
    certifications: ['First Aid Basic'],
    languages: ['Bengali'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11210',
  },
  {
    id: 'vol-011',
    name: 'Debasis Maity',
    skills: ['Swift Water Rescue', 'Boat Operation', 'Evacuation'],
    availability: 'on-leave',
    location: 'Arambagh',
    district: 'Hooghly',
    certifications: ['Swift-Water Certified'],
    languages: ['Bengali'],
    max_tasks: 1,
    verified: true,
    phone: '+91-98301-11211',
  },
  {
    id: 'vol-012',
    name: 'Sayan Mukherjee',
    skills: ['Logistics', 'Warehouse', 'Supply Chain', 'Driving'],
    availability: 'available',
    location: 'Krishnanagar',
    district: 'Nadia',
    certifications: [],
    languages: ['Bengali', 'Hindi'],
    max_tasks: 1,
    verified: false,
    phone: '+91-98301-11212',
  },
];

export const HOOGHLY_SAMPLE_TASKS: TaskPayload[] = [
  {
    id: 'task-001',
    title: 'Chinsurah Flood Relief Medical Triage',
    required_skills: ['Medical', 'Triage', 'First Aid'],
    urgency_level: 'Critical',
    location: 'Chinsurah',
    category: 'Medical Camp',
    required_certifications: ['MBBS'],
    volunteers_needed: 1,
    language_preference: 'Bengali',
    shift_hours: 8,
  },
  {
    id: 'task-002',
    title: 'Arambagh Swift-Water Boat Rescue',
    required_skills: ['Swift Water Rescue', 'Boat Operation', 'Evacuation'],
    urgency_level: 'Critical',
    location: 'Arambagh',
    category: 'Flood Rescue',
    required_certifications: ['Swift-Water Certified'],
    volunteers_needed: 2,
    language_preference: 'Bengali',
    shift_hours: 10,
  },
  {
    id: 'task-003',
    title: 'Hooghly District Blood Donation Camp',
    required_skills: ['Blood Collection', 'Donor Screening', 'Nursing'],
    urgency_level: 'High',
    location: 'Chinsurah',
    category: 'Blood Drive',
    required_certifications: ['Phlebotomy'],
    volunteers_needed: 2,
    language_preference: 'Bengali',
    shift_hours: 6,
  },
  {
    id: 'task-004',
    title: 'Nabadwip Safe Water & Chlorination Unit',
    required_skills: ['Water Purification', 'Chlorination', 'WASH'],
    urgency_level: 'High',
    location: 'Nabadwip',
    category: 'WASH',
    required_certifications: ['WASH Field Lead'],
    volunteers_needed: 1,
    language_preference: 'Bengali',
    shift_hours: 8,
  },
  {
    id: 'task-005',
    title: 'Kalyani & Arambagh Relief Ration Dispatch',
    required_skills: ['Logistics', 'Distribution', 'Supply Chain'],
    urgency_level: 'High',
    location: 'Kalyani',
    category: 'Relief Logistics',
    required_certifications: [],
    volunteers_needed: 2,
    language_preference: 'Bengali',
    shift_hours: 8,
  },
  {
    id: 'task-006',
    title: 'Singur Embankment GIS Damage Mapping',
    required_skills: ['Geospatial Mapping', 'Data Analysis', 'Python'],
    urgency_level: 'Medium',
    location: 'Singur',
    category: 'Coordination',
    required_certifications: [],
    volunteers_needed: 1,
    language_preference: 'English',
    shift_hours: 6,
  },
  {
    id: 'task-007',
    title: 'Serampore Flood Shelter & Ration Queue',
    required_skills: ['Shelter Management', 'Crowd Management', 'Food Distribution'],
    urgency_level: 'Medium',
    location: 'Serampore',
    category: 'Shelter Ops',
    required_certifications: [],
    volunteers_needed: 1,
    language_preference: 'Bengali',
    shift_hours: 6,
  },
  {
    id: 'task-008',
    title: 'Tarakeswar Community Trauma & Health Desk',
    required_skills: ['First Aid', 'Community Outreach', 'Counseling'],
    urgency_level: 'Medium',
    location: 'Tarakeswar',
    category: 'Community Care',
    required_certifications: [],
    volunteers_needed: 1,
    language_preference: 'Bengali',
    shift_hours: 6,
  },
];

export function buildWhatsAppDispatch(match: MatchResult, lang: DispatchLanguage): string {
  const teamNames =
    match.teamMembers.length > 0
      ? match.teamMembers.map((m) => m.volunteer_name).join(', ')
      : match.assignedVolunteer;

  if (lang === 'bn') {
    return (
      `[সেবা ফার্স্ট - জরুরি স্বেচ্ছাসেবক মোতায়েন]\n` +
      `কাজ: ${match.taskName} (${match.urgencyLevel})\n` +
      `স্থান: ${match.taskLocation} (${match.zoneMatch})\n` +
      `দায়িত্বপ্রাপ্ত স্বেচ্ছাসেবক: ${teamNames}\n` +
      `ম্যাচ স্কোর: ${match.confidenceScore}% | দল: ${match.teamMembers.length || (match.status === 'unmatched' ? 0 : 1)}/${match.volunteersNeeded}\n` +
      `কারণ: ${match.aiReasoning}\n` +
      `অনুগ্রহ করে উপস্থিতি নিশ্চিত করতে 'YES' লিখে রিপ্লাই দিন।`
    );
  }

  if (lang === 'hi') {
    return (
      `[सेवा फर्स्ट - आपातकालीन स्वयंसेवक तैनाती]\n` +
      `कार्य: ${match.taskName} (${match.urgencyLevel})\n` +
      `स्थान: ${match.taskLocation} (${match.zoneMatch})\n` +
      `चयनित स्वयंसेवक: ${teamNames}\n` +
      `मैच स्कोर: ${match.confidenceScore}% | टीम: ${match.teamMembers.length || (match.status === 'unmatched' ? 0 : 1)}/${match.volunteersNeeded}\n` +
      `विवरण: ${match.aiReasoning}\n` +
      `कृपया उपस्थिति की पुष्टि के लिए 'YES' लिखकर जवाब दें।`
    );
  }

  return (
    `[SEVA Relief Dispatch — SkillMatch AI]\n` +
    `Task: ${match.taskName} (${match.urgencyLevel})\n` +
    `Zone: ${match.taskLocation} (${match.zoneMatch})\n` +
    `Assigned: ${teamNames}\n` +
    `Confidence: ${match.confidenceScore}% | Staffing: ${match.teamMembers.length || (match.status === 'unmatched' ? 0 : 1)}/${match.volunteersNeeded}\n` +
    `Reasoning: ${match.aiReasoning}\n` +
    `Reply YES to confirm deployment readiness.`
  );
}
