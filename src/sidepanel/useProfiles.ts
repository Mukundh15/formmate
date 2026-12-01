import { useEffect, useState } from 'react';
import { getAll, put, remove } from '../shared/db';
import { upgrade, type Profile } from '../shared/profile';

// ponytail: loads once; two open windows editing one profile are last-write-wins
export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>();
  const [activeId, setActiveId] = useState<string>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  useEffect(() => {
    Promise.all([getAll<Profile>('profiles'), chrome.storage.local.get('activeProfileId')])
      .then(([list, stored]) => {
        setProfiles(list.map(upgrade));
        setActiveId(stored.activeProfileId as string | undefined);
      })
      .catch(fail);
  }, []);

  const active = profiles?.find((p) => p.id === activeId) ?? profiles?.[0];

  function select(id: string) {
    setActiveId(id);
    chrome.storage.local.set({ activeProfileId: id }).catch(fail);
  }

  function save(profile: Profile) {
    const next = { ...profile, updatedAt: Date.now() };
    setProfiles((list = []) =>
      list.some((p) => p.id === next.id) ? list.map((p) => (p.id === next.id ? next : p)) : [...list, next],
    );
    setStatus('Saving…');
    put('profiles', next).then(() => {
      setStatus('Saved');
      setError('');
    }, fail);
  }

  function destroy(id: string) {
    remove('profiles', id).then(() => setProfiles((list) => list?.filter((p) => p.id !== id)), fail);
  }

  return { profiles, active, error, status, fail, select, save, destroy };
}
