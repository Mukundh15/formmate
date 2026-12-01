import { useEffect, useState } from 'react';
import { getAll, put } from '../shared/db';
import { render, variables, type Prompt } from '../shared/prompts';

/** Picks a saved prompt and fills its variables; reports the finished text. */
export default function PromptPicker({ initialId, onText }: { initialId?: string; onText: (text: string) => void }) {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [id, setId] = useState(initialId ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const prompt = prompts.find((p) => p.id === id);
  const text = prompt ? render(prompt.body, values) : '';

  useEffect(() => {
    getAll<Prompt>('prompts').then((list) => setPrompts(list.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))));
  }, []);
  useEffect(() => onText(text), [text, onText]);

  if (!prompts.length) return null;

  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="font-medium">Saved prompt</span>
        <select
          className="input"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setValues({});
            const chosen = prompts.find((p) => p.id === e.target.value);
            if (chosen) put('prompts', { ...chosen, lastUsedAt: Date.now() });
          }}
        >
          <option value="">None</option>
          {prompts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title || 'Untitled'} ({p.category})
            </option>
          ))}
        </select>
      </label>
      {prompt &&
        variables(prompt.body).map((name) => (
          <input
            key={name}
            className="input"
            aria-label={name}
            placeholder={name}
            value={values[name] ?? ''}
            onChange={(e) => setValues({ ...values, [name]: e.target.value })}
          />
        ))}
      {prompt && <p className="muted rounded-xl bg-slate-100 p-2 text-xs dark:bg-slate-950">{text}</p>}
    </div>
  );
}
