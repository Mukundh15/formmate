import { useCallback, useEffect, useState } from 'react';
import { loadSettings } from '../ai/client';
import { isWrittenQuestion } from '../ai/context';
import { planQuestions } from '../shared/declarations';
import { planFill } from '../shared/match';
import { getAll } from '../shared/db';
import type { Draft } from '../shared/drafts';
import { completeness, type Profile } from '../shared/profile';
import type { Page } from './App';
import { activeTabId, scanFrames } from './page';

interface Found {
  fill: number;
  ask: number;
  write: number;
}

async function inspect(profile: Profile): Promise<Found> {
  const frames = await scanFrames(await activeTabId());
  const found = { fill: 0, ask: 0, write: 0 };
  for (const { url, fields } of frames) {
    found.fill += planFill(fields, profile).filter((p) => !p.filled).length;
    found.ask += planQuestions(fields, profile.answers ?? [], url).length;
    found.write += fields.filter((f) => isWrittenQuestion(f) && !f.filled).length;
  }
  return found;
}

export default function Dashboard({ profile, go }: { profile?: Profile; go: (page: Page) => void }) {
  const [found, setFound] = useState<Found | null>();
  const [model, setModel] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);

  const refresh = useCallback(() => {
    if (!profile) return;
    inspect(profile).then(setFound, () => setFound(null));
  }, [profile]);

  useEffect(() => {
    refresh();
    chrome.tabs.onActivated.addListener(refresh);
    return () => chrome.tabs.onActivated.removeListener(refresh);
  }, [refresh]);

  useEffect(() => {
    getAll<Draft>('drafts').then((all) =>
      setDrafts(all.filter((d) => d.status === 'active').sort((a, b) => b.updatedAt - a.updatedAt)),
    );
  }, []);

  useEffect(() => {
    loadSettings().then((s) => {
      const c = s.configs[s.provider];
      setModel(c?.key ? c.model : '');
    });
  }, []);

  const percent = profile ? completeness(profile) : 0;

  if (!profile || percent === 0) {
    const steps: [string, string, Page][] = [
      ['Add your details', 'Type them once. They stay on this device.', 'Profile'],
      ['Connect AI (optional)', 'Add a Groq or OpenAI key for written answers.', 'Settings'],
      ['Open any form', 'Review what FormMate found, then fill.', 'Autofill'],
    ];
    return (
      <>
        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white">
          <p className="text-base font-semibold">Welcome to FormMate</p>
          <p className="text-indigo-100">Three steps and forms get much quicker.</p>
        </div>
        <ol className="space-y-2">
          {steps.map(([title, text, page], i) => (
            <li key={title}>
              <button className="card flex w-full items-center gap-3 text-left hover:border-indigo-400" onClick={() => go(page)}>
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-indigo-100 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {i + 1}
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="muted">{text}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </>
    );
  }

  const stats: [keyof Found, string][] = [
    ['fill', 'ready to fill'],
    ['ask', 'to confirm'],
    ['write', 'to write'],
  ];

  return (
    <>
      <section className="rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 p-4 text-white shadow-md shadow-indigo-600/20">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold !text-white">This page</h2>
          <button className="rounded-lg bg-white/15 px-2 py-1 text-xs hover:bg-white/25" onClick={refresh}>
            Refresh
          </button>
        </div>
        {found ? (
          <dl className="my-3 grid grid-cols-3 gap-2 text-center">
            {stats.map(([key, label]) => (
              <div key={key} className="rounded-xl bg-white/12 py-2">
                <dd className="text-2xl font-bold">{found[key]}</dd>
                <dt className="text-xs text-indigo-100">{label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <p className="my-3 text-indigo-100">
            {found === null ? 'Cannot read this page. Open a website with a form, or reload it.' : 'Looking…'}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button className="rounded-xl bg-white py-2 font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => go('Autofill')}>
            Fill this page
          </button>
          <button className="rounded-xl bg-white/15 py-2 font-semibold hover:bg-white/25" onClick={() => go('AI')}>
            Write with AI
          </button>
        </div>
      </section>

      <button className="card block w-full text-left hover:border-indigo-400" onClick={() => go('Profile')}>
        <span className="flex justify-between">
          <span className="font-semibold">{profile.name || 'Untitled profile'}</span>
          <span className="muted">{percent}% complete</span>
        </span>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <span className="block h-full rounded-full bg-indigo-600" style={{ width: `${percent}%` }} />
        </span>
      </button>

      <button className="card flex w-full items-center justify-between gap-3 text-left hover:border-indigo-400" onClick={() => go('Settings')}>
        <span className="min-w-0">
          <span className="block font-semibold">AI assistant</span>
          <span className="muted block truncate">{model || 'Add an API key to use it'}</span>
        </span>
        <span className={`size-2.5 shrink-0 rounded-full ${model ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`} />
      </button>

      <button className="card block w-full text-left hover:border-indigo-400" onClick={() => go('Drafts')}>
        <span className="block font-semibold">Unfinished drafts ({drafts.length})</span>
        {drafts.slice(0, 3).map((d) => (
          <span key={d.id} className="muted block truncate">{d.title || d.page}</span>
        ))}
        {!drafts.length && <span className="muted block">What you type in forms is saved here.</span>}
      </button>
    </>
  );
}
