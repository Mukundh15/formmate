import { useState } from 'react';
import type { Profile } from '../shared/profile';
import AssistantPage from './AssistantPage';
import WritePage from './WritePage';

export default function AiPage(props: { profile?: Profile; openSettings: () => void; promptId?: string }) {
  const [mode, setMode] = useState<'answer' | 'write'>('answer');
  return (
    <>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-900">
        {(['answer', 'write'] as const).map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            className="rounded-lg py-1.5 font-medium aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-slate-800"
            onClick={() => setMode(m)}
          >
            {m === 'answer' ? 'Form answers' : 'Email & text'}
          </button>
        ))}
      </div>
      {mode === 'answer' ? <AssistantPage {...props} /> : <WritePage {...props} />}
    </>
  );
}
