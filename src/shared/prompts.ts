export interface Prompt {
  id: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  /** may contain {{variables}} */
  body: string;
  versions: { body: string; savedAt: number }[];
  lastUsedAt?: number;
  updatedAt: number;
}

export const newPrompt = (p: Partial<Prompt> = {}): Prompt => ({
  id: crypto.randomUUID(),
  title: '',
  description: '',
  category: 'General',
  tags: [],
  body: '',
  versions: [],
  updatedAt: Date.now(),
  ...p,
});

const VARIABLE = /\{\{\s*([\w ]+?)\s*\}\}/g;

export const variables = (body: string) => [...new Set([...body.matchAll(VARIABLE)].map((m) => m[1]))];

/** An unfilled variable stays visible, so it is noticed before sending. */
export const render = (body: string, values: Record<string, string>) =>
  body.replace(VARIABLE, (all, name) => values[name]?.trim() || all);

/** Saving a changed body keeps the previous one (newest first, ten at most). */
export function withVersion(previous: Prompt | undefined, next: Prompt): Prompt {
  const changed = previous && previous.body && previous.body !== next.body;
  return {
    ...next,
    versions: changed
      ? [{ body: previous.body, savedAt: previous.updatedAt }, ...next.versions].slice(0, 10)
      : next.versions,
    updatedAt: Date.now(),
  };
}

export const matches = (p: Prompt, query: string) =>
  [p.title, p.description, p.category, p.tags.join(' '), p.body].join(' ').toLowerCase().includes(query.trim().toLowerCase());

export const STARTERS: Partial<Prompt>[] = [
  { title: 'Professional email', category: 'Email', body: 'Write a polite, professional email to {{recipient}} about {{topic}}. Keep it under 120 words.' },
  { title: 'Internship application', category: 'Applications', body: 'I am applying for the {{role}} role at {{company}}. Connect my most relevant project to what they need.' },
  { title: 'LinkedIn connection note', category: 'LinkedIn', body: 'Write a connection note to {{name}} at {{company}}. Under 280 characters, friendly, no flattery.' },
  { title: 'Explain a project', category: 'Projects', body: 'Explain my project {{project}}: the problem, what I built, and the result, in plain words.' },
  { title: 'Resume bullet points', category: 'Resume', body: 'Turn my work on {{project}} into 3 resume bullet points that start with action verbs. Do not invent numbers.' },
];
