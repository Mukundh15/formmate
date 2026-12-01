// One client for every OpenAI-compatible API. Called only from extension pages.
export const PROVIDERS = {
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  custom: { label: 'Other (OpenAI-compatible)', baseUrl: '' },
};

export type ProviderId = keyof typeof PROVIDERS;
export interface ProviderConfig {
  key: string;
  model: string;
  /** custom provider only */
  baseUrl?: string;
}
export interface AiSettings {
  provider: ProviderId;
  configs: Partial<Record<ProviderId, ProviderConfig>>;
}

export async function loadSettings(): Promise<AiSettings> {
  const { ai } = await chrome.storage.local.get('ai');
  return (ai as AiSettings | undefined) ?? { provider: 'groq', configs: {} };
}
export const saveSettings = (ai: AiSettings) => chrome.storage.local.set({ ai });

export function baseUrlOf(provider: ProviderId, config: ProviderConfig) {
  const url = (PROVIDERS[provider].baseUrl || config.baseUrl || '').trim().replace(/\/+$/, '');
  // the key travels with every request, so plain http is allowed only to this computer
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url)) {
    throw new Error('The API address must start with https:// (http is allowed only for localhost).');
  }
  return url;
}

async function request(url: string, key: string, body?: object) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e) {
    throw new Error(
      e instanceof Error && e.name === 'TimeoutError'
        ? 'The provider took too long to answer. Try again.'
        : 'Could not reach the provider. Check your connection and the API address.',
    );
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  throw new Error(describeError(res.status, data?.error?.message, res.headers.get('retry-after')));
}

export function describeError(status: number, detail?: string, retryAfter?: string | null) {
  // the provider's own text for a bad key can echo part of it, so it is not shown
  if (status === 401) return 'The API key was rejected. Check it in API Settings.';
  if (status === 403) return 'This key is not allowed to use that model or service.';
  if (status === 429) {
    const wait = retryAfter ? ` Try again in ${retryAfter} seconds.` : '';
    return `Rate limit or usage limit reached.${wait} ${detail ?? ''}`.trim();
  }
  if (status >= 500) return `The provider is having problems (${status}). Try again shortly.`;
  return detail ? `Request failed (${status}): ${detail}` : `Unexpected response from the provider (${status}).`;
}

// speech, image, embedding and safety models cannot write answers
const NOT_CHAT = /whisper|tts|guard|embed|dall-e|moderation|transcribe|audio|realtime|image|sora|orpheus|allam/i;

export async function listModels(baseUrl: string, key: string): Promise<string[]> {
  const data = await request(`${baseUrl}/models`, key);
  return (data.data as { id: string }[])
    .map((m) => m.id)
    .filter((id) => !NOT_CHAT.test(id))
    .sort();
}

// strong general writers first; the list is otherwise alphabetical
const PREFERRED = [/llama-3\.3-70b/, /gpt-oss-120b/, /llama.*70b/, /gpt.*mini/];

export const pickModel = (models: string[]) =>
  PREFERRED.map((re) => models.find((m) => re.test(m))).find(Boolean) ?? models[0] ?? '';

export async function generate(provider: ProviderId, config: ProviderConfig, messages: object[]): Promise<string> {
  // only model and messages: optional parameters differ between providers and models
  const data = await request(`${baseUrlOf(provider, config)}/chat/completions`, config.key, {
    model: config.model,
    messages,
  });
  // some reasoning models put their thinking in the reply
  const text = String(data.choices?.[0]?.message?.content ?? '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .trim();
  if (!text) throw new Error('The model returned an empty answer. Try again or pick another model.');
  return text;
}
