import { expect, test } from 'vitest';
import type { FieldInfo } from '../shared/match';
import { newProfile } from '../shared/profile';
import { baseUrlOf, describeError, pickModel } from './client';
import { buildMessages, isWrittenQuestion, profileContext } from './context';

const field = (label: string, control = 'textarea'): FieldInfo => ({
  id: 0,
  control,
  label,
  hint: '',
  autocomplete: '',
  options: [],
  filled: false,
});

test('sends only what is allowed for AI', () => {
  const p = newProfile('t');
  p.data.personal = [{ fullName: 'Asha Rao', phone: '999' }];
  p.data.professional = [{ skills: 'React' }];
  p.custom = [{ id: '1', label: 'Passport number', value: 'X123' }];
  p.answers = [{ key: 'disability', question: 'Disability?', answer: ['Yes'] }];
  p.sharing.custom.ai = true;
  const context = profileContext(p);
  expect(context).toContain('React');
  for (const secret of ['Asha', '999', 'X123', 'Disability']) expect(context).not.toContain(secret);
  expect(buildMessages({ question: 'Why?', profile: context, instructions: '', maxLength: 50 })[1].content).toContain(
    'at most 50',
  );
});

test('offers AI only for written questions', () => {
  expect(isWrittenQuestion(field('Why should we hire you?'))).toBe(true);
  expect(isWrittenQuestion(field('Describe a project you are proud of', 'text'))).toBe(true);
  for (const label of ['Skills', 'Password', 'Do you have a disability? Explain', 'Are you willing to relocate?']) {
    expect(isWrittenQuestion(field(label)), label).toBe(false);
  }
});

test('protects the key', () => {
  const custom = (baseUrl: string) => baseUrlOf('custom', { key: 'k', model: 'm', baseUrl });
  expect(custom('https://x.test/v1/')).toBe('https://x.test/v1');
  expect(custom('http://localhost:11434/v1')).toBe('http://localhost:11434/v1');
  for (const bad of ['http://x.test/v1', 'http://localhost.evil.test/v1', '']) expect(() => custom(bad), bad).toThrow();
  // a stored custom address cannot redirect a built-in provider's key
  expect(baseUrlOf('groq', { key: 'k', model: 'm', baseUrl: 'https://evil.test' })).toContain('api.groq.com');
  expect(describeError(401, 'Incorrect key sk-abc')).not.toContain('sk-abc');
  expect(describeError(429, undefined, '7')).toContain('7 seconds');
});

test('resume text is shared without contact details, and answers default to short', () => {
  const p = newProfile('t');
  p.data.personal = [{ fullName: 'Asha Rao' }];
  p.resume = {
    name: 'cv.pdf',
    data: '',
    ai: true,
    text: 'ASHA RAO asha@example.com +91 98765 43210 linkedin.com/in/asha Built a chatbot 2023 - 2027',
  };
  const context = profileContext(p);
  expect(context).toContain('Built a chatbot 2023 - 2027');
  for (const secret of ['ASHA', 'example.com', '43210', 'linkedin']) expect(context).not.toContain(secret);
  expect(buildMessages({ question: 'Why?', profile: '', instructions: '' })[1].content).toContain('under 60 words');
  p.resume.ai = false;
  expect(profileContext(p)).not.toContain('chatbot');
});

test('picks a sensible default model', () => {
  expect(pickModel(['allam-2-7b', 'llama-3.3-70b-versatile'])).toBe('llama-3.3-70b-versatile');
  expect(pickModel(['some-model'])).toBe('some-model');
});
