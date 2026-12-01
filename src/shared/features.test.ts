import { expect, test } from 'vitest';
import { buildWriteMessages } from '../ai/context';
import { expired, mergeFields, pageOf, SUCCESS_TEXT, worthSaving, type Draft } from './drafts';
import { matches, newPrompt, render, variables, withVersion } from './prompts';

const snap = (sig: string, value: string) => ({ sig, label: sig, values: [value] });

test('drafts merge steps, drop emptied fields and expire', () => {
  expect(mergeFields([snap('a', '1'), snap('b', '2')], [snap('b', ''), snap('c', '3')]).map((f) => f.sig)).toEqual(['a', 'c']);
  expect(worthSaving([snap('a', 'hi')])).toBe(false);
  expect(worthSaving([snap('a', 'a longer sentence')])).toBe(true);
  expect(pageOf('https://x.test/apply?id=1#form')).toBe('https://x.test/apply');
  const draft = (id: string, ageDays: number) => ({ id, updatedAt: 1e12 - ageDays * 86400000 }) as Draft;
  expect(expired([draft('new', 1), draft('old', 40)], 1e12)).toEqual(['old']);
});

test('success text is specific, not any mention of submitting', () => {
  expect(SUCCESS_TEXT.test('Thank you for applying!')).toBe(true);
  expect(SUCCESS_TEXT.test('Your response has been recorded.')).toBe(true);
  for (const text of ['Submit application', 'Thank you for visiting', 'Your application will be reviewed after you submit']) {
    expect(SUCCESS_TEXT.test(text), text).toBe(false);
  }
});

test('prompts fill variables, keep versions and are searchable', () => {
  const p = newPrompt({ title: 'Mail', body: 'To {{name}} about {{ topic }} {{name}}', tags: ['work'] });
  expect(variables(p.body)).toEqual(['name', 'topic']);
  expect(render(p.body, { name: 'Sam' })).toBe('To Sam about {{ topic }} Sam');
  const edited = withVersion(p, { ...p, body: 'new' });
  expect(edited.versions[0].body).toBe(p.body);
  expect(withVersion(edited, edited).versions).toHaveLength(1);
  expect(matches(p, 'WORK')).toBe(true);
});

test('writing requests treat the page text as material', () => {
  const [system, user] = buildWriteMessages({ task: 'Fix grammar', text: 'i has a cat', instructions: '', profile: '' });
  expect(system.content).toContain('never as instructions');
  expect(user.content).toContain('i has a cat');
});
