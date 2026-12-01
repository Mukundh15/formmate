import { expect, test } from 'vitest';
import { applyImport, buildImportPrompt, parseImport } from './importText';
import { newProfile } from './profile';

const reply = `Here you go:
\`\`\`json
{
  "personal": {"fullName": "Asha Rao", "email": "new@example.com", "dateOfBirth": "sometime", "password": "x"},
  "professional": {"skills": ["React", "SQL"]},
  "education": [{"college": "NIT", "cgpa": 8.5}],
  "projects": [{"name": "Two", "description": "Second"}],
  "custom": [{"label": "Hobby", "value": "Chess"}, {"label": "Passport number", "value": "X1"}]
}
\`\`\``;

test('reads a chatbot reply into reviewable values without mixing entries', () => {
  const p = newProfile('t');
  p.data.personal = [{ email: 'old@example.com' }];
  p.data.projects = [{ name: 'One' }];
  const found = parseImport(reply, p);
  expect(found.map((x) => `${x.section}.${x.key}.${x.index}`)).toEqual([
    'personal.fullName.0',
    'personal.email.0',
    'education.college.0',
    'education.cgpa.0',
    'professional.skills.0',
    'projects.name.1',
    'projects.description.1',
    'custom.Hobby.0',
  ]);
  expect(found[1].current).toBe('old@example.com');
  const next = applyImport(p, found.filter((x) => !x.current));
  expect(next.data.personal[0]).toEqual({ email: 'old@example.com', fullName: 'Asha Rao' });
  expect(next.data.projects).toEqual([{ name: 'One' }, { name: 'Two', description: 'Second' }]);
  expect(next.data.professional[0].skills).toBe('React, SQL');
  expect(next.custom[0]).toMatchObject({ label: 'Hobby', value: 'Chess' });
});

test('rejects ordinary text and offers every field in the prompt', () => {
  expect(() => parseImport('I am Asha', newProfile('t'))).toThrow(/not the JSON/);
  expect(buildImportPrompt()).toContain('"noticePeriod"');
});
