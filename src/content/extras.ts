// Draft recovery. The worker does all storage; this side only reads and restores the page.
import { SUCCESS_TEXT, worthSaving, type FieldSnapshot } from '../shared/drafts';

interface Page {
  snapshot(): FieldSnapshot[];
  restore(fields: FieldSnapshot[]): number;
}

const send = <T>(message: object): Promise<T | undefined> => {
  // throws once the extension has been reloaded underneath this page
  try {
    return chrome.runtime.sendMessage(message).catch(() => undefined);
  } catch {
    return Promise.resolve(undefined);
  }
};

function banner(text: string, actions: [string, string, () => void][]) {
  document.querySelector('formmate-banner')?.remove();
  const host = document.createElement('formmate-banner');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    div { position: fixed; top: 16px; right: 16px; width: 300px; box-sizing: border-box; z-index: 2147483647;
      padding: 14px; border-radius: 14px; background: #111827; color: #f9fafb; box-shadow: 0 10px 30px #0006;
      font: 13px/1.5 system-ui, sans-serif; }
    p { margin: 0 0 10px; }
    button { border: 0; border-radius: 8px; padding: 6px 12px; margin-right: 6px; cursor: pointer;
      background: #374151; color: #fff; font: 600 12px system-ui, sans-serif; }
    button:first-of-type { background: #4f46e5; }
  </style><div role="dialog" aria-label="FormMate"><p></p></div>`;
  root.querySelector('p')!.textContent = text;
  for (const [id, label, run] of actions) {
    const button = document.createElement('button');
    button.id = id;
    button.textContent = label;
    button.onclick = (e) => {
      if (!e.isTrusted) return;
      host.remove();
      run();
    };
    root.querySelector('div')!.append(button);
  }
  document.documentElement.append(host);
}

const ago = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`;
};

export function initDrafts(page: Page) {
  let id: string = crypto.randomUUID();
  let timer: number | undefined;
  let offered = false;
  let submitting = false;
  const showsSuccess = () => SUCCESS_TEXT.test(document.body?.innerText ?? '');
  let beforeSubmit = false;
  let reported = false;

  function save() {
    clearTimeout(timer);
    timer = undefined;
    // sign-in pages are never recorded
    if (document.querySelector('input[type=password]')) return;
    const fields = page.snapshot();
    if (worthSaving(fields)) send({ type: 'draft/save', id, title: document.title, fields });
  }
  const queue = () => {
    clearTimeout(timer);
    timer = window.setTimeout(save, 800);
  };

  for (const type of ['input', 'change']) {
    // only what the user typed; scripts and restores do not count
    addEventListener(type, (e) => e.isTrusted && queue(), true);
  }
  const flush = () => timer !== undefined && save();
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());

  function attempted() {
    flush();
    // text already present is not evidence that this submit worked
    beforeSubmit = showsSuccess();
    reported = false;
    submitting = true;
    send({ type: 'draft/submitting', id });
  }
  addEventListener('submit', (e) => e.isTrusted && attempted(), true);
  // many sites submit with script instead of a form
  addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element).closest?.('button, input[type=submit], [role=button]');
      const label = button ? `${button.textContent} ${(button as HTMLInputElement).value ?? ''}` : '';
      if (e.isTrusted && /\b(submit|apply|send application|register)\b/i.test(label)) attempted();
    },
    true,
  );

  /** Called after page changes: offers a restore, and watches for a success message. */
  async function check() {
    // the worker only confirms if a submit attempt came first, so a refresh never counts
    if (!reported && showsSuccess() && !(submitting && beforeSubmit)) {
      reported = true;
      const done = await send<{ id: string } | null>({ type: 'draft/success' });
      if (done) {
        banner('It looks like this was submitted. Delete the saved draft?', [
          ['delete', 'Delete draft', () => send({ type: 'draft/delete', id: done.id })],
          ['keep', 'Keep it', () => send({ type: 'draft/keep', id: done.id })],
        ]);
        return;
      }
    }
    if (offered) return;
    const draft = await send<{ id: string; fields: FieldSnapshot[]; updatedAt: number } | null>({
      type: 'draft/check',
      current: id,
    });
    if (offered || !draft) return;
    // wait until the form the draft belongs to has rendered
    const present = new Set(page.snapshot().map((f) => f.sig));
    if (!draft.fields.some((f) => present.has(f.sig))) return;
    offered = true;
    banner(`Restore your unsaved draft from ${ago(draft.updatedAt)}?`, [
      [
        'restore',
        'Restore',
        () => {
          id = draft.id; // keep saving into the same draft
          page.restore(draft.fields);
        },
      ],
      ['later', 'Not now', () => {}],
      ['discard', 'Delete', () => send({ type: 'draft/delete', id: draft.id })],
    ]);
  }

  return { check, queue };
}
