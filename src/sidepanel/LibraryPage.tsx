import { useEffect, useState } from 'react';
import { getAll, put, remove } from '../shared/db';
import { matches, newPrompt, STARTERS, withVersion, type Prompt } from '../shared/prompts';

export default function LibraryPage({ use }: { use: (promptId: string) => void }) {
  const [prompts, setPrompts] = useState<Prompt[]>();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Prompt>();

  const load = () => getAll<Prompt>('prompts').then((l) => setPrompts(l.sort((a, b) => b.updatedAt - a.updatedAt)));
  useEffect(() => {
    load();
  }, []);

  if (!prompts) return <p className="muted">Loading…</p>;

  async function save() {
    const previous = prompts!.find((p) => p.id === editing!.id);
    await put('prompts', withVersion(previous, editing!));
    setEditing(undefined);
    await load();
  }

  if (editing) {
    const set = (patch: Partial<Prompt>) => setEditing({ ...editing, ...patch });
    return (
      <div className="card space-y-3">
        <input className="input" aria-label="Title" placeholder="Title" value={editing.title} onChange={(e) => set({ title: e.target.value })} />
        <input className="input" aria-label="Category" placeholder="Category" value={editing.category} onChange={(e) => set({ category: e.target.value })} />
        <input
          className="input"
          aria-label="Tags"
          placeholder="Tags, separated by commas"
          defaultValue={editing.tags.join(', ')}
          onChange={(e) => set({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
        />
        <input className="input" aria-label="Description" placeholder="Description or how to use it" value={editing.description} onChange={(e) => set({ description: e.target.value })} />
        <textarea
          className="input"
          rows={8}
          aria-label="Prompt"
          placeholder="Write the prompt. Use {{company}} for parts that change."
          value={editing.body}
          onChange={(e) => set({ body: e.target.value })}
        />
        <div className="flex gap-2">
          <button className="btn-primary" disabled={!editing.body.trim()} onClick={save}>Save prompt</button>
          <button className="btn" onClick={() => setEditing(undefined)}>Cancel</button>
        </div>
        {!!editing.versions.length && (
          <details>
            <summary className="font-medium">Earlier versions ({editing.versions.length})</summary>
            {editing.versions.map((v) => (
              <div key={v.savedAt} className="mt-2 space-y-1 border-t border-slate-200 pt-2 dark:border-slate-800">
                <p className="muted whitespace-pre-wrap">{v.body}</p>
                <button className="btn" onClick={() => set({ body: v.body })}>Restore</button>
              </div>
            ))}
          </details>
        )}
      </div>
    );
  }

  const shown = prompts.filter((p) => matches(p, query));

  return (
    <>
      <div className="flex gap-2">
        <input className="input" aria-label="Search prompts" placeholder="Search prompts" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn-primary shrink-0" onClick={() => setEditing(newPrompt())}>New</button>
      </div>
      {!prompts.length && (
        <div className="card space-y-3">
          <p className="muted">Save prompts you wrote or collected, then reuse them in the AI tab.</p>
          <button
            className="btn"
            onClick={async () => {
              for (const starter of STARTERS) await put('prompts', newPrompt(starter));
              await load();
            }}
          >
            Add starter prompts
          </button>
        </div>
      )}
      {shown.map((p) => (
        <article key={p.id} className="card space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-semibold break-words">{p.title || 'Untitled'}</h2>
            <span className="shrink-0 rounded-full bg-indigo-100 px-2 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {p.category}
            </span>
          </div>
          <p className="muted line-clamp-2 break-words">{p.description || p.body}</p>
          {!!p.tags.length && <p className="muted text-xs">#{p.tags.join(' #')}</p>}
          <div className="flex flex-wrap gap-1.5">
            <button className="btn-primary" onClick={() => use(p.id)}>Use</button>
            <button className="btn" onClick={() => setEditing(p)}>Edit</button>
            <button
              className="btn"
              onClick={async () => {
                await put('prompts', newPrompt({ ...p, id: crypto.randomUUID(), title: `${p.title} (copy)`, updatedAt: Date.now() }));
                await load();
              }}
            >
              Duplicate
            </button>
            <button
              className="btn text-red-600 dark:text-red-400"
              onClick={async () => {
                if (!confirm(`Delete "${p.title || 'Untitled'}"?`)) return;
                await remove('prompts', p.id);
                await load();
              }}
            >
              Delete
            </button>
          </div>
        </article>
      ))}
    </>
  );
}
