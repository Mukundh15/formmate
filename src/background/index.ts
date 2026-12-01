import { get, getAll, put, remove } from '../shared/db';
import { expired, mergeFields, pageOf, type Draft, type DraftSettings, type FieldSnapshot } from '../shared/drafts';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

// Content scripts can read storage.local by default. Block that.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);

chrome.runtime.onInstalled.addListener(({ reason }) => {
  // a side panel cannot open without a click, so onboarding uses a tab
  if (reason === 'install') chrome.tabs.create({ url: 'sidepanel.html?welcome' });
});

type Message =
  | { type: 'draft/save'; id: string; title: string; fields: FieldSnapshot[] }
  | { type: 'draft/check'; current: string }
  | { type: 'draft/submitting' | 'draft/delete' | 'draft/keep'; id: string }
  | { type: 'draft/success' };

// The page address always comes from `sender`, never from the message,
// so one site cannot read or change another site's drafts.
async function handle(message: Message, sender: chrome.runtime.MessageSender) {
  const url = sender.url!;
  const { origin } = new URL(url);
  const { drafts: settings } = await chrome.storage.local.get('drafts');
  const { off = false, blocked = [] } = (settings as DraftSettings | undefined) ?? {};
  if (off || blocked.includes(origin) || sender.tab?.incognito) return null;
  const pendingKey = `submit-${sender.tab?.id}`;

  switch (message.type) {
    case 'draft/save': {
      const old = await get<Draft>('drafts', message.id);
      if (old && old.page !== pageOf(url)) return null;
      const fields = mergeFields(old?.fields ?? [], message.fields);
      const draft: Draft = {
        id: message.id,
        page: pageOf(url),
        url,
        title: String(message.title).slice(0, 200),
        fields,
        status: 'active',
        updatedAt: Date.now(),
      };
      if (fields.length) await put('drafts', draft);
      else await remove('drafts', draft.id);
      if (!old) for (const id of expired(await getAll<Draft>('drafts'))) await remove('drafts', id);
      return null;
    }
    case 'draft/check': {
      const found = (await getAll<Draft>('drafts'))
        .filter((d) => d.page === pageOf(url) && d.status === 'active' && d.id !== message.current)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      return found ? { id: found.id, fields: found.fields, updatedAt: found.updatedAt } : null;
    }
    case 'draft/submitting':
      await chrome.storage.session.set({ [pendingKey]: { id: message.id, at: Date.now() } });
      return null;
    case 'draft/success': {
      const pending = (await chrome.storage.session.get(pendingKey))[pendingKey] as { id: string; at: number } | undefined;
      if (!pending || Date.now() - pending.at > 120_000) return null;
      const draft = await get<Draft>('drafts', pending.id);
      if (!draft || new URL(draft.url).origin !== origin) return null;
      await chrome.storage.session.remove(pendingKey);
      await put('drafts', { ...draft, status: 'likely-submitted' });
      return { id: draft.id };
    }
    default: {
      const draft = await get<Draft>('drafts', message.id);
      if (!draft || new URL(draft.url).origin !== origin) return null;
      if (message.type === 'draft/delete') await remove('drafts', draft.id);
      else await put('drafts', { ...draft, status: 'kept' });
      return null;
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'openAutofill' && sender.tab?.id !== undefined) {
    // open() must run before any await, or the user gesture is lost
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(console.error);
    chrome.storage.session.set({ openPage: 'Autofill' }).catch(console.error);
    return;
  }
  if (!String(message?.type).startsWith('draft/') || !sender.url) return;
  handle(message as Message, sender).then(respond, (e) => {
    console.error(e);
    respond(null);
  });
  return true; // respond later
});
