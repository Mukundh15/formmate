import { useRef, useState } from 'react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Profile } from '../shared/profile';

const MAX_BYTES = 5 * 1024 * 1024;

async function pdfText(file: File) {
  // loaded on demand: it is large and only needed at upload time
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
  }
  await task.destroy();
  return pages.join('\n').trim();
}

const dataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export default function ResumeCard({ profile, onSave }: { profile: Profile; onSave: (p: Profile) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const { resume } = profile;

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.type !== 'application/pdf') return setStatus('Please choose a PDF file.');
    if (file.size > MAX_BYTES) return setStatus('The file must be 5 MB or smaller.');
    setStatus('Reading…');
    try {
      const text = await pdfText(file);
      onSave({ ...profile, resume: { name: file.name, data: await dataUrl(file), text, ai: true } });
      setStatus(text ? 'Resume saved.' : 'Saved, but it has no readable text (a scan?), so AI cannot use it.');
    } catch {
      setStatus('Could not read that PDF.');
    }
  }

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Resume</h2>
      {resume ? (
        <>
          <p className="break-words">{resume.name}</p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={resume.ai}
              onChange={(e) => onSave({ ...profile, resume: { ...resume, ai: e.target.checked } })}
            />
            Let AI use the resume text (contact details are removed)
          </label>
        </>
      ) : (
        <p className="muted">Upload a PDF. FormMate can attach it to forms and use it to write answers.</p>
      )}
      <div className="flex gap-2">
        <button className={resume ? 'btn' : 'btn-primary'} onClick={() => input.current?.click()}>
          {resume ? 'Replace' : 'Upload resume'}
        </button>
        {resume && (
          <button
            className="btn text-red-600 dark:text-red-400"
            onClick={() => {
              onSave({ ...profile, resume: undefined });
              setStatus('Resume removed.');
            }}
          >
            Remove
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label="Resume file"
        hidden
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <p role="status" className="muted">{status}</p>
    </div>
  );
}
