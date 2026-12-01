interface FieldDef {
  key: string;
  label: string;
  type?: 'email' | 'tel' | 'date' | 'url' | 'textarea';
}

interface SectionDef {
  key: string;
  title: string;
  repeat?: boolean;
  fields: FieldDef[];
}

// Drives the editor and import validation now, and field matching in Phase 2.
export const SECTIONS = [
  {
    key: 'personal',
    title: 'Personal',
    fields: [
      { key: 'fullName', label: 'Full name' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone number', type: 'tel' },
      { key: 'location', label: 'Location' },
      { key: 'dateOfBirth', label: 'Date of birth (optional)', type: 'date' },
      { key: 'gender', label: 'Gender (optional)' },
      { key: 'pronouns', label: 'Pronouns (optional)' },
      { key: 'nationality', label: 'Nationality (optional)' },
      { key: 'maritalStatus', label: 'Marital status (optional)' },
    ],
  },
  {
    key: 'education',
    title: 'Education',
    repeat: true,
    fields: [
      { key: 'college', label: 'College / university' },
      { key: 'degree', label: 'Degree' },
      { key: 'branch', label: 'Branch' },
      { key: 'graduationYear', label: 'Graduation year' },
      { key: 'cgpa', label: 'CGPA' },
      { key: 'details', label: 'Academic details', type: 'textarea' },
    ],
  },
  {
    key: 'professional',
    title: 'Professional',
    fields: [
      { key: 'summary', label: 'Professional summary', type: 'textarea' },
      { key: 'currentRole', label: 'Current role' },
      { key: 'currentCompany', label: 'Current company' },
      { key: 'yearsOfExperience', label: 'Total years of experience' },
      { key: 'experience', label: 'Previous experience', type: 'textarea' },
      { key: 'internships', label: 'Internships', type: 'textarea' },
      { key: 'skills', label: 'Skills (separate with commas)', type: 'textarea' },
      { key: 'certifications', label: 'Certifications', type: 'textarea' },
      { key: 'achievements', label: 'Achievements', type: 'textarea' },
      { key: 'leadership', label: 'Leadership and extracurriculars', type: 'textarea' },
    ],
  },
  {
    key: 'projects',
    title: 'Projects',
    repeat: true,
    fields: [
      { key: 'name', label: 'Project name' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'technologies', label: 'Technologies' },
      { key: 'link', label: 'Project link', type: 'url' },
      { key: 'repository', label: 'GitHub repository', type: 'url' },
    ],
  },
  {
    key: 'preferences',
    title: 'Job preferences',
    fields: [
      { key: 'noticePeriod', label: 'Notice period' },
      { key: 'startDate', label: 'Earliest start date' },
      { key: 'expectedSalary', label: 'Expected salary / stipend' },
      { key: 'currentSalary', label: 'Current salary / CTC' },
      { key: 'preferredLocation', label: 'Preferred locations (in order, with commas)' },
      { key: 'workMode', label: 'Preferred work mode (Remote, Hybrid, On-site)' },
      { key: 'internshipDuration', label: 'Internship duration' },
      { key: 'hoursPerWeek', label: 'Hours per week' },
      { key: 'languages', label: 'Languages you speak' },
    ],
  },
  {
    key: 'social',
    title: 'Social profiles',
    fields: [
      { key: 'linkedin', label: 'LinkedIn', type: 'url' },
      { key: 'github', label: 'GitHub', type: 'url' },
      { key: 'portfolio', label: 'Portfolio', type: 'url' },
      { key: 'other', label: 'Other links', type: 'textarea' },
    ],
  },
] as const satisfies readonly SectionDef[];

export type SectionKey = (typeof SECTIONS)[number]['key'];
export type Entry = Record<string, string>;
export interface CustomField {
  id: string;
  label: string;
  value: string;
}
export interface Sharing {
  autofill: boolean;
  ai: boolean;
}
import type { Resume } from './resume';

export interface SavedAnswer {
  key: string;
  question: string;
  answer: string[];
}
export interface Profile {
  id: string;
  name: string;
  updatedAt: number;
  data: Record<SectionKey, Entry[]>;
  custom: CustomField[];
  /** confirmed declaration answers; absent on profiles saved before this existed. Never sent to AI. */
  answers?: SavedAnswer[];
  resume?: Resume;
  // ponytail: permissions are per section; add per-field flags if that proves too coarse
  sharing: Record<SectionKey | 'custom', Sharing>;
}

export function newProfile(name: string): Profile {
  return {
    id: crypto.randomUUID(),
    name,
    updatedAt: Date.now(),
    data: { personal: [{}], education: [{}], professional: [{}], projects: [{}], preferences: [{}], social: [{}] },
    custom: [],
    answers: [],
    // sensitive sections are not sent to AI unless the user opts in
    sharing: {
      personal: { autofill: true, ai: false },
      education: { autofill: true, ai: true },
      professional: { autofill: true, ai: true },
      projects: { autofill: true, ai: true },
      preferences: { autofill: true, ai: false },
      social: { autofill: true, ai: false },
      custom: { autofill: true, ai: false },
    },
  };
}

/** Adds sections introduced after a profile was saved. */
export function upgrade(profile: Profile): Profile {
  const fresh = newProfile(profile.name);
  return { ...profile, data: { ...fresh.data, ...profile.data }, sharing: { ...fresh.sharing, ...profile.sharing } };
}

/** Share of the built-in profile boxes that have something in them, 0 to 100. */
export function completeness(profile: Profile) {
  const filled = SECTIONS.flatMap((s) => s.fields.map((f) => profile.data[s.key]?.[0]?.[f.key]?.trim()));
  return Math.round((filled.filter(Boolean).length / filled.length) * 100);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v : '');

export const exportProfile = (profile: Profile) =>
  JSON.stringify({ app: 'formmate', version: 1, profile }, null, 2);

/** Import files are untrusted: copy only known keys with the right types, under a fresh id. */
export function importProfile(json: string): Profile {
  const file: unknown = JSON.parse(json);
  if (!isObject(file) || file.app !== 'formmate' || file.version !== 1 || !isObject(file.profile)) {
    throw new Error('Not a FormMate profile export.');
  }
  const src = file.profile;
  const out = newProfile(text(src.name) || 'Imported profile');
  const data = isObject(src.data) ? src.data : {};
  const sharing = isObject(src.sharing) ? src.sharing : {};

  const resume = src.resume;
  if (isObject(resume) && text(resume.data).startsWith('data:application/pdf;base64,')) {
    out.resume = { name: text(resume.name) || 'resume.pdf', data: text(resume.data), text: text(resume.text), ai: resume.ai === true };
  }

  for (const section of SECTIONS) {
    const raw = data[section.key];
    if (!Array.isArray(raw)) continue;
    const entries = raw.filter(isObject).map((entry) =>
      Object.fromEntries(section.fields.map((f) => [f.key, text(entry[f.key])])),
    );
    if (entries.length) out.data[section.key] = 'repeat' in section ? entries : entries.slice(0, 1);
  }
  if (Array.isArray(src.custom)) {
    out.custom = src.custom
      .filter(isObject)
      .map((c) => ({ id: crypto.randomUUID(), label: text(c.label), value: text(c.value) }));
  }
  if (Array.isArray(src.answers)) {
    out.answers = src.answers.filter(isObject).flatMap((a) => {
      const answer = Array.isArray(a.answer) ? a.answer.filter((v) => typeof v === 'string') : [];
      return text(a.key) && answer.length ? [{ key: text(a.key), question: text(a.question), answer }] : [];
    });
  }
  for (const key of Object.keys(out.sharing) as (keyof Profile['sharing'])[]) {
    const s = sharing[key];
    if (!isObject(s)) continue;
    // only an explicit boolean changes a default
    if (typeof s.autofill === 'boolean') out.sharing[key].autofill = s.autofill;
    if (typeof s.ai === 'boolean') out.sharing[key].ai = s.ai;
  }
  return out;
}
