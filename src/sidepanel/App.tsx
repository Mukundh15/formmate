import { useEffect, useState } from 'react';
import AiPage from './AiPage';
import AutofillPage from './AutofillPage';
import Dashboard from './Dashboard';
import DraftsPage from './DraftsPage';
import LibraryPage from './LibraryPage';
import ProfilePage from './ProfilePage';
import SettingsPage from './SettingsPage';
import { useProfiles } from './useProfiles';

// 24x24 outline icon paths
const PAGES = {
  Home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  Profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  Autofill: 'M13 3L5 13h6l-1 8 8-10h-6l1-8z',
  AI: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6zM19 16v5M16.5 18.5h5',
  Library: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4zM5 17a3 3 0 013-3h11',
  Drafts: 'M12 8v4l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  Settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
};

export type Page = keyof typeof PAGES;

export default function App() {
  const [page, setPage] = useState<Page>(location.search === '?welcome' ? 'Profile' : 'Home');
  const store = useProfiles();
  const [promptId, setPromptId] = useState<string>();

  // the floating button asks for a page through session storage
  useEffect(() => {
    const goToRequested = async () => {
      const { openPage } = await chrome.storage.session.get('openPage');
      if (!openPage) return;
      setPage(openPage as Page);
      await chrome.storage.session.remove('openPage');
    };
    goToRequested();
    chrome.storage.session.onChanged.addListener(goToRequested);
    return () => chrome.storage.session.onChanged.removeListener(goToRequested);
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 px-3 pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-2 flex items-center gap-2">
          <img src="/icons/48.png" alt="" className="size-7" />
          <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">FormMate</h1>
          {store.active && (
            <span className="muted ml-auto max-w-[45%] truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-xs dark:bg-slate-800">
              {store.active.name || 'Untitled'}
            </span>
          )}
        </div>
        <nav className="grid grid-cols-7">
          {(Object.keys(PAGES) as Page[]).map((name) => (
            <button
              key={name}
              aria-current={page === name ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 border-b-2 pb-1.5 text-[11px] font-medium transition ${
                page === name
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'muted border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
              onClick={() => setPage(name)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-[1.7]">
                <path d={PAGES[name]} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {name}
            </button>
          ))}
        </nav>
      </header>

      <main className="space-y-3 p-3">
        {store.error && (
          <p role="alert" className="rounded-xl bg-red-100 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">
            {store.error}
          </p>
        )}
        {!store.profiles ? (
          <p className="muted">Loading…</p>
        ) : page === 'Home' ? (
          <Dashboard profile={store.active} go={setPage} />
        ) : page === 'Profile' ? (
          <ProfilePage store={store} />
        ) : page === 'Autofill' ? (
          <AutofillPage profile={store.active} onSave={store.save} />
        ) : page === 'AI' ? (
          <AiPage profile={store.active} openSettings={() => setPage('Settings')} promptId={promptId} />
        ) : page === 'Library' ? (
          <LibraryPage
            use={(id) => {
              setPromptId(id);
              setPage('AI');
            }}
          />
        ) : page === 'Drafts' ? (
          <DraftsPage />
        ) : (
          <SettingsPage />
        )}
      </main>
    </div>
  );
}
