// Rule-based field matching. Pure: no DOM, no storage, so content script and panel share it.
import { isDeclaration } from './declarations';
import type { Profile, SectionKey } from './profile';

export interface FieldInfo {
  id: number;
  /** input type, or textarea / select / radio / checkbox */
  control: string;
  label: string;
  /** name and id attributes */
  hint: string;
  autocomplete: string;
  /** option labels for select, radio and checkbox */
  options: string[];
  /** already has a value */
  filled: boolean;
  /** the input's character limit, if it has one */
  maxLength?: number;
}

export interface Proposal {
  id: number;
  label: string;
  values: string[];
  filled: boolean;
}

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\((optional|required)\)/g, ' ')
    .replace(/[_\-[\]().*:?/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]/g, '');

const SENSITIVE =
  /pass ?word|passcode|\botp\b|one ?time|verification code|\bcvv\b|\bcvc\b|card ?(number|no\b|holder|expiry)|credit|debit|\biban\b|\bifsc\b|account ?(number|no\b)|\bssn\b|social security|aadh?aar|\bpan\b|passport|security (code|answer|question)|\bpin\b|captcha|secret|api ?key|token/;

export function isSensitive(f: Pick<FieldInfo, 'control' | 'label' | 'hint' | 'autocomplete'>) {
  return (
    f.control === 'password' ||
    /\bcc-|one-time-code|password/.test(f.autocomplete) ||
    SENSITIVE.test(`${words(f.label)} ${words(f.hint)}`)
  );
}

// someone else's details, or an open question that needs a written answer
const NOT_MINE = /refere|emergency|parent|father|mother|guardian|spouse|manager|supervisor|recruiter|friend|alternate|secondary/;
const QUESTION = /^(why|describe|explain|tell|how)\b/;

// "College ID" or "University roll number" ask for a code, not the name
const IDENTIFIER = /\b(id|roll|number|no|code|registration|enrol+ment|percentage|marks|score)\b/;
const MEASURE = /\b(level|rating|proficiency|years|months)\b/;

// [key, matches, but not when]
const RULES: [string, RegExp, RegExp?][] = [
  ['firstName', /\b(first|given) ?name\b/],
  ['lastName', /\b(last|family) ?name\b|\bsurname\b/],
  ['personal.fullName', /\bfull ?name\b|^(your |applicant |candidate )?name$|\b(applicant|candidate) name\b/],
  ['personal.email', /\be ?mail\b/],
  ['personal.phone', /\b(phone|mobile|contact (number|no)|telephone|whats ?app)\b/],
  ['personal.location', /\b(location|city)\b/, /\b(preferred|preference|job|work|office|interview)\b/],
  ['personal.dateOfBirth', /\b(date of birth|birth ?date|dob)\b/],
  ['personal.gender', /^((select|choose) )?(your )?(gender|sex)( identity)?$/],
  ['personal.pronouns', /^(your |preferred )?pronouns?$/],
  ['personal.nationality', /^(your )?nationality$/],
  ['personal.maritalStatus', /^marital status$/],
  ['education.college', /\b(college|university|institute|institution)\b/, IDENTIFIER],
  ['education.degree', /\b(degree|qualification)\b|^course( name)?$/, IDENTIFIER],
  ['education.branch', /\b(branch|major|speciali[sz]ation|field of study|stream)\b/, IDENTIFIER],
  ['education.graduationYear', /\b(graduation|passing|passout|pass out) ?year\b|\byear of (graduation|passing)\b/],
  ['education.cgpa', /\b(c?gpa)\b/],
  ['professional.currentRole', /\b(current (role|title|position|designation)|job title)\b/],
  ['professional.currentCompany', /\bcurrent (company|employer|organi[sz]ation)( name)?$/],
  [
    'professional.yearsOfExperience',
    /^(total )?(years of (work |professional )?experience|(work |professional )?experience (in )?years)$|^total (work )?experience$/,
  ],
  ['professional.experience', /\b(work|professional|previous) experience\b|^experience$/, /^total\b|\b(years|months|level)\b/],
  ['professional.internships', /\binternships?( experience| details)?$/, /\bduration\b/],
  ['professional.skills', /\bskills?\b/, MEASURE],
  ['professional.certifications', /\bcertifications?\b/],
  ['professional.summary', /^(professional|profile|career) summary$|^about (me|yourself)$/],
  ['professional.achievements', /^(key )?(achievements|accomplishments)$/],
  ['professional.leadership', /^leadership( experience| roles?)?$|^extra ?curriculars?( activities)?$/],
  ['projects', /^(academic |key |your )?projects?( details| description)?$/],
  ['social.linkedin', /\blinked ?in\b/],
  ['social.github', /\bgit ?hub\b/],
  ['social.portfolio', /\b(portfolio|personal (web ?site|site))\b|^(your )?web ?site( url| link)?$/],
  ['preferences.noticePeriod', /\bnotice period\b/],
  [
    'preferences.startDate',
    /\b(earliest|available|expected|preferred) (start|joining) date\b|\bdate of joining\b|^when (can|could) you (start|join)/,
  ],
  ['preferences.expectedSalary', /\bexpected (salary|stipend|ctc|compensation|pay)\b|\b(salary|stipend|ctc) expectations?\b/],
  ['preferences.currentSalary', /\bcurrent (salary|stipend|ctc|compensation)\b/],
  ['preferences.preferredLocation', /\bpreferred (job |work |office )?(location|city)s?\b|\b(location|city) preference\b/],
  ['preferences.workMode', /\b(work mode|mode of work|work preference|preferred work (arrangement|type))\b/],
  ['preferences.internshipDuration', /\binternship duration\b|\bduration of (the )?internship\b/],
  ['preferences.hoursPerWeek', /\bhours (per|a|each) week\b|\bweekly (hours|availability)\b/],
  ['preferences.languages', /^languages? (known|spoken)$|^(spoken languages|languages you speak)$/],
  // one big box asking for several things at once
  ['experience+projects', /^(your )?((relevant |work )?experience (and|&) projects|projects (and|&) experience)$/],
  ['educationSummary', /^education( or relevant training| and training| details| background| history)?$/],
];

