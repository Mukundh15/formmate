// Eligibility and declaration questions. Nothing here is ever derived from profile data:
// an answer exists only if the user gave it for this same question.
// ponytail: rules only. A wrong "same meaning" guess is costly, so wording is matched strictly;
// AI can later explain a question, but should not pick the answer.
import type { FieldInfo } from './match';
import type { SavedAnswer } from './profile';

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\((optional|required)\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const CHOICE = /^(select|select-multiple|radio|checkbox)$/;
const TOPIC =
  /disab|veteran|government|volunteer|relocat|first generation|reservation|caste|^category$|legally|authori[sz]ed|\bvisa\b|sponsorship|criminal|convicted|\brelatives?\b|previously (worked|employed|applied)|eligib|citizen/;
const ASKS = /^(are|do|does|have|has|will|would|can|is|did|were|was|if yes|if so|if no)\b/;
// agreeing to terms is always left to the user, on the page
const CONSENT = /^(i|by)\b|\b(agree|consent|accept|terms|acknowledge|subscribe)\b/;

/** Such a field must never be filled from ordinary profile data. */
export function isDeclaration(f: Pick<FieldInfo, 'control' | 'label' | 'options'>) {
  const text = norm(f.label);
  const options = f.options.map(norm);
  return (
    TOPIC.test(text) ||
    (CHOICE.test(f.control) && (ASKS.test(text) || (options.includes('yes') && options.includes('no'))))
  );
}

// Wordings known to mean the same thing, so one answer serves every site.
// Whole-question matches only: any extra qualifier makes it a different question.
const SAME_MEANING: [string, RegExp][] = [
  ['disability', /^(are you (a )?(person|individual) with (a )?disabilit(y|ies)|do you have (a|any) disabilit(y|ies)|are you disabled|disability status|person with disability)$/],
  ['veteran', /^(are you a (military )?veteran|veteran status)$/],
  ['first-generation', /^(are you a )?first generation (graduate|college student|learner)$/],
  ['gov-self', /^(are you (currently )?a government (employee|servant)|do you work for the government)$/],
  ['gov-family', /^(is (any|a) (member of your family|family member) a government (employee|servant))$/],
  ['gov-self-or-family', /^are you a government employee or a family member of a government employee$/],
  ['volunteer', /^are you (currently )?a volunteer$/],
  ['relocate', /^(are you )?(willing|open) to relocat(e|ion)$/],
];

const CATEGORIES: [string, RegExp][] = [
  ['Family', /family|relative|spouse|parent|dependent|father|mother|guardian/],
  ['Volunteering', /volunteer/],
  ['Education', /graduate|student|degree|scholar|college|school/],
  ['Eligibility', /eligib|authori|legal|visa|sponsor|citizen|reservation|caste|category|criminal|convicted/],
  ['Employment', /employ|worked|working|government|organi|company|notice/],
  ['Preference', /relocat|prefer|willing|shift|travel|available/],
];

export interface Question {
  id: number;
  label: string;
  category: string;
  options: string[];
  multiple: boolean;
  /** where the answer is remembered; null when it must be asked every time */
  key: string | null;
  /** a previously confirmed answer, still needing confirmation */
  suggested: string[];
}

/** page = origin + path, so organisation or country specific answers stay where they were given. */
export function planQuestions(fields: FieldInfo[], answers: SavedAnswer[], page: string): Question[] {
  return fields.flatMap((f) => {
    const text = norm(f.label);
    if (!text || f.filled || !CHOICE.test(f.control) || !isDeclaration(f)) return [];
    if (f.control === 'checkbox' && f.options.length === 1 && CONSENT.test(text)) return [];
    const options = f.options.filter((o) => norm(o) && !/^(select|choose|please)\b/.test(norm(o)));
    const intent = SAME_MEANING.find(([, re]) => re.test(text))?.[0];
    // a follow-up depends on the question before it, so it is never remembered
    const key = /^if\b/.test(text) ? null : (intent ?? `${page} ${text}`);
    const saved = answers.find((a) => a.key === key)?.answer ?? [];
    const found = saved.map((s) => options.find((o) => norm(o) === norm(s)));
    return [
      {
        id: f.id,
        label: f.label,
        category: CATEGORIES.find(([, re]) => re.test(text))?.[0] ?? 'Declaration',
        options,
        multiple: f.control === 'select-multiple' || (f.control === 'checkbox' && f.options.length > 1),
        key,
        // all or nothing: a partly matching answer is not the same answer
        suggested: found.every((o) => o !== undefined) ? (found as string[]) : [],
      },
    ];
  });
}
