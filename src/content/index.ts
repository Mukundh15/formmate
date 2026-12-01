// Runs in every frame. Never touches storage and never holds the profile.
import { isDeclaration } from '../shared/declarations';
import type { FieldSnapshot } from '../shared/drafts';
import { initDrafts } from './extras';
import { isResumeField, isSensitive, matchKey, type FieldInfo } from '../shared/match';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

let found = new Map<number, Control[]>();

const SKIP = new Set(['hidden', 'password', 'submit', 'button', 'reset', 'image', 'search', 'range', 'color']);
// also drops "*" and the "Optional" / "Required" badges that sit inside many labels
const clean = (s: string | null | undefined) =>
  (s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(\s*\*|\s*\((optional|required)\)|\s*(Optional|Required))+$/, '')
    .trim();

// ponytail: open shadow roots only; use chrome.dom.openOrClosedShadowRoot if a real site needs it
function controls(root: Document | ShadowRoot): Control[] {
  return [...root.querySelectorAll('*')].flatMap((el) => [
    ...(el.matches('input, textarea, select') ? [el as Control] : []),
    ...(el.shadowRoot ? controls(el.shadowRoot) : []),
  ]);
}

function visible(el: Element) {
  if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const r = el.getBoundingClientRect();
  // reject zero-size and parked-off-screen honeypot fields
  return r.width > 1 && r.height > 1 && r.right + scrollX > 0 && r.bottom + scrollY > 0;
}

function usable(el: Control) {
  if (el.disabled || SKIP.has(el.type) || ('readOnly' in el && el.readOnly)) return false;
  // styled radios and checkboxes often hide the input and show its label
  const toggle = el.type === 'radio' || el.type === 'checkbox';
  if (el.type === 'file') {
    // only resume uploads; the real input is usually hidden behind a styled button
    if (!isResumeField(`${labelOf(el)} ${el.name} ${el.id}`)) return false;
    return visible(el) || [...(el.labels ?? [])].some(visible) || (!!el.parentElement && visible(el.parentElement));
  }
  return visible(el) || (toggle && [...(el.labels ?? [])].some(visible));
}

function labelOf(el: Control): string {
  const labelled = el
    .getAttribute('aria-labelledby')
    ?.split(/\s+/)
    .map((id) => (el.getRootNode() as Document).getElementById(id)?.textContent)
    .join(' ');
  const own = [...(el.labels ?? [])].map((l) => {
    const copy = l.cloneNode(true) as Element;
    copy.querySelectorAll('input, select, textarea').forEach((c) => c.remove());
    return copy.textContent;
  });
  const prev = el.previousElementSibling;
  const nearby = prev && !prev.querySelector('input, select, textarea') && !prev.matches('input, select, textarea');
  return (
    clean(own.join(' ')) ||
    clean(labelled) ||
    clean(el.getAttribute('aria-label')) ||
    clean(el.getAttribute('placeholder')) ||
    (nearby && clean(prev.textContent).length <= 60 ? clean(prev.textContent) : '')
  );
}

const groupLabel = (el: Control) =>
  clean(el.closest('fieldset')?.querySelector('legend')?.textContent) ||
  clean(el.closest('[role=radiogroup], [role=group]')?.getAttribute('aria-label'));

// many sites put the question in plain text just above the options instead of a legend
function questionAbove(els: Control[]) {
  let node = els[0].parentElement;
  while (node && !els.every((e) => node!.contains(e))) node = node.parentElement;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    const prev = node.previousElementSibling;
    if (!prev) continue;
    const text = clean(prev.textContent);
    // stop at the first neighbour: reaching further risks borrowing another field's question
    return prev.querySelector('input, select, textarea') || text.length > 200 ? '' : text;
  }
  return '';
}

