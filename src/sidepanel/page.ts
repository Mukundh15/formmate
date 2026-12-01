// How extension pages talk to the content script in the active tab.
import type { FieldInfo } from '../shared/match';

export interface FillItem {
  id: number;
  values: string[];
  file?: { name: string; data: string };
}

declare global {
  // defined by the content script
  var formmate:
    | {
        scan(): { url: string; fields: FieldInfo[] };
        fill(url: string, items: FillItem[]): number;
        selection(): string;
        insert(text: string): boolean;
        active(): boolean;
      }
    | undefined;
}

export async function activeTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab.id!;
}

export async function scanFrames(tabId: number) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.formmate?.scan() ?? null,
  });
  if (!results.some((r) => r.result)) throw new Error('not loaded');
  return results.flatMap(({ frameId, result }) => (result ? [{ frameId, ...result }] : []));
}

export async function fillFrame(
  tabId: number,
  frameId: number,
  url: string,
  items: FillItem[],
) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func: (u: string, i: FillItem[]) => globalThis.formmate?.fill(u, i) ?? 0,
    args: [url, items],
  });
  return (res?.result as number) ?? 0;
}

export async function readSelection() {
  const results = await chrome.scripting.executeScript({
    target: { tabId: await activeTabId(), allFrames: true },
    func: () => globalThis.formmate?.selection() ?? '',
  });
  return results.map((r) => r.result as string).find((t) => t?.trim()) ?? '';
}

/** Inserts into the frame where the user last typed. */
export async function insertText(text: string) {
  const tabId = await activeTabId();
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.formmate?.active() ?? false,
  });
  // prefer an embedded editor over the top page when both have been used
  const frame = frames.filter((f) => f.result).sort((a, b) => b.frameId - a.frameId)[0];
  if (!frame) return false;
  const [res] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frame.frameId] },
    func: (t: string) => globalThis.formmate?.insert(t) ?? false,
    args: [text],
  });
  return res?.result === true;
}
