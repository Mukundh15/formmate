import { expect, test } from 'vitest';
import { planQuestions } from './declarations';
import { planFill, type FieldInfo } from './match';
import { exportProfile, importProfile, newProfile, type SavedAnswer } from './profile';

const field = (label: string, extra: Partial<FieldInfo> = {}): FieldInfo => ({
  id: 0,
  control: 'radio',
  label,
  hint: '',
  autocomplete: '',
  options: ['Yes', 'No'],
  filled: false,
  ...extra,
});
const saved = (key: string, answer = 'No'): SavedAnswer => ({ key, question: key, answer: [answer] });
const ask = (label: string, answers: SavedAnswer[] = [], page = 'https://a.test/apply') =>
  planQuestions([field(label)], answers, page)[0];

test('reuses an answer only for the same meaning', () => {
  const answers = [saved('disability'), saved('gov-self')];
  expect(ask('Do you have any disability?', answers).suggested).toEqual(['No']);
  expect(ask('Are you a person with a disability? *', answers).suggested).toEqual(['No']);
  expect(ask('Are you currently a government employee?', answers).suggested).toEqual(['No']);
  // different subject or an added qualifier is a different question
  for (const label of [
    'Is any family member a government employee?',
    'Are you a government employee or a family member of a government employee?',
    'Do you need accommodation for a disability?',
    'Does your dependent have any disability?',
  ]) {
    expect(ask(label, answers).suggested, label).toEqual([]);
  }
});

test('unknown stays unanswered; site specific and follow-up answers stay put', () => {
  expect(ask('Are you a veteran?').suggested).toEqual([]);
  const first = ask('Have you previously worked for this organization?');
  const answers = [saved(first.key!)];
  expect(ask('Have you previously worked for this organization?', answers).suggested).toEqual(['No']);
  expect(ask('Have you previously worked for this organization?', answers, 'https://b.test/apply').suggested).toEqual([]);
  expect(ask('If yes, is it a central government role?').key).toBeNull();
  // a saved answer that is not among the options is not forced onto them
  expect(ask('Veteran status', [saved('veteran', 'I am not a veteran')]).suggested).toEqual([]);
});

test('declarations are never filled from the profile, and consent is not asked', () => {
  const p = newProfile('t');
  p.data.personal = [{ location: 'Hyderabad' }];
  p.custom = [{ id: '1', label: 'Willing to relocate', value: 'Yes' }];
  p.sharing.custom.autofill = true;
  expect(
    planFill(
      [field('Willing to relocate?'), field('Are you willing to relocate to this location?', { control: 'text' })],
      p,
    ),
  ).toEqual([]);
  const consent = field('I declare I am eligible', { control: 'checkbox', options: ['I declare I am eligible'] });
  expect(planQuestions([consent], [], 'x')).toEqual([]);
});

test('saved answers survive export and import', () => {
  const p = newProfile('t');
  p.answers = [saved('veteran')];
  expect(importProfile(exportProfile(p)).answers).toEqual([saved('veteran')]);
});
