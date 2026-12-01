import { useCallback, useEffect, useState } from 'react';
import { clear, getAll, remove } from '../shared/db';
import type { Draft, DraftSettings } from '../shared/drafts';
import type { Answer } from './history';

const when = (time: number) => new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const includes = (text: string, query: string) => text.toLowerCase().includes(query.trim().toLowerCase());

export default function DraftsPage() {
  const [tab, setTab] = useState<'drafts' | 'answers'>('drafts');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [settings, setSettings] = useState<DraftSettings>({ off: false, blocked: [] });
  const [keepHistory, setKeepHistory] = useState(true);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setDrafts((await getAll<Draft>('drafts')).sort((a, b) => b.updatedAt - a.updatedAt));
    setAnswers((await getAll<Answer>('answers')).sort((a, b) => b.createdAt - a.createdAt));
    const stored = await chrome.storage.local.get(['drafts', 'keepHistory']);
    setSettings((stored.drafts as DraftSettings | undefined) ?? { off: false, blocked: [] });
    setKeepHistory((stored.keepHistory as boolean | undefined) ?? true);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function saveSettings(next: DraftSettings) {
    setSettings(next);
    chrome.storage.local.set({ drafts: next });
  }

  const shownDrafts = drafts.filter((d) => includes(`${d.title} ${d.page} ${d.fields.map((f) => f.values.join(' ')).join(' ')}`, query));
  const shownAnswers = answers.filter((a) => includes(`${a.question} ${a.answer} ${a.site}`, query));

  return (
    <>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-900">
        {(['drafts', 'answers'] as const).map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className="rounded-lg py-1.5 font-medium aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-slate-800"
            onClick={() => setTab(t)}
          >
            {t === 'drafts' ? `Form drafts (${drafts.length})` : `AI answers (${answers.length})`}
          </button>
        ))}
      </div>
      <input className="input" aria-label="Search history" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />

      {tab === 'drafts' ? (
        <>
          <div className="card space-y-2">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={!settings.off} onChange={(e) => saveSettings({ ...settings, off: !e.target.checked })} />
              Save what I type in forms
            </label>
            <p className="muted text-xs">Kept on this computer for 30 days. Passwords, OTPs, card details and sign-in pages are skipped.</p>
            {settings.blocked.map((origin) => (
              <p key={origin} className="flex items-center justify-between gap-2 text-xs">
                <span className="break-all">Off for {origin}</span>
                <button className="btn" onClick={() => saveSettings({ ...settings, blocked: settings.blocked.filter((o) => o !== origin) })}>
                  Turn on
                </button>
              </p>
            ))}
          </div>
          {!shownDrafts.length && <p className="muted card">No drafts yet. They appear as you type into forms.</p>}
          {shownDrafts.map((d) => {
            const origin = new URL(d.url).origin;
            return (
              <article key={d.id} className="card space-y-2">
                <h2 className="font-semibold break-words">{d.title || d.page}</h2>
                <p className="muted text-xs break-all">
                  {d.page} · {when(d.updatedAt)}
                  {d.status === 'likely-submitted' && ' · looks submitted'}
                </p>
                <details>
                  <summary className="muted">{d.fields.length} saved field(s)</summary>
                  <dl className="mt-1 space-y-1">
                    {d.fields.map((f) => (
                      <div key={f.sig}>
                        <dt className="font-medium">{f.label || 'Field'}</dt>
                        <dd className="muted break-words whitespace-pre-wrap">{f.values.join(', ')}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
                <div className="flex flex-wrap gap-1.5">
                  <button className="btn-primary" onClick={() => chrome.tabs.create({ url: d.url })}>Open page</button>
                  <button className="btn" onClick={() => remove('drafts', d.id).then(load)}>Delete</button>
                  {!settings.blocked.includes(origin) && (
                    <button className="btn" onClick={() => saveSettings({ ...settings, blocked: [...settings.blocked, origin] })}>
                      Never save this site
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {!!drafts.length && (
            <button className="btn text-red-600 dark:text-red-400" onClick={() => confirm('Delete all drafts?') && clear('drafts').then(load)}>
              Delete all drafts
            </button>
          )}
        </>
      ) : (
        <>
          <label className="card flex items-center gap-2">
            <input
              type="checkbox"
              checked={keepHistory}
              onChange={(e) => {
                setKeepHistory(e.target.checked);
                chrome.storage.local.set({ keepHistory: e.target.checked });
              }}
            />
            Keep a history of AI answers
          </label>
          {!shownAnswers.length && <p className="muted card">Nothing yet.</p>}
          {shownAnswers.map((a) => (
            <article key={a.id} className="card space-y-2">
              <h2 className="line-clamp-2 font-semibold break-words">{a.question}</h2>
              <p className="muted text-xs">{[a.site, when(a.createdAt)].filter(Boolean).join(' · ')}</p>
              <p className="break-words whitespace-pre-wrap">{a.answer}</p>
              <div className="flex gap-1.5">
                <button className="btn" onClick={() => navigator.clipboard.writeText(a.answer)}>Copy</button>
                <button className="btn" onClick={() => remove('answers', a.id).then(load)}>Delete</button>
              </div>
            </article>
          ))}
          {!!answers.length && (
            <button className="btn text-red-600 dark:text-red-400" onClick={() => confirm('Delete all answers?') && clear('answers').then(load)}>
              Delete all answers
            </button>
          )}
        </>
      )}
    </>
  );
}
