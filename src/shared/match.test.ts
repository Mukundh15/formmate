import { expect, test } from 'vitest';
import { profileContext } from '../ai/context';
import { matchKey, planFill, type FieldInfo } from './match';
import { newProfile } from './profile';

const field = (label: string, extra: Partial<FieldInfo> = {}): FieldInfo => ({
  id: 0,
  control: 'text',
  label,
  hint: '',
  autocomplete: '',
  options: [],
  filled: false,
  ...extra,
});

test('recognises common job application fields', () => {
  const cases: [string, string][] = [
    ['Full name *', 'personal.fullName'],
    ['Email address', 'personal.email'],
    ['Mobile Number', 'personal.phone'],
    ['College / University', 'education.college'],
    ['Degree', 'education.degree'],
    ['Technical skills', 'professional.skills'],
    ['Work experience', 'professional.experience'],
    ['LinkedIn Profile URL', 'social.linkedin'],
    ['GitHub', 'social.github'],
  ];
  for (const [label, key] of cases) expect(matchKey(field(label)), label).toBe(key);
  expect(matchKey(field('', { hint: 'firstName' }))).toBe('firstName');
});

test('stays quiet when unsure or sensitive', () => {
  for (const label of [
    'Company name',
    'Username',
    "Father's name",
    'Reference email',
    'College email',
    'Why should we hire you?',
    'Describe your technical skills',
    'Password',
    'Enter OTP',
    'Card number',
    'CVV',
  ]) {
    expect(matchKey(field(label)), label).toBeNull();
  }
  expect(matchKey(field('Email', { control: 'password' }))).toBeNull();
  expect(matchKey(field('Name', { autocomplete: 'cc-name' }))).toBeNull();
});

test('plans values, options and sharing permissions', () => {
  const p = newProfile('t');
  p.data.personal = [{ fullName: 'Asha Rao', email: 'a@example.com' }];
  p.data.education = [{ degree: 'B.Tech' }];
  p.data.professional = [{ skills: 'React, SQL' }];
  p.custom = [{ id: '1', label: 'Newsletter', value: 'Yes' }];
  const fields = [
    field('First name', { id: 1 }),
    field('Last name', { id: 2 }),
    field('Degree', { id: 3, control: 'select', options: ['Select', 'B. Tech', 'M.Tech'] }),
    field('Skills', { id: 4, control: 'checkbox', options: ['React', 'Java', 'SQL'] }),
    field('Newsletter', { id: 5, control: 'radio', options: ['Yes', 'Later'] }),
    field('Email', { id: 6, control: 'email' }),
    field('I agree to the terms', { id: 7, control: 'checkbox', options: ['I agree to the terms'] }),
  ];
  expect(planFill(fields, p).map((x) => [x.id, x.values])).toEqual([
    [1, ['Asha']],
    [2, ['Rao']],
    [3, ['B. Tech']],
    [4, ['React', 'SQL']],
    [5, ['Yes']],
    [6, ['a@example.com']],
  ]);
  p.sharing.personal.autofill = false;
  expect(planFill(fields, p).map((x) => x.id)).toEqual([3, 4, 5]);
});

test('does not fill codes or ratings, and understands other wordings', () => {
  for (const label of ['College ID', 'University Roll Number', 'Skill level', 'Years of experience in Java', 'Department']) {
    expect(matchKey(field(label)), label).toBeNull();
  }
  const cases: [string, string][] = [
    ['WhatsApp Number', 'personal.phone'],
    ['Course', 'education.degree'],
    ['Current Company', 'professional.currentCompany'],
    ['Total Experience', 'professional.yearsOfExperience'],
    ['Work Experience (years)', 'professional.yearsOfExperience'],
    ['Years of experience', 'professional.yearsOfExperience'],
    ['Professional Summary', 'professional.summary'],
    ['Achievements', 'professional.achievements'],
    ['Leadership experience', 'professional.leadership'],
    ['Percentage / CGPA', 'education.cgpa'],
    ['Email ID', 'personal.email'],
  ];
  for (const [label, key] of cases) expect(matchKey(field(label)), label).toBe(key);
  expect(matchKey(field('Projects', { control: 'textarea' }))).toBe('projects');
  expect(matchKey(field('Project'))).toBeNull();
});

