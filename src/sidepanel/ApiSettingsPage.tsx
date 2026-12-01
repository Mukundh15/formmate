import { useEffect, useState } from 'react';
import {
  baseUrlOf,
  listModels,
  loadSettings,
  pickModel,
  PROVIDERS,
  saveSettings,
  type AiSettings,
  type ProviderConfig,
  type ProviderId,
} from '../ai/client';

const EMPTY: ProviderConfig = { key: '', model: '', baseUrl: '' };

export default function ApiSettingsPage() {
  const [settings, setSettings] = useState<AiSettings>();
  const [keyInput, setKeyInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setUrlInput(s.configs.custom?.baseUrl ?? '');
    });
  }, []);

  if (!settings) return <p className="text-slate-500">Loading…</p>;

  const { provider } = settings;
  const config = settings.configs[provider] ?? EMPTY;

  async function store(next: AiSettings) {
    setSettings(next);
    await saveSettings(next);
  }
  const update = (patch: Partial<ProviderConfig>) =>
    store({ ...settings!, configs: { ...settings!.configs, [provider]: { ...config, ...patch } } });

  async function connect() {
    setBusy(true);
    setStatus('Checking the key…');
    try {
      const baseUrl = provider === 'custom' ? urlInput : undefined;
      // a saved key is never sent to a different address
      const sameAddress = provider !== 'custom' || urlInput === config.baseUrl;
      const key = keyInput.trim() || (sameAddress ? config.key : '');
      if (!key) throw new Error('Enter an API key.');
      const list = await listModels(baseUrlOf(provider, { ...config, baseUrl }), key);
      setModels(list);
      await update({ key, baseUrl, model: list.includes(config.model) ? config.model : pickModel(list) });
      setKeyInput('');
      setStatus(`Connected. ${list.length} model(s) available.`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const options = models.length ? models : config.model ? [config.model] : [];

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">AI provider</h2>
      <label className="block space-y-1">
        <span>Provider</span>
        <select
          className="input"
          value={provider}
          disabled={busy}
          onChange={(e) => {
            setModels([]);
            setKeyInput('');
            setStatus('');
            store({ ...settings, provider: e.target.value as ProviderId });
          }}
        >
          {Object.entries(PROVIDERS).map(([id, p]) => (
            <option key={id} value={id}>{p.label}</option>
          ))}
        </select>
      </label>
      {provider === 'custom' && (
        <label className="block space-y-1">
          <span>API address</span>
          <input className="input" placeholder="https://…/v1" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} />
        </label>
      )}
      <label className="block space-y-1">
        <span>API key {config.key && <span className="text-slate-500">(saved, ends {config.key.slice(-4)})</span>}</span>
        <input
          className="input"
          type="password"
          autoComplete="off"
          placeholder={config.key ? 'Leave empty to keep the saved key' : 'Paste your key'}
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy} onClick={connect}>Save and load models</button>
        {config.key && (
          <button
            className="btn text-red-600 dark:text-red-400"
            onClick={() => {
              setModels([]);
              update({ key: '', model: '' });
              setStatus('Key removed.');
            }}
          >
            Remove key
          </button>
        )}
      </div>
      <p role="status" className="text-slate-500">{status}</p>
      {!!options.length && (
        <label className="block space-y-1">
          <span>Model</span>
          <select className="input" value={config.model} onChange={(e) => update({ model: e.target.value })}>
            {options.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      <p className="text-xs text-slate-500">
        The key is stored on this computer, <strong>not encrypted</strong>. Web pages cannot read it, but anyone with
        access to your Chrome user folder could. Use a key you can revoke, with a spending limit.
      </p>
    </div>
  );
}
