import { useCallback, useEffect, useRef, useState } from 'react';
import { planQuestions, type Question } from '../shared/declarations';
import { planFill, type Proposal } from '../shared/match';
import type { Profile } from '../shared/profile';
import { activeTabId, fillFrame, scanFrames } from './page';

interface Row extends Proposal {
  isFile: boolean;
  key: string;
  frameId: number;
  url: string;
  checked: boolean;
}

interface Ask extends Question {
  rowKey: string;
  frameId: number;
  url: string;
  answer: string[];
  confirmed: boolean;
  remember: boolean;
}

async function scanTab(profile: Profile) {
  const tabId = await activeTabId();
  const frames = await scanFrames(tabId);
  const topOrigin = new URL(frames.find((f) => f.frameId === 0)?.url ?? 'about:blank').origin;
  const rows: Row[] = frames.flatMap(({ frameId, url, fields }) => {
    const origin = new URL(url).origin;
    const foreign = origin !== topOrigin;
    return planFill(fields, profile).map((p) => ({
      ...p,
      isFile: fields.find((f) => f.id === p.id)?.control === 'file',
      label: foreign ? `${p.label} (embedded: ${origin})` : p.label,
      key: `${frameId}:${p.id}`,
      frameId,
      url,
      // embedded third-party frames and filled fields need an explicit tick
      checked: !p.filled && !foreign,
    }));
  });
  const questions: Ask[] = frames.flatMap(({ frameId, url, fields }) => {
    const { origin, pathname } = new URL(url);
    return planQuestions(fields, profile.answers ?? [], origin + pathname).map((q) => ({
      ...q,
      label: origin !== topOrigin ? `${q.label} (embedded: ${origin})` : q.label,
      rowKey: `${frameId}:${q.id}`,
      frameId,
      url,
      answer: q.suggested,
      // never pre-confirmed
      confirmed: false,
      remember: false,
    }));
  });
  return { tabId, rows, questions };
}