const AUTOCOMPLETE: Record<string, string> = {
  name: 'personal.fullName',
  'given-name': 'firstName',
  'family-name': 'lastName',
  email: 'personal.email',
  tel: 'personal.phone',
  bday: 'personal.dateOfBirth',
  'organization-title': 'professional.currentRole',
};

// input types that only make sense for certain data
const ALLOWED: Record<string, RegExp> = {
  email: /^personal\.email$/,
  tel: /^personal\.phone$/,
  url: /^social\./,
  date: /^(personal\.dateOfBirth|preferences\.startDate)$/,
  number: /^(education\.(graduationYear|cgpa)|personal\.phone|professional\.yearsOfExperience|preferences\.(expectedSalary|currentSalary|hoursPerWeek))$/,
};

// spellings that mean the same thing in a dropdown or radio group
const SAME: Record<string, string[][]> = {
  'personal.gender': [
    ['Male', 'Man', 'M'],
    ['Female', 'Woman', 'F'],
  ],
  'education.degree': [
    ['Bachelor of Technology', 'B.Tech'],
    ['Bachelor of Engineering', 'B.E'],
    ['Master of Technology', 'M.Tech'],
    ['Master of Engineering', 'M.E'],
    ['Bachelor of Science', 'B.Sc'],
    ['Master of Science', 'M.Sc'],
    ['Bachelor of Computer Applications', 'BCA'],
    ['Master of Computer Applications', 'MCA'],
    ['Bachelor of Business Administration', 'BBA'],
    ['Master of Business Administration', 'MBA'],
  ],
  'education.branch': [
    ['Computer Science and Engineering', 'Computer Science Engineering', 'CSE'],
    ['Electronics and Communication Engineering', 'ECE'],
    ['Electrical and Electronics Engineering', 'EEE'],
    ['Information Technology', 'IT'],
    ['Mechanical Engineering', 'Mechanical', 'MECH'],
    ['Civil Engineering', 'Civil'],
  ],
};

const plain = (s: string) => compact(s.replace(/\band\b|&/gi, ' '));

function sameOption(option: string, value: string, key: string | null) {
  const wanted = SAME[key ?? '']?.find((group) => group.some((g) => plain(g) === plain(value))) ?? [value];
  // "Bachelor of Technology (B.Tech)" may match as a whole or by either part
  const parts = [option, option.replace(/\(.*?\)/g, ''), option.match(/\((.*?)\)/)?.[1] ?? ''];
  return wanted.some((w) => parts.some((part) => part && plain(part) === plain(w)));
}

/** Returns a profile key only when exactly one rule applies. */
export function matchKey(f: Pick<FieldInfo, 'control' | 'label' | 'hint' | 'autocomplete'>): string | null {
  if (isSensitive(f)) return null;
  const label = words(f.label);
  const text = label || words(f.hint);
  if (NOT_MINE.test(text) || QUESTION.test(text) || text.length > 60) return null;

  const auto = AUTOCOMPLETE[f.autocomplete.split(' ').pop() ?? ''];
  const hits = auto ? [auto] : RULES.filter(([, re, not]) => re.test(text) && !not?.test(text)).map(([key]) => key);
  if (!hits.length && f.control === 'email') hits.push('personal.email');
  // vague labels are safe only where the value must also match one of the page's options
  if (!hits.length && (f.control === 'select' || f.control === 'radio') && text === 'department') {
    hits.push('education.branch');
  }
  if (!hits.length && /^(select|select-multiple|radio|checkbox)$/.test(f.control) && /^programming languages( known)?$/.test(text)) {
    hits.push('professional.skills');
  }
  // "Portfolio, website or GitHub" accepts any of them: use the first one saved
  const anyLink = hits.length > 1 && hits.every((h) => h.startsWith('social.')) && /\bor\b|,|\//.test(f.label);
  if (hits.length !== 1 && !anyLink) return null;

  const key = anyLink ? hits.sort((a) => (a === 'social.portfolio' ? -1 : 1)).join('|') : hits[0];
  const allowed = ALLOWED[f.control];
  if (allowed && !allowed.test(key)) return null;
  if (LONG.includes(key) && f.control !== 'textarea') return null;
  // a free-text date has an unknown format, so only fill real date inputs
  if (key === 'personal.dateOfBirth' && f.control !== 'date') return null;
  return key;
}

