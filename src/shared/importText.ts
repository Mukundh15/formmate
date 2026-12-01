// Turns a chatbot's reply into profile values the user can review.
import { isSensitive } from './match';
import { SECTIONS, type Entry, type Profile, type SectionKey } from './profile';

export function buildImportPrompt() {
  const shape = Object.fromEntries(
    SECTIONS.map((s) => {
      const entry = Object.fromEntries(s.fields.map((f) => [f.key, '']));
      return [s.key, 'repeat' in s ? [entry] : entry];
    }),
  );
  return `Fill in this JSON with what you know about me, for my job application autofill tool.
Rules:
- Reply with only the JSON, inside one code block.
- Leave a value as "" if you do not know it. Never guess or make anything up.
- Every value is a string. Separate skills with commas. Dates of birth use YYYY-MM-DD.
- Add one array item per education entry and per project.
- Put anything else useful in "custom" as {"label": "...", "value": "..."}.
- Never include passwords, ID numbers, bank or card details.

${JSON.stringify({ ...shape, custom: [{ label: '', value: '' }] }, null, 2)}`;
}

export interface Proposed {
  section: SectionKey | 'custom';
  /** entry number inside the section */
  index: number;
  key: string;
  label: string;
  value: string;
  /** what the profile has now */
  current: string;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// chatbots often answer with numbers or lists where text was asked for
const asText = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number'
    ? String(v).trim()
    : Array.isArray(v)
      ? v.map(asText).filter(Boolean).join(', ')
      : '';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function parseImport(reply: string, profile: Profile): Proposed[] {
  const json = reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1);
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That is not the JSON reply. Use "Read with my AI key" for ordinary text.');
  }
  if (!isObject(data)) throw new Error('No profile information found.');
  const out: Proposed[] = [];

  for (const section of SECTIONS) {
    const raw = data[section.key];
    const incoming = (Array.isArray(raw) ? raw : [raw]).filter(isObject);
    const existing: Entry[] = profile.data[section.key] ?? [];
    const taken = new Set<number>();
    let added = existing.length;

    for (const entry of 'repeat' in section ? incoming : incoming.slice(0, 1)) {
      const values = section.fields
        .map((f) => ({ field: f, value: asText(entry[f.key]) }))
        .filter((v) => v.value && (v.field.key !== 'dateOfBirth' || /^\d{4}-\d{2}-\d{2}$/.test(v.value)));
      if (!values.length) continue;

      let index = 0;
      if ('repeat' in section) {
        // merge into the entry with the same name, else an empty one, else a new one:
        // never mix two different projects or colleges
        const id = section.fields[0].key;
        const name = asText(entry[id]);
        index = existing.findIndex((e, i) => !taken.has(i) && name && same(e[id] ?? '', name));
        if (index < 0) index = existing.findIndex((e, i) => !taken.has(i) && !Object.values(e).some(Boolean));
        if (index < 0) index = added++;
        taken.add(index);
      }
      for (const { field, value } of values) {
        const current = existing[index]?.[field.key] ?? '';
        if (!same(current, value)) {
          out.push({ section: section.key, index, key: field.key, label: field.label, value, current });
        }
      }
    }
  }

  for (const item of (Array.isArray(data.custom) ? data.custom : []).filter(isObject)) {
    const label = asText(item.label);
    const value = asText(item.value);
    if (!label || !value || isSensitive({ control: 'text', label, hint: '', autocomplete: '' })) continue;
    const current = profile.custom.find((c) => same(c.label, label))?.value ?? '';
    if (!same(current, value)) out.push({ section: 'custom', index: 0, key: label, label, value, current });
  }

  if (!out.length) throw new Error('Nothing new found in that reply.');
  return out;
}

export function applyImport(profile: Profile, chosen: Proposed[]): Profile {
  const next = structuredClone(profile);
  for (const p of chosen) {
    if (p.section === 'custom') {
      const found = next.custom.find((c) => same(c.label, p.key));
      if (found) found.value = p.value;
      else next.custom.push({ id: crypto.randomUUID(), label: p.key, value: p.value });
      continue;
    }
    const entries = next.data[p.section];
    while (entries.length <= p.index) entries.push({});
    entries[p.index][p.key] = p.value;
  }
  // unticked entries must not leave blank gaps
  for (const section of SECTIONS) {
    const kept = next.data[section.key].filter((e) => Object.values(e).some(Boolean));
    next.data[section.key] = kept.length ? kept : [{}];
  }
  return next;
}
