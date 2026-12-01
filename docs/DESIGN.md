# FormMate design

## 1. Concept analysis

One data core (profile, prompts, drafts) with three consumers: autofill, AI assistant, draft recovery.
All page access goes through one content script, so field detection is written once and shared by
autofill, drafts and the smart field assistant.

Scope cuts recommended for the first release:

| Item | First release | Later |
|---|---|---|
| AI providers | One OpenAI-compatible client (base URL + key + model) | Provider-specific clients |
| Prompt versions | Array of past bodies on the prompt | Diffing, branching |
| Google Forms, Gmail | Small site adapters | More adapters |
| Multi-step forms | Re-scan on DOM change | Cross-step memory |
| History | Drafts and saved answers, with substring search | Full-text index |
| Navigation | Draft Guardian and Draft History could merge into one "Drafts" page | |

## 2. Manifest V3 limitations

- **Service worker is killed when idle** (about 30 s). No state in globals or long timers; persist it. `chrome.storage.session` suits short-lived state.
- **No remote code.** Everything ships in the package; AI output is only ever treated as text.
- **`sidePanel.open()` needs a user gesture.** The floating button must message the worker, which calls `open()` immediately, with no `await` first.
- **Restricted pages:** `chrome://`, the Web Store, other extensions and the built-in PDF viewer cannot be scripted.
- **Host access** is the biggest design choice. A floating button on every site needs `<all_urls>` (alarming install warning, slower store review). Optional per-site permission plus `chrome.scripting.registerContentScripts` is narrower. **Decided:** all http/https sites, so forms are detected without setup.
- **Iframes:** embedded application forms need `all_frames` and permission for the frame's origin.
- **Framework inputs (React etc.):** setting `.value` is not enough; use the native value setter, then fire `input` and `change`.
- **Custom widgets:** Google Forms radios and dropdowns, and many component libraries, are not native controls. They need ARIA-based handling or adapters.
- **Rich editors:** Gmail compose is `contenteditable`. Canvas editors (Google Docs) are out of scope.
- **Shadow DOM:** must be traversed explicitly; `chrome.dom.openOrClosedShadowRoot` reaches closed roots.
- **File inputs** (resume upload) are not filled and cannot be restored from a draft.
- **Unload is unreliable.** Save drafts while typing (debounced), flush on `visibilitychange`/`pagehide`. A crash can lose the last debounce window.
- **Submission detection is heuristic.** `submit` event followed by navigation, the form disappearing, or a confirmation message. A refresh alone never counts. Never auto-delete a draft; ask.

## 3. Conflicts between components

| Conflict | Rule |
|---|---|
| Content-script `indexedDB` belongs to the **website's** origin | Content scripts never touch storage; they message the worker |
| `chrome.storage.local` is readable by content scripts by default | Worker sets access level to `TRUSTED_CONTEXTS` (done in Phase 1) |
| Worker is asleep when a message arrives | Register listeners at top level; handlers are stateless |
| Several tabs or windows write the same record | One record per profile/draft; last write wins. Drafts are keyed per tab session so tabs do not overwrite each other |
| Side panel outlives the tab it was reading | Every page action carries `tabId`, `frameId` and URL; re-check before inserting |
| Extension reload orphans old content scripts | Catch "context invalidated" and stop quietly |
| Page CSS or scripts interfere with the floating button | Render it in a shadow root; accept clicks only if `event.isTrusted` |
| Schema changes | IndexedDB version number with `onupgradeneeded` |

## 4. Folder structure

Folders appear when their phase needs them.

```
public/manifest.json
sidepanel.html
src/
  shared/        types, db, profile logic (no UI, no DOM)
  background/    service worker
  sidepanel/     React UI
  content/       (Phase 2) detect, match, fill, drafts
  ai/            (Phase 5) provider client, prompt rendering
docs/
```

## 5. Data models

`Profile` is implemented in `src/shared/profile.ts`. The rest are proposals for their phases.

```ts
interface Profile {
  id: string; name: string; updatedAt: number;
  data: Record<SectionKey, Record<string, string>[]>;   // repeatable sections
  custom: { id: string; label: string; value: string }[];
  sharing: Record<SectionKey | 'custom', { autofill: boolean; ai: boolean }>;
}

interface Prompt {
  id: string; title: string; body: string;               // body has {{variables}}
  description: string; category: string; tags: string[];
  versions: { body: string; savedAt: number }[];
  lastUsedAt?: number; updatedAt: number;
}

interface ApiConfig {                                    // chrome.storage.local
  id: string; label: string; baseUrl: string; model: string;
  key: { iv: string; salt: string; ciphertext: string } | { plain: string };
}

interface FieldSnapshot {
  signature: string;        // type + name/id + label, used to find the field again
  type: string; label: string; value: string | boolean | string[];
}

interface Draft {
  id: string; origin: string; path: string; formSignature: string; title: string;
  fields: FieldSnapshot[];
  status: 'active' | 'likely-submitted' | 'kept';
  createdAt: number; updatedAt: number;
}

interface GeneratedAnswer {
  id: string; question: string; answer: string; origin?: string;
  promptId?: string; model: string; createdAt: number;
}
```

