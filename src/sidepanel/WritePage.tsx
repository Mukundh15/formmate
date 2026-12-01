import { useEffect, useState } from 'react';
import { generate, loadSettings, PROVIDERS, type AiSettings } from '../ai/client';
import { buildWriteMessages, profileContext, WRITE_TASKS } from '../ai/context';
import type { Profile } from '../shared/profile';
import { saveAnswer } from './history';
import { insertText, readSelection } from './page';
import PromptPicker from './PromptPicker';

export default function WritePage({
  profile,
  openSettings,
  promptId,
}: {
  profile?: Profile;
  openSettings: () => void;
  promptId?: string;
}) {
  const [settings, setSettings] = useState<AiSettings>();
  const [task, setTask] = useState<string>(WRITE_TASKS[0]);
  const [text, setText] = useState('');
  const [instructions, setInstructions] = useState('');
  const [prompt, setPrompt] = useState('');
  const [useProfile, setUseProfile] = useState(false);
  const [result, setResult] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  if (!settings) return <p className="muted">Loading…</p>;
  const config = settings.configs[settings.provider];
  if (!config?.key || !config.model) {
    return (
      <div className="card space-y-3">
        <p>Add your API key and pick a model first.</p>
        <button className="btn-primary" onClick={openSettings}>Open Settings</button>
      </div>
    );
  }

  const shared = useProfile && profile ? profileContext(profile) : '';

  async function grab() {
    try {
      const selected = await readSelection();
      if (selected) setText(selected);
      setStatus(selected ? 'Selection added.' : 'Select some text on the page first.');
    } catch {
      setStatus('Cannot read this page. Reload it and try again.');
    }
  }

  async function run() {
    setBusy(true);
    setStatus(`Asking ${PROVIDERS[settings!.provider].label}…`);
    try {
      const extra = [prompt, instructions].filter(Boolean).join('\n');
      const out = await generate(
        settings!.provider,
        config!,
        buildWriteMessages({ task, text, instructions: extra, profile: shared }),
      );
      setResult(out);
      setStatus('Read it before you use it.');
      await saveAnswer(`${task}: ${text || extra}`, out);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function insert() {
    const ok = await insertText(result).catch(() => false);
    setStatus(ok ? 'Inserted. Nothing has been sent.' : 'Click inside a text box on the page first, or use Copy.');
  }

  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Task">
          {WRITE_TASKS.map((t) => (
            <button
              key={t}
              aria-pressed={task === t}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium aria-pressed:border-indigo-600 aria-pressed:bg-indigo-600 aria-pressed:text-white dark:border-slate-700"
              onClick={() => setTask(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <button className="btn w-full" onClick={grab}>Use selected text from page</button>
        <textarea
          className="input"
          rows={6}
          aria-label="Text to work on"
          placeholder="Paste or select the email or text. For a new email, say what it should cover."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <PromptPicker initialId={promptId} onText={setPrompt} />
        <input
          className="input"
          aria-label="Writing instructions"
          placeholder="Extra instructions (optional)"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={useProfile} onChange={(e) => setUseProfile(e.target.checked)} />
          Use my profile
        </label>
        <p className="muted text-xs">
          Sends the text above{shared ? ', your instructions and the AI-allowed profile details' : ' and your instructions'} to{' '}
          {PROVIDERS[settings.provider].label}.
        </p>
        <button className="btn-primary w-full" disabled={busy || !(text.trim() || prompt || instructions.trim())} onClick={run}>
          {busy ? 'Writing…' : result ? 'Try again' : 'Write'}
        </button>
        <p role="status" className="muted">{status}</p>
      </div>
      {result && (
        <div className="card space-y-3">
          <textarea className="input" aria-label="Result" rows={10} value={result} onChange={(e) => setResult(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn-primary" onClick={insert}>Insert into page</button>
            <button className="btn" onClick={() => navigator.clipboard.writeText(result).then(() => setStatus('Copied.'))}>
              Copy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
