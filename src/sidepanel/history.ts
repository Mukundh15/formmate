import { getAll, put, remove } from '../shared/db';

export interface Answer {
  id: string;
  question: string;
  answer: string;
  site: string;
  createdAt: number;
}

export async function saveAnswer(question: string, answer: string) {
  const { keepHistory = true } = await chrome.storage.local.get('keepHistory');
  if (!keepHistory) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : '';
  await put('answers', { id: crypto.randomUUID(), question: question.slice(0, 500), answer, site, createdAt: Date.now() });
  const all = (await getAll<Answer>('answers')).sort((a, b) => b.createdAt - a.createdAt);
  for (const old of all.slice(200)) await remove('answers', old.id);
}
