import { useRef } from 'react';
import {
  exportProfile,
  importProfile,
  newProfile,
  SECTIONS,
  type CustomField,
  type Profile,
  type Sharing,
} from '../shared/profile';
import ImportCard from './ImportCard';
import ResumeCard from './ResumeCard';
import type { useProfiles } from './useProfiles';

function download(profile: Profile) {
  if (!confirm('The export is a plain, unencrypted file containing your profile. Continue?')) return;
  const url = URL.createObjectURL(new Blob([exportProfile(profile)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `formmate-${profile.name.replace(/[^\w-]+/g, '_')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function SharingToggles({ value, onChange }: { value: Sharing; onChange: (v: Sharing) => void }) {
  return (
    <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400">
      {(['autofill', 'ai'] as const).map((key) => (
        <label key={key} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
          />
          {key === 'ai' ? 'Allow AI use' : 'Allow autofill'}
        </label>
      ))}
    </div>
  );
}

export default function ProfilePage({ store }: { store: ReturnType<typeof useProfiles> }) {
  const { profiles = [], active, select, save, destroy, fail, status } = store;
  const fileInput = useRef<HTMLInputElement>(null);

  function add(profile: Profile) {
    save(profile);
    select(profile.id);
  }

  function create() {
    add(newProfile(`Profile ${profiles.length + 1}`));
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      add(importProfile(await file.text()));
    } catch (e) {
      fail(e);
    }
  }

  const actions = (
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" onClick={create}>New profile</button>
      <button className="btn" onClick={() => fileInput.current?.click()}>Import</button>
      {active && <button className="btn" onClick={() => download(active)}>Export</button>}
      {active && (
        <button
          className="btn text-red-600 dark:text-red-400"
          onClick={() => confirm(`Delete "${active.name}"? This cannot be undone.`) && destroy(active.id)}
        >
          Delete
        </button>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          onImport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );

  if (!active) {
    return (
      <div className="card space-y-3">
        <h2 className="font-semibold">No profile yet</h2>
        <p className="text-slate-500">Create one, or import a FormMate export. It stays on this device.</p>
        {actions}
      </div>
    );
  }

  const setCustom = (custom: CustomField[]) => save({ ...active, custom });

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <label className="block space-y-1">
          <span className="font-medium">Active profile</span>
          <select className="input" value={active.id} onChange={(e) => select(e.target.value)}>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name || 'Untitled'}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Profile name</span>
          <input className="input" value={active.name} onChange={(e) => save({ ...active, name: e.target.value })} />
        </label>
        {actions}
        <p role="status" className="text-xs text-slate-500">{status || 'Changes save automatically.'}</p>
      </div>

      <ImportCard key={`import-${active.id}`} profile={active} onSave={save} />
      <ResumeCard key={active.id} profile={active} onSave={save} />

      {SECTIONS.map((section) => {
        const entries = active.data[section.key];
        const setEntries = (next: typeof entries) =>
          save({ ...active, data: { ...active.data, [section.key]: next } });
        const repeat = 'repeat' in section;

        return (
          <details key={`${active.id}-${section.key}`} className="card" open={section.key === 'personal'}>
            <summary className="font-semibold">
              {section.title}
              <span className="muted float-right text-xs font-normal">
                {section.fields.filter((f) => entries[0]?.[f.key]?.trim()).length}/{section.fields.length}
              </span>
            </summary>
            <div className="mt-3 space-y-4">
              <SharingToggles
                value={active.sharing[section.key]}
                onChange={(v) => save({ ...active, sharing: { ...active.sharing, [section.key]: v } })}
              />
              {entries.map((entry, i) => (
                // ponytail: index keys are safe because every input is fully controlled
                <div key={i} className="space-y-2">
                  {repeat && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500">{section.title} {i + 1}</span>
                      {entries.length > 1 && (
                        <button
                          className="text-xs text-red-600 dark:text-red-400"
                          onClick={() => confirm('Remove this entry?') && setEntries(entries.filter((_, j) => j !== i))}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                  {section.fields.map((field) => {
                    const type = 'type' in field ? field.type : 'text';
                    const props = {
                      className: 'input',
                      value: entry[field.key] ?? '',
                      onChange: (e: { target: { value: string } }) =>
                        setEntries(entries.map((x, j) => (j === i ? { ...x, [field.key]: e.target.value } : x))),
                    };
                    return (
                      <label key={field.key} className="block space-y-1">
                        <span>{field.label}</span>
                        {type === 'textarea' ? <textarea rows={3} {...props} /> : <input type={type} {...props} />}
                      </label>
                    );
                  })}
                </div>
              ))}
              {repeat && (
                <button className="btn" onClick={() => setEntries([...entries, {}])}>
                  Add another
                </button>
              )}
            </div>
          </details>
        );
      })}

      {!!active.answers?.length && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Saved answers ({active.answers.length})</summary>
          <ul className="mt-3 space-y-2">
            {active.answers.map((a) => (
              <li key={a.key} className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words">
                  {a.question}
                  <span className="block text-slate-500">{a.answer.join(', ')}</span>
                </span>
                <button
                  className="btn"
                  onClick={() => save({ ...active, answers: active.answers?.filter((x) => x.key !== a.key) })}
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="card space-y-3">
        <h2 className="font-semibold">Custom fields</h2>
        <SharingToggles
          value={active.sharing.custom}
          onChange={(v) => save({ ...active, sharing: { ...active.sharing, custom: v } })}
        />
        <p className="text-xs text-slate-500">Do not store passwords, OTPs or card numbers here.</p>
        {active.custom.map((field) => (
          <div key={field.id} className="flex gap-2">
            {(['label', 'value'] as const).map((key) => (
              <input
                key={key}
                className="input"
                aria-label={`Custom field ${key}`}
                placeholder={key === 'label' ? 'Label' : 'Value'}
                value={field[key]}
                onChange={(e) =>
                  setCustom(active.custom.map((c) => (c.id === field.id ? { ...c, [key]: e.target.value } : c)))
                }
              />
            ))}
            <button
              className="btn"
              aria-label="Remove custom field"
              onClick={() => setCustom(active.custom.filter((c) => c.id !== field.id))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          className="btn"
          onClick={() => setCustom([...active.custom, { id: crypto.randomUUID(), label: '', value: '' }])}
        >
          Add custom field
        </button>
      </div>
    </div>
  );
}