/** keys that produce a block of text */
export const LONG = ['projects', 'experience+projects', 'educationSummary'];

export const isResumeField = (text: string) => /resume|r\u00e9sum\u00e9|\bcv\b|curriculum/i.test(text) && !/cover/i.test(text);

function lookup(profile: Profile, key: string): string {
  if (key.includes('|')) {
    return key.split('|').map((k) => lookup(profile, k)).find(Boolean) ?? '';
  }
  if (key === 'experience+projects') {
    return [lookup(profile, 'professional.experience'), lookup(profile, 'projects')].filter(Boolean).join('\n\n');
  }
  if (key === 'educationSummary') {
    if (!profile.sharing.education.autofill) return '';
    return profile.data.education
      .map((e) =>
        [
          [e.degree, e.branch].filter(Boolean).join(' in '),
          e.college,
          e.graduationYear && `Graduating ${e.graduationYear}`,
          e.cgpa && `CGPA ${e.cgpa}`,
        ]
          .filter(Boolean)
          .join(', '),
      )
      .filter(Boolean)
      .join('\n');
  }
  if (key === 'firstName' || key === 'lastName') {
    const [first = '', ...rest] = lookup(profile, 'personal.fullName').split(/\s+/);
    return key === 'firstName' ? first : rest.join(' ');
  }
  if (key === 'projects') {
    if (!profile.sharing.projects.autofill) return '';
    return profile.data.projects
      .filter((p) => p.name?.trim())
      .map((p) =>
        [p.technologies ? `${p.name} (${p.technologies})` : p.name, p.description, p.link || p.repository]
          .filter(Boolean)
          .join('\n'),
      )
      .join('\n\n');
  }
  const [section, field] = key.split('.') as [SectionKey, string];
  if (!profile.sharing[section].autofill) return '';
  // ponytail: only the first education entry; let the user pick one if that is wrong often
  return profile.data[section]?.[0]?.[field]?.trim() ?? '';
}

function valueFor(f: FieldInfo, profile: Profile): string {
  if (isSensitive(f) || isDeclaration(f)) return '';
  // a custom field applies only when its label is exactly the page's label
  const custom =
    profile.sharing.custom.autofill &&
    profile.custom.find((c) => c.label && words(c.label) === words(f.label));
  if (custom) return custom.value.trim();
  const key = matchKey(f);
  if (!key) return '';
  const value = lookup(profile, key);
  // a 10 character limit means the form wants the number without a country code
  const digits = value.replace(/\D/g, '');
  return key === 'personal.phone' && f.maxLength === 10 && digits.length > 10 ? digits.slice(-10) : value;
}

export function planFill(fields: FieldInfo[], profile: Profile): Proposal[] {
  return fields.flatMap((f) => {
    if (f.control === 'file') {
      const { resume } = profile;
      return resume && isResumeField(`${f.label} ${f.hint}`)
        ? [{ id: f.id, label: f.label || 'Resume', values: [resume.name], filled: f.filled }]
        : [];
    }
    const value = valueFor(f, profile);
    if (!value) return [];
    let values = [value];
    if (/^(select|select-multiple|radio|checkbox)$/.test(f.control)) {
      const key = matchKey(f);
      // a comma separated value is a list in priority order: first item is preferred
      const wanted = [value, ...value.split(/[,;\n]/).map((v) => v.trim())].filter(Boolean);
      const matches = [
        ...new Set(wanted.flatMap((w) => f.options.filter((o) => sameOption(o, w, key)).slice(0, 1))),
      ];
      // several choices allowed: take every match; otherwise only the highest priority one
      values = f.control === 'select' || f.control === 'radio' ? matches.slice(0, 1) : matches;
      // a lone box is a yes/no
      if (f.control === 'checkbox' && f.options.length === 1 && /^(yes|true)$/i.test(value)) values = f.options;
    }
    return values.length ? [{ id: f.id, label: f.label || f.hint, values, filled: f.filled }] : [];
  });
}
