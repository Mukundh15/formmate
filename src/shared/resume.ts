export interface Resume {
  name: string;
  /** data: URL of the original PDF, used to attach it to upload boxes */
  data: string;
  /** extracted text, used as AI context */
  text: string;
  ai: boolean;
}

/** Removes contact details before resume text is sent to an AI provider. */
export function redact(text: string, fullName = '') {
  let out = text
    .replace(/\S+@\S+\.\w+/g, '[email]')
    .replace(/(https?:\/\/|www\.|linkedin\.com|github\.com)\S*/gi, '[link]')
    // ten or more digits is a phone number; "2023 - 2027" is not
    .replace(/\+?\d[\d ()-]{8,}\d/g, (m) => (m.replace(/\D/g, '').length >= 10 ? '[phone]' : m));
  const name = fullName.trim();
  if (name) out = out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi'), '[name]');
  return out;
}
