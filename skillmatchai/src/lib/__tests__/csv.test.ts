import { describe, expect, it } from 'vitest';
import {
  SAMPLE_TASKS_CSV,
  SAMPLE_VOLUNTEERS_CSV,
  buildAllocationCsv,
  parseTasks,
  parseVolunteers,
  sanitizeCsvCell,
} from '../csv';

describe('CSV and JSON ingestion parsers', () => {
  it('parses quoted commas, phone numbers, and pipe-separated skills in volunteer CSV', () => {
    const csv = `id,name,phone_number,skills,availability,location
vol-1,Dr. Sarah Chen,+14155550101,Medical|Data Analysis,available,"San Francisco, CA"`;
    const result = parseVolunteers(csv, 'volunteers.csv');
    expect(result).toHaveLength(1);
    expect(result[0].phone_number).toBe('+14155550101');
    expect(result[0].location).toBe('San Francisco, CA');
    expect(result[0].skills).toEqual(['Medical', 'Data Analysis']);
  });

  it('parses JSON payloads where skills are native arrays', () => {
    const json = JSON.stringify([
      {
        id: 'vol-001',
        name: 'Jane Smith',
        skills: ['Python', 'Teaching'],
        availability: 'available',
      },
    ]);
    const result = parseVolunteers(json, 'volunteers.json');
    expect(result).toHaveLength(1);
    expect(result[0].skills).toEqual(['Python', 'Teaching']);
  });

  it('parses task JSON with wrapped tasks key and array required_skills', () => {
    const json = JSON.stringify({
      tasks: [
        {
          id: 'task-001',
          title: 'Youth Coding Workshop',
          required_skills: ['Python', 'Teaching'],
          urgency_level: 'high',
        },
      ],
    });
    const result = parseTasks(json, 'tasks.json');
    expect(result).toHaveLength(1);
    expect(result[0].urgency_level).toBe('High');
    expect(result[0].required_skills).toEqual(['Python', 'Teaching']);
  });

  it('rejects rows missing required skills', () => {
    const csv = `id,name,skills,availability
vol-1,No Skills,,available`;
    expect(() => parseVolunteers(csv, 'bad.csv')).toThrow(/missing skills/i);
  });

  it('parses built-in sample NGO datasets cleanly with phone numbers', () => {
    const vols = parseVolunteers(SAMPLE_VOLUNTEERS_CSV, 'sample-volunteers.csv');
    const tasks = parseTasks(SAMPLE_TASKS_CSV, 'sample-tasks.csv');
    expect(vols.length).toBe(12);
    expect(vols.every((v) => Boolean(v.phone_number))).toBe(true);
    expect(tasks.length).toBe(12);
  });
});

describe('CSV export hardening', () => {
  it('neutralizes formula injection prefixes and escapes quotes', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1234')).toBe('"\'+1234"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('Normal "quoted" text')).toBe('"Normal ""quoted"" text"');
  });

  it('builds full RFC-4180 allocation export CSV', () => {
    const csv = buildAllocationCsv([
      {
        id: 'match-t1',
        taskId: 't1',
        taskName: 'Health Survey',
        taskCategory: 'Healthcare',
        urgencyLevel: 'High',
        assignedVolunteerId: 'v1',
        assignedVolunteer: 'Dr. Sarah Chen',
        volunteerSkills: ['Medical'],
        matchedSkills: ['Medical'],
        missingSkills: [],
        skillMatchScore: 95,
        confidenceScore: 93,
        aiReasoning: 'Exact "Medical" skill match.',
        isLocked: true,
        status: 'confirmed',
      },
    ]);
    expect(csv).toContain('"Task ID","Task Name"');
    expect(csv).toContain('"Exact ""Medical"" skill match."');
  });
});
