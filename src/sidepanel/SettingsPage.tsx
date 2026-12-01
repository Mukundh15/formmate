import { useState } from 'react';
import ApiSettingsPage from './ApiSettingsPage';
import { getTheme, setTheme, type Theme } from './theme';

export default function SettingsPage() {
  const [theme, set] = useState(getTheme);
  return (
    <>
      <ApiSettingsPage />
      <div className="card space-y-2">
        <h2 className="font-semibold">Appearance</h2>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
          {(['system', 'light', 'dark'] as Theme[]).map((t) => (
            <button
              key={t}
              aria-pressed={theme === t}
              className="rounded-lg py-1.5 font-medium capitalize aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-slate-800"
              onClick={() => {
                set(t);
                setTheme(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
