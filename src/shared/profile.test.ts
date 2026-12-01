import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { getAll, put, remove } from './db';
import { exportProfile, importProfile, newProfile, type Profile } from './profile';

function sample() {
  const p = newProfile('Work');
  p.data.personal = [{ fullName: 'Asha Rao', email: 'asha@example.com' }];
  p.data.projects = [{ name: 'One' }, { name: 'Two' }];
  p.custom = [{ id: 'c1', label: 'Notice period', value: '30 days' }];
  p.sharing.personal.ai = true;
  return p;
}

test('export then import keeps values under a new id', () => {
  const p = sample();
  const copy = importProfile(exportProfile(p));
  expect(copy.id).not.toBe(p.id);
  expect(copy.data.personal[0].email).toBe('asha@example.com');
  expect(copy.data.projects.map((e) => e.name)).toEqual(['One', 'Two']);
  expect(copy.custom[0]).toMatchObject({ label: 'Notice period', value: '30 days' });
  expect(copy.sharing.personal.ai).toBe(true);
});

test('import rejects foreign files and drops unknown or mistyped data', () => {
  expect(() => importProfile('{"hello":1}')).toThrow();
  expect(() => importProfile('not json')).toThrow();
  const p = importProfile(
    JSON.stringify({
      app: 'formmate',
      version: 1,
      profile: {
        data: { personal: [{ fullName: 5, password: 'x' }], evil: [{}] },
        sharing: { personal: { ai: 'yes' } },
      },
    }),
  );
  expect(p.data.personal[0].fullName).toBe('');
  expect(p.data.personal[0]).not.toHaveProperty('password');
  expect(p.data).not.toHaveProperty('evil');
  expect(p.sharing.personal.ai).toBe(false);
});

test('profiles can be saved, updated and deleted', async () => {
  const p = sample();
  await put('profiles', p);
  await put('profiles', { ...p, name: 'Renamed' });
  expect((await getAll<Profile>('profiles')).map((x) => x.name)).toEqual(['Renamed']);
  await remove('profiles', p.id);
  expect(await getAll('profiles')).toEqual([]);
});