function scan(): { url: string; fields: FieldInfo[] } {
  found = new Map();
  const groups = new Map<string, Control[]>();
  let n = 0;
  for (const el of controls(document).filter(usable)) {
    const toggle = el.type === 'radio' || el.type === 'checkbox';
    const key = toggle && el.name ? `${el.type}|${el.form?.id}|${el.name.replace(/\[\]$/, '')}` : `#${n++}`;
    groups.set(key, [...(groups.get(key) ?? []), el]);
  }

  const fields: FieldInfo[] = [];
  for (const els of groups.values()) {
    const el = els[0];
    // el.type is already "textarea", "select-multiple", "radio", "email" and so on
    const control = el.type === 'select-one' ? 'select' : el.type;
    const toggle = control === 'radio' || control === 'checkbox';
    const info: FieldInfo = {
      id: fields.length,
      control,
      label: toggle ? groupLabel(el) || (els.length === 1 ? labelOf(el) : questionAbove(els)) : labelOf(el),
      hint: toggle ? el.name : `${el.name} ${el.id}`,
      autocomplete: el.getAttribute('autocomplete') ?? '',
      maxLength: 'maxLength' in el && el.maxLength > 0 ? el.maxLength : undefined,
      options: toggle
        ? els.map(labelOf)
        : el instanceof HTMLSelectElement
          ? [...el.options].map((o) => clean(o.text))
          : [],
      filled: toggle
        ? els.some((e) => (e as HTMLInputElement).checked)
        : el instanceof HTMLSelectElement
          ? el.multiple
            ? el.selectedOptions.length > 0
            : el.selectedIndex > 0
          : el.value !== '',
    };
    if (isSensitive(info)) continue;
    found.set(info.id, els);
    fields.push(info);
  }
  return { url: location.href, fields };
}

