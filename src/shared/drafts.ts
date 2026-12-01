// Draft rules. Pure, so the worker, content script and panel can share them.
export interface FieldSnapshot {
  /** control, name and label: how the field is found again */
  sig: string;
  label: string;
  values: string[];
}

export interface Draft {
  id: string;
  /** origin + path */
  page: string;
  url: string;
  title: string;
  fields: FieldSnapshot[];
  status: 'active' | 'likely-submitted' | 'kept';
  updatedAt: number;
}

export interface DraftSettings {
  off: boolean;
  /** origins where nothing is saved */
  blocked: string[];
}

export const pageOf = (url: string) => {
  const u = new URL(url);
  return u.origin + u.pathname;
};

/** Newer values win; fields from earlier steps of a multi-step form are kept. */
export function mergeFields(before: FieldSnapshot[], after: FieldSnapshot[]) {
  const merged = new Map(before.map((f) => [f.sig, f]));
  for (const f of after) merged.set(f.sig, f);
  // a field the user emptied should not come back
  return [...merged.values()].filter((f) => f.values.some(Boolean));
}

/** Not worth keeping: a stray character or a single ticked box. */
export const worthSaving = (fields: FieldSnapshot[]) =>
  fields.length > 1 || fields.some((f) => f.values.join('').length >= 10);

const MONTH = 30 * 24 * 3600 * 1000;

/** ids to delete: older than 30 days, or beyond the newest 100 */
export function expired(drafts: Draft[], now = Date.now()) {
  return [...drafts]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((d, i) => i >= 100 || now - d.updatedAt > MONTH)
    .map((d) => d.id);
}

export const SUCCESS_TEXT =
  /thank you for (applying|your (application|submission|response|registration))|(application|form|response|registration) (has been |was )?(successfully )?(submitted|received|recorded)|successfully (submitted|applied|registered)/i;