## 6. Communication

```
page DOM <-> content script <--runtime messages--> service worker <--> IndexedDB
                  ^                                                      ^
                  |________ tabs.sendMessage ________ side panel ________|
                                                          |
                                                          +--> AI provider (fetch)
```

- Autofill uses `chrome.scripting.executeScript` from the side panel to call the content script, which gives per-frame results. The only message so far is `openAutofill` from the floating button.
- Later messages are a typed discriminated union (`{ type: 'drafts/save', ... }`).
- The side panel reads and writes storage directly; it is a trusted extension page.
- Content scripts receive only the values being filled, never the whole profile and never API keys.
- AI requests are made from the side panel, so a long response does not depend on the worker staying alive.

## 7. Security and privacy risks

| Risk | Mitigation |
|---|---|
| Page reads filled data | Once inserted, the page can read it. Show a preview; fill only what the user approves |
| Hidden fields harvesting profile data | Skip invisible, off-screen and disabled fields |
| Capturing passwords, OTPs, cards | Deny list on `type`, `autocomplete` (`cc-*`, `one-time-code`, `*-password`), name and label; applied to fill, drafts and AI context |
| Prompt injection from page text | Page text is untrusted; the model gets no tools; output is reviewed before insertion |
| API key theft | Keys stay in extension contexts. Local storage is **not** encrypted: anyone with access to the OS profile can read it. Optional passphrase (WebCrypto AES-GCM, unlocked key in `storage.session`) in Phase 5. Encryption with a key stored beside the data would add nothing |
| Data leaving the device | Only on an explicit Generate click, with a preview of what is sent; only sections marked "AI" |
| XSS in extension pages | React escaping, no `innerHTML`, default MV3 CSP |
| Malicious import file | Keep only known keys with string values |
| Exported profile file | Plain text; the user is told before saving |
| Drafts hold sensitive free text | Local only, per-site off switch, retention limit, delete all |

Phase 5 status: built before Phase 3 at the user's request. One OpenAI-compatible client (Groq, OpenAI, custom).
Keys are stored unencrypted; the optional passphrase is not built. Prompt selection arrives with Phase 4.

Phases 3, 4 and 7 status: built. A draft is marked submitted only after a submit attempt followed by a success message.
Rich-text (contenteditable) boxes are not saved in drafts. Starter prompts are added on request.

## 8. Milestones

| Phase | Delivers | Done when |
|---|---|---|
| 1 Foundation | MV3, side panel, navigation, storage, profile manager | Profile survives a browser restart; export then import round-trips |
| 2 Autofill | Detection, matching, preview, fill, floating button | Fixture forms fill correctly; sensitive and uncertain fields stay empty |
| 3 Draft Guardian | Autosave, restore, submission detection, retention | Refresh and tab close recover values; refresh is never "submitted" |
| 4 Prompt Library | CRUD, categories, tags, search, versions, variables | A prompt renders with its variables filled |
| 5 AI Assistant | Key setup, model choice, generate, copy, insert | Errors and rate limits shown clearly; no key in any log or page |
| 6 Smart Fields | Custom-question detection, contextual answers | Job-application questions produce editable drafts |
| 7 Email and Text | Rewrite, tone, grammar, summarize, Gmail adapter | Inserts into Gmail reply; never sends |
| 8 Refinement | Cross-site tests, permissions audit, performance | Checklist passes on Gmail, Google Forms, a multi-step application |

## 9. Eligibility and declaration questions (Feature 10)

`src/shared/declarations.ts`. Rules:
- Never filled from profile data or custom fields. Only from an answer the user confirms.
- A saved answer is suggested, never pre-confirmed. No saved answer means nothing is selected.
- One answer is shared across sites only for a short list of whole-question wordings with the same meaning.
  Everything else is remembered per page address and exact wording. "If yes..." follow-ups are never remembered.
- Consent and agreement checkboxes are left to the user on the page.
- Saved answers are not for AI use (applies to Phases 5 and 6).
- Not covered yet: free-text follow-ups, custom (non-native) widgets, understanding new wordings.