function setValue(el: Control, value: string) {
  // frameworks such as React ignore plain assignment; use the native setter, then notify
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function attach(el: HTMLInputElement, file: { name: string; data: string }) {
  if (el.accept && !/pdf/i.test(el.accept)) return false;
  const bytes = Uint8Array.from(atob(file.data.slice(file.data.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const transfer = new DataTransfer();
  transfer.items.add(new File([bytes], file.name, { type: 'application/pdf' }));
  el.files = transfer.files;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function fill(url: string, items: { id: number; values: string[]; file?: { name: string; data: string } }[]): number {
  if (url !== location.href) return 0; // page changed since the user reviewed it
  let count = 0;
  for (const { id, values, file } of items) {
    const els = found.get(id)?.filter((e) => e.isConnected && usable(e));
    if (!els?.length) continue;
    const el = els[0];
    if (el.type === 'file') {
      if (!file || !attach(el as HTMLInputElement, file)) continue;
    } else if (el.type === 'radio' || el.type === 'checkbox') {
      const picked = els.filter((e) => values.includes(labelOf(e))) as HTMLInputElement[];
      picked.forEach((e) => e.checked || e.click());
      if (!picked.length) continue;
    } else if (el instanceof HTMLSelectElement && el.multiple) {
      const picked = [...el.options].filter((o) => values.includes(clean(o.text)));
      if (!picked.length) continue;
      // add to the selection; never clear what the user already chose
      picked.forEach((o) => (o.selected = true));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el instanceof HTMLSelectElement) {
      const option = [...el.options].find((o) => clean(o.text) === values[0]);
      if (!option) continue;
      setValue(el, option.value);
    } else {
      setValue(el, values[0]);
      if (!el.value) continue; // the input rejected the format
    }
    count++;
  }
  if (count) drafts.queue(); // what FormMate filled is worth protecting too
  return count;
}

// reads current values without disturbing the ids of a review in progress
function snapshot(): FieldSnapshot[] {
  const reviewed = found;
  const seen = new Map<string, number>();
  const out = scan()
    .fields.filter((f) => f.control !== 'file')
    .map((f) => {
      const els = found.get(f.id)!;
      const el = els[0];
      // names are stable across reloads; generated ids often are not
      const base = `${f.control}|${el.name}|${f.label}`;
      const nth = seen.get(base) ?? 0;
      seen.set(base, nth + 1);
      const values =
        el.type === 'radio' || el.type === 'checkbox'
          ? els.filter((e) => (e as HTMLInputElement).checked).map(labelOf)
          : el instanceof HTMLSelectElement
            ? el.selectedIndex > 0 || el.multiple
              ? [...el.selectedOptions].map((o) => clean(o.text))
              : []
            : [el.value];
      return { sig: `${base}|${nth}`, label: f.label, values };
    });
  if (reviewed.size) found = reviewed;
  return out;
}

function restore(saved: FieldSnapshot[]) {
  const current = snapshot();
  const { url } = scan();
  // snapshot() and scan() list the same fields in the same order
  const ids = [...found.keys()].filter((id) => found.get(id)![0].type !== 'file');
  const items = current.flatMap((c, i) => {
    const match = saved.find((s) => s.sig === c.sig);
    return match ? [{ id: ids[i], values: match.values }] : [];
  });
  return fill(url, items);
}

// the box the user was last writing in, for the email and writing tools
let lastBox: HTMLElement | undefined;
let lastRange: Range | undefined;
const writable = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && /^(text|search|email|url)$/.test(el.type)) ||
  (el instanceof HTMLElement && el.isContentEditable);

document.addEventListener(
  'focusin',
  (e) => {
    const el = e.composedPath()[0] as Element;
    if (writable(el)) lastBox = el;
  },
  true,
);
document.addEventListener('selectionchange', () => {
  const selected = getSelection();
  if (selected?.rangeCount && lastBox?.isContentEditable && lastBox.contains(selected.anchorNode)) {
    lastRange = selected.getRangeAt(0).cloneRange();
  }
});

function selection(): string {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) {
    return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
  }
  return getSelection()?.toString() ?? '';
}

/** Puts text where the cursor was (replacing a selection). Never sends anything. */
function insert(text: string): boolean {
  const el = lastBox;
  if (!el?.isConnected || !visible(el)) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const next = el.value.slice(0, el.selectionStart ?? 0) + text + el.value.slice(el.selectionEnd ?? 0);
    setValue(el, next);
    return true;
  }
  el.focus();
  if (lastRange && el.contains(lastRange.startContainer)) {
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(lastRange);
  }
  // deprecated, but still the way to edit rich editors such as Gmail without breaking undo
  return document.execCommand('insertText', false, text);
}

const drafts = initDrafts({ snapshot, restore });

// the side panel calls these through chrome.scripting, which shares this isolated world
Object.assign(globalThis, { formmate: { scan, fill, selection, insert, active: () => !!lastBox?.isConnected } });

// floating button
let host: HTMLElement | undefined;
let dismissed = false;

function updateButton() {
  const recognised = scan().fields.filter((f) => matchKey(f) || isDeclaration(f)).length;
  if (dismissed || recognised < 2) {
    host?.remove();
    return;
  }
  if (host?.isConnected) return;
  host = document.createElement('formmate-button');
  // closed shadow root: page CSS and scripts cannot reach inside
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    div { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: flex; gap: 4px; }
    button { border: 0; border-radius: 999px; padding: 10px 16px; background: #4f46e5; color: #fff;
      font: 600 13px system-ui, sans-serif; cursor: pointer; box-shadow: 0 4px 12px #0004; }
  </style><div><button id="fill">Fill Form</button><button id="close" aria-label="Hide FormMate button">✕</button></div>`;
  root.getElementById('fill')!.onclick = (e) => {
    if (!e.isTrusted) return;
    // throws once the extension has been reloaded underneath this page
    try {
      chrome.runtime.sendMessage({ type: 'openAutofill' });
    } catch {
      host?.remove();
    }
  };
  root.getElementById('close')!.onclick = () => {
    dismissed = true;
    host?.remove();
  };
  document.documentElement.append(host);
}

// re-check after the page changes, for dynamic and multi-step forms
let timer: number | undefined;
function schedule() {
  // not reset on every mutation, so busy pages still get checked
  timer ??= window.setTimeout(() => {
    timer = undefined;
    // scanning replaces ids, so keep the reviewed set intact for fill()
    const reviewed = found;
    updateButton();
    if (reviewed.size) found = reviewed;
    drafts.check();
  }, 800);
}
new MutationObserver(schedule).observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['class', 'style', 'hidden'],
});
schedule();
