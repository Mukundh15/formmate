import { useEffect, useRef, useState } from 'react';
import { generate, loadSettings, PROVIDERS, type AiSettings } from '../ai/client';
import { buildMessages, isWrittenQuestion, LENGTHS, profileContext } from '../ai/context';
import type { FieldInfo } from '../shared/match';
import type { Profile } from '../shared/profile';
import { saveAnswer } from './history';
import { activeTabId, fillFrame, scanFrames } from './page';
import PromptPicker from './PromptPicker';

interface Target {
  tabId: number;
  frameId: number;
  url: string;
  field: FieldInfo;
}

const COMMON = [
  'Tell me about yourself.',
  'Why should we hire you?',
  'Why do you want to join us?',
  'Why are you interested in this role?',
  'Describe a project you are proud of.',
  'What are your strengths?',
  'What is your biggest weakness?',
  'Tell us about a challenge you solved.',
  'Describe your leadership or teamwork experience.',
  'Describe your technical skills.',
  'Where do you see yourself in five years?',
  'Write a short cover letter.',
];

const sameField = (a: FieldInfo, b: FieldInfo) => a.label === b.label && a.hint === b.hint && a.control === b.control;

export default function AssistantPage({
  profile,
  openSettings,
  promptId,
}: {
  profile?: Profile;
  openSettings: () => void;
  promptId?: string;
}) {
  const [prompt, setPrompt] = useState('');
  const [settings, setSettings] = useState<AiSettings>();
  const [targets, setTargets] = useState<Target[]>([]);
  const [target, setTarget] = useState<Target>();
  const [question, setQuestion] = useState('');
  const [instructions, setInstructions] = useState('');
  const [useProfile, setUseProfile] = useState(true);
  const [length, setLength] = useState<keyof typeof LENGTHS>('Short');
  const searched = useRef(false);
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  // look for questions as soon as the page opens
  useEffect(() => {
    if (searched.current) return;
    searched.current = true;
    findQuestions();
  });

  if (!settings) return <p className="text-slate-500">Loading…</p>;

  const config = settings.configs[settings.provider];
  if (!config?.key || !config.model) {
    return (
      <div className="card space-y-3">
        <p>Add your API key and pick a model first.</p>
        <button className="btn-primary" onClick={openSettings}>Open API Settings</button>
      </div>
    );
  }

  const shared = useProfile && profile ? profileContext(profile) : '';
  const providerName = PROVIDERS[settings.provider].label;

  async function findQuestions() {
    setStatus('Looking for questions…');
    try {
      const tabId = await activeTabId();
      const frames = await scanFrames(tabId);
      const found = frames.flatMap(({ frameId, url, fields }) =>
        fields.filter(isWrittenQuestion).map((field) => ({ tabId, frameId, url, field })),
      );
      setTargets(found);
      setStatus(found.length ? `${found.length} written question(s) found.` : 'No written questions found on this page.');
    } catch {
      setStatus('Cannot read this page. Reload it and try again.');
    }
  }

  async function run() {
    setBusy(true);
    setStatus(`Asking ${providerName}…`);
    try {
      const messages = buildMessages({
        question,
        profile: shared,
        instructions: [prompt, instructions].filter(Boolean).join('\n'),
        length,
        maxLength: target?.field.maxLength,
      });
      const out = await generate(settings!.provider, config!, messages);
      setAnswer(out);
      await saveAnswer(question, out);
      setStatus('Check the answer and edit it before using it.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function insert() {
    if (!target) return;
    try {
      if ((await activeTabId()) !== target.tabId) throw new Error('moved');
      // scan again so the id refers to the page as it is now
      const frame = (await scanFrames(target.tabId)).find((f) => f.frameId === target.frameId);
      const matches = frame?.url === target.url ? frame.fields.filter((f) => sameField(f, target.field)) : [];
      if (matches.length !== 1) throw new Error('moved');
      if (matches[0].filled && !confirm('That box already has text. Replace it?')) return;
      const count = await fillFrame(target.tabId, target.frameId, target.url, [{ id: matches[0].id, values: [answer] }]);
      setStatus(count ? 'Inserted. Nothing has been submitted.' : 'Could not insert. Use Copy instead.');
    } catch {
      setStatus('That question is no longer on the open page. Use Copy, or find questions again.');
    }
  }

  const tooLong = target?.field.maxLength !== undefined && answer.length > target.field.maxLength;

  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Questions on this page</h2>
          <button className="btn" onClick={findQuestions}>Find again</button>
        </div>
        {targets.map((t) => (
          <button
            key={`${t.frameId}:${t.field.id}`}
            aria-pressed={target === t}
            className="btn block w-full text-left aria-pressed:border-indigo-500"
            onClick={() => {
              setTarget(t);
              setQuestion(t.field.label);
              setAnswer('');
            }}
          >
            {t.field.label}
          </button>
        ))}
        <label className="block space-y-1">
          <span className="font-medium">Common questions</span>
          <select
            className="input"
            value=""
            onChange={(e) => {
              setTarget(undefined);
              setQuestion(e.target.value);
              setAnswer('');
            }}
          >
            <option value="">Pick one…</option>
            {COMMON.map((q) => (
              <option key={q}>{q}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Question or request</span>
          <textarea className="input" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} />
        </label>
        <PromptPicker initialId={promptId} onText={setPrompt} />
        <label className="block space-y-1">
          <span className="font-medium">Extra instructions (optional)</span>
          <textarea
            className="input"
            rows={2}
            placeholder="Company name, tone, length…"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950" role="group" aria-label="Answer length">
          {(Object.keys(LENGTHS) as (keyof typeof LENGTHS)[]).map((l) => (
            <button
              key={l}
              aria-pressed={length === l}
              className="rounded-lg py-1.5 font-medium aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-slate-800"
              onClick={() => setLength(l)}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={useProfile} onChange={(e) => setUseProfile(e.target.checked)} />
          Use my profile
        </label>
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer">
            Generate sends this question, your instructions{shared ? ' and the profile text below' : ''} to {providerName}
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap">
            {shared || 'No profile information will be sent.'}
          </pre>
        </details>
        <button className="btn-primary w-full disabled:opacity-50" disabled={busy || !question.trim()} onClick={run}>
          {busy ? 'Generating…' : answer ? 'Regenerate' : 'Generate'}
        </button>
        <p className="text-xs text-slate-500">Model: {config.model}</p>
        <p role="status" className="text-slate-500">{status}</p>
      </div>

      {answer && (
        <div className="card space-y-3">
          <label className="block space-y-1">
            <span className="font-medium">Answer</span>
            <textarea className="input" aria-label="Answer" rows={10} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          {tooLong && (
            <p className="text-amber-600">
              {answer.length} characters; this box allows {target!.field.maxLength}. Shorten it before inserting.
            </p>
          )}
          <div className="flex gap-2">
            {target && (
              <button className="btn-primary disabled:opacity-50" disabled={busy || tooLong} onClick={insert}>
                Insert into page
              </button>
            )}
            <button
              className="btn"
              onClick={() => navigator.clipboard.writeText(answer).then(() => setStatus('Copied.'))}
            >
              Copy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