function QuestionItem({ q, onChange }: { q: Ask; onChange: (next: Ask) => void }) {
  const pick = (option: string, on: boolean) => {
    const answer = q.multiple ? (on ? [...q.answer, option] : q.answer.filter((a) => a !== option)) : [option];
    // changing the answer withdraws the confirmation
    onChange({ ...q, answer, confirmed: false });
  };
  return (
    <fieldset className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
      <legend className="sr-only">{q.label}</legend>
      <p className="font-medium break-words">{q.label}</p>
      <p className="text-xs text-slate-500">
        {q.category}
        {q.suggested.length ? ' · your saved answer is selected, please check it' : ' · no saved answer'}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {q.options.map((option, i) => (
          <label key={i} className="flex items-center gap-1.5">
            <input
              type={q.multiple ? 'checkbox' : 'radio'}
              name={q.rowKey}
              checked={q.answer.includes(option)}
              onChange={(e) => pick(option, e.target.checked)}
            />
            {option}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        <label className="flex items-center gap-1.5 font-medium">
          <input
            type="checkbox"
            checked={q.confirmed}
            disabled={!q.answer.length}
            onChange={(e) => onChange({ ...q, confirmed: e.target.checked })}
          />
          Confirm and fill
        </label>
        {q.key && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={q.remember} onChange={(e) => onChange({ ...q, remember: e.target.checked })} />
            Remember this answer
          </label>
        )}
      </div>
    </fieldset>
  );
}

export default function AutofillPage({ profile, onSave }: { profile?: Profile; onSave: (p: Profile) => void }) {
  const [scan, setScan] = useState<Awaited<ReturnType<typeof scanTab>>>();
  const [message, setMessage] = useState('');
  // saving an answer changes the profile; that alone must not restart the scan
  const latest = useRef(profile);
  latest.current = profile;
  const profileId = profile?.id;

  const rescan = useCallback(async (note = '') => {
    const current = latest.current;
    if (!current || current.id !== profileId) return;
    setMessage('Scanning…');
    setScan(undefined);
    try {
      const next = await scanTab(current);
      setScan(next);
      setMessage(note || (next.rows.length || next.questions.length ? '' : 'No fields on this page match your profile.'));
    } catch {
      setMessage('Cannot read this page. Reload it and try again. Browser pages and the Web Store are off limits.');
    }
  }, [profileId]);

  useEffect(() => {
    rescan();
    const onTab = () => rescan();
    chrome.tabs.onActivated.addListener(onTab);
    return () => chrome.tabs.onActivated.removeListener(onTab);
  }, [rescan]);

  async function fill() {
    if (!scan) return;
    const answered = scan.questions.filter((q) => q.confirmed && q.answer.length);
    const chosen = [
      ...scan.rows.filter((r) => r.checked),
      ...answered.map((q) => ({ id: q.id, frameId: q.frameId, url: q.url, values: q.answer })),
    ];
    let filled = 0;
    try {
      for (const frameId of new Set(chosen.map((r) => r.frameId))) {
        const rows = chosen.filter((r) => r.frameId === frameId);
        const resume = latest.current?.resume;
        const items = rows.map((r) => ({
          id: r.id,
          values: r.values,
          // the file leaves the extension only for a ticked upload box
          file: 'isFile' in r && r.isFile && resume ? { name: resume.name, data: resume.data } : undefined,
        }));
        filled += await fillFrame(scan.tabId, frameId, rows[0].url, items);
      }
    } catch {
      // reported below through the count
    }
    const keep = answered.filter((q) => q.remember && q.key);
    if (keep.length && latest.current) {
      const others = (latest.current.answers ?? []).filter((a) => !keep.some((q) => q.key === a.key));
      const added = keep.map((q) => ({ key: q.key!, question: q.label, answer: q.answer }));
      onSave({ ...latest.current, answers: [...others, ...added] });
    }
    const note =
      filled === chosen.length
        ? `Filled ${filled} field(s). Check them before you submit.`
        : `Filled ${filled} of ${chosen.length}. The page may have changed; check it.`;
    setMessage(note);
    // answering can reveal follow-up questions; give the page a moment, then look again
    setTimeout(() => rescan(note), 1000);
  }

  if (!profile) return <p className="card">Create a profile first, then come back here.</p>;

  const selected =
    (scan?.rows.filter((r) => r.checked).length ?? 0) + (scan?.questions.filter((q) => q.confirmed).length ?? 0);

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Review before filling</h2>
        <button className="btn" onClick={() => rescan()}>Scan again</button>
      </div>
      <p role="status" className="text-slate-500">{message || `Using profile: ${profile.name}`}</p>
      <ul className="space-y-2">
        {scan?.rows.map((row) => (
          <li key={row.key}>
            <label className="flex cursor-pointer gap-2.5 rounded-xl border border-slate-200 p-2.5 transition has-checked:border-indigo-400 has-checked:bg-indigo-50/60 dark:border-slate-800 dark:has-checked:border-indigo-700 dark:has-checked:bg-indigo-950/40">
              <input
                type="checkbox"
                checked={row.checked}
                onChange={(e) =>
                  setScan({
                    ...scan,
                    rows: scan.rows.map((r) => (r.key === row.key ? { ...r, checked: e.target.checked } : r)),
                  })
                }
              />
              <span className="min-w-0">
                <span className="block font-medium break-words">
                  {row.label}
                  {row.filled && <span className="font-normal text-amber-600"> — already has a value</span>}
                </span>
                <span className="block break-words text-slate-500">{row.values.join(', ')}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!!scan?.questions.length && (
        <div className="space-y-2">
          <h3 className="font-semibold">Questions for you</h3>
          {scan.questions.map((q) => (
            <QuestionItem
              key={q.rowKey}
              q={q}
              onChange={(next) =>
                setScan({ ...scan, questions: scan.questions.map((x) => (x.rowKey === next.rowKey ? next : x)) })
              }
            />
          ))}
        </div>
      )}
      {!!(scan?.rows.length || scan?.questions.length) && (
        <button className="btn-primary w-full disabled:opacity-50" disabled={!selected} onClick={fill}>
          Fill {selected} field(s)
        </button>
      )}
    </div>
  );
}