test('matches dropdown spellings, phone limits and projects', () => {
  const p = newProfile('t');
  p.data.personal = [{ phone: '+91 98765 43210' }];
  p.data.education = [{ degree: 'Bachelor of Technology', branch: 'Computer Science and Engineering' }];
  p.data.professional = [{ skills: 'Python, Java' }];
  p.data.projects = [{ name: 'One', technologies: 'React', description: 'First' }, { name: 'Two' }];
  const plan = planFill(
    [
      field('Degree', { id: 1, control: 'select', options: ['B.E', 'B.Tech'] }),
      field('Branch', { id: 2, control: 'select', options: ['ECE', 'CSE'] }),
      field('Department', { id: 3, control: 'radio', options: ['Computer Science & Engineering (CSE)', 'IT'] }),
      field('Programming Languages', { id: 4, control: 'checkbox', options: ['Python', 'Ruby'] }),
      field('Mobile', { id: 5, maxLength: 10 }),
      field('Mobile', { id: 6 }),
      field('Projects', { id: 7, control: 'textarea' }),
    ],
    p,
  );
  expect(plan.map((x) => x.values[0])).toEqual([
    'B.Tech',
    'CSE',
    'Computer Science & Engineering (CSE)',
    'Python',
    '9876543210',
    '+91 98765 43210',
    'One (React)\nFirst\n\nTwo',
  ]);
});

test('uses list order as priority and picks every match where several are allowed', () => {
  const p = newProfile('t');
  p.data.professional = [{ skills: 'Python, Java, SQL' }];
  p.custom = [{ id: '1', label: 'Preferred location', value: 'Hyderabad, Bangalore, Chennai' }];
  p.sharing.custom.autofill = true;
  const options = ['Chennai', 'Bangalore', 'Pune'];
  const plan = planFill(
    [
      field('Preferred location', { id: 1, control: 'select', options }),
      field('Preferred location', { id: 2, control: 'radio', options }),
      field('Preferred location', { id: 3, control: 'checkbox', options }),
      field('Skills', { id: 4, control: 'select-multiple', options: ['SQL', 'Ruby', 'Python'] }),
      field('Programming Languages', { id: 5, control: 'select', options: ['Java', 'Python'] }),
      field('Preferred location', { id: 6, control: 'select', options: ['Delhi'] }),
    ],
    p,
  );
  expect(plan.map((x) => [x.id, x.values])).toEqual([
    [1, ['Bangalore']],
    [2, ['Bangalore']],
    [3, ['Bangalore', 'Chennai']],
    [4, ['Python', 'SQL']],
    [5, ['Python']],
  ]);
});

test('handles combined boxes, link choices, job preferences and resume uploads', () => {
  const p = newProfile('t');
  p.data.education = [{ degree: 'B.Tech', branch: 'CSE', college: 'NIT', graduationYear: '2027' }];
  p.data.professional = [{ experience: 'Intern at X' }];
  p.data.projects = [{ name: 'One' }];
  p.data.social = [{ github: 'https://github.com/asha' }];
  p.data.preferences = [{ noticePeriod: 'Immediate', preferredLocation: 'Pune, Delhi', expectedSalary: '30000' }];
  p.data.personal = [{ location: 'Nagpur' }];
  p.resume = { name: 'cv.pdf', data: 'data:application/pdf;base64,AA==', text: '', ai: true };
  const plan = planFill(
    [
      field('Experience and projects', { id: 1, control: 'textarea' }),
      field('Education or relevant training', { id: 2, control: 'textarea' }),
      field('Portfolio, website or GitHub', { id: 3, control: 'url' }),
      field('Notice period', { id: 4 }),
      field('Preferred location', { id: 5, control: 'select', options: ['Delhi', 'Mumbai'] }),
      field('Expected stipend', { id: 6, control: 'number' }),
      field('Upload your resume', { id: 7, control: 'file' }),
      field('Upload cover letter', { id: 8, control: 'file' }),
      field('Current location', { id: 9 }),
    ],
    p,
  );
  expect(plan.map((x) => [x.id, x.values[0]])).toEqual([
    [1, 'Intern at X\n\nOne'],
    [2, 'B.Tech in CSE, NIT, Graduating 2027'],
    [3, 'https://github.com/asha'],
    [4, 'Immediate'],
    [5, 'Delhi'],
    [6, '30000'],
    [7, 'cv.pdf'],
    [9, 'Nagpur'],
  ]);
});

test('fills gender and similar details from choices, and keeps them from AI', () => {
  const p = newProfile('t');
  p.data.personal = [{ gender: 'Male', nationality: 'Indian' }];
  const plan = planFill(
    [
      field('Gender', { id: 1, control: 'radio', options: ['Female', 'Man', 'Prefer not to say'] }),
      field('Select your gender', { id: 2, control: 'select', options: ['Female', 'Male'] }),
      field('Nationality', { id: 3 }),
      field("Father's gender", { id: 4 }),
    ],
    p,
  );
  expect(plan.map((x) => [x.id, x.values[0]])).toEqual([
    [1, 'Man'],
    [2, 'Male'],
    [3, 'Indian'],
  ]);
  p.sharing.personal.ai = true;
  expect(profileContext(p)).not.toMatch(/Male|Indian/);
});
