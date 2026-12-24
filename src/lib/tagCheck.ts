/**
 * Checks a skill or interest a person types in themselves (anything not on the suggested list).
 * This is a rule check, not a fact check: it turns away junk, sentences, links, rude words and descriptions of groups of people,
 * and keeps the spelling of anything already on the list. It cannot know whether someone really has a skill.
 */
import { matchExact, suggest, type Entry } from '@/lib/education';
import { INTEREST_VOCAB, SKILL_VOCAB } from '@/lib/vocabulary';

export type TagKind = 'skill' | 'interest';
export type TagResult = { ok: true; value: string } | { ok: false; reason: string; suggestable?: boolean };

const tidy = (v: string) => v.trim().replace(/\s+/g, ' ');
const STOP_START = new Set(['i', 'im', "i'm", 'my', 'me', 'the', 'a', 'an', 'very', 'really', 'good', 'best', 'love', 'like', 'am', 'we', 'you', 'your', 'some', 'lots']);
const PEOPLE_END = new Set(['people', 'person', 'persons', 'guys', 'girls', 'boys', 'men', 'women', 'humans', 'folks', 'kids', 'peoples']);
// A short list of rude words and slurs. Matched as whole words after undoing common letter swaps (0 for o, 1 for i, 3 for e, $ for s, @ for a).
const RUDE = new Set(['fuck', 'fucking', 'shit', 'bitch', 'bastard', 'asshole', 'dick', 'cock', 'pussy', 'cunt', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'rape', 'rapist', 'nazi', 'porn', 'sex', 'penis', 'vagina', 'boobs']);
const MASH = ['asdf', 'sdfg', 'dfgh', 'fghj', 'ghjk', 'hjkl', 'qwer', 'wert', 'erty', 'rtyu', 'tyui', 'yuio', 'uiop', 'zxcv', 'xcvb', 'cvbn', 'vbnm', 'qaz', 'wsx', 'edc'];
const unswap = (w: string) => w.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/\$/g, 's').replace(/@/g, 'a');

export function checkTag(kind: TagKind, input: string, pool: string[] = []): TagResult {
  const v = tidy(input).replace(/,$/, '').trim();
  if (!v) return { ok: false, reason: 'Type a name first.' };
  const known = pool.find((x) => x.toLowerCase() === v.toLowerCase());
  if (known) return { ok: true, value: known };
  const what = kind === 'skill' ? 'skill or tool' : 'topic or field';
  if (v.length < 2) return { ok: false, reason: `That is too short to be a ${what}.` };
  if (v.length > 30) return { ok: false, reason: 'Keep it to 30 characters or fewer.' };
  if (/https?:|www\.|@|\.(com|net|org|io|dev|app|co)\b/i.test(v)) return { ok: false, reason: `Add a ${what}, not a link or an email address.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .+#&'’/()-]*$/u.test(v)) return { ok: false, reason: 'Use letters and numbers (and . + # & - / only).' };
  const words = v.split(' ');
  if (words.length > 4) return { ok: false, reason: `Name the ${what} in a few words, not a sentence.` };
  if ((v.match(/\p{L}/gu) ?? []).length < 1 || (v.length > 2 && (v.match(/\p{L}/gu) ?? []).length < 2)) return { ok: false, reason: `That does not look like a ${what}.` };
  const lower = words.map((w) => w.toLowerCase());
  if (words.length > 1 && STOP_START.has(lower[0])) return { ok: false, reason: `Name the ${what} itself, not a sentence about you.` };
  if (lower.some((w) => RUDE.has(unswap(w).replace(/[^a-z]/g, '')))) return { ok: false, reason: `Please keep it to a real ${what}.` };
  for (const w of lower) {
    const letters = w.replace(/[^\p{L}]/gu, '');
    if (letters.length >= 4 && /^[a-z]+$/.test(letters)) {
      if (!/[aeiouy]/.test(letters)) return { ok: false, reason: `“${v}” does not look like a real ${what}. Check the spelling.` };
      if (/(.)\1{2,}/.test(letters) || /[^aeiouy]{6,}/.test(letters) || MASH.some((m) => letters.includes(m))) return { ok: false, reason: `“${v}” does not look like a real ${what}. Check the spelling.` };
    }
  }
  if (PEOPLE_END.has(lower[lower.length - 1])) return { ok: false, reason: `Name a ${what}, not a group of people.` };
  return { ok: true, value: v };
}

/**
 * The rule for what can be added to a profile: it has to be on the approved list (or already on the person's profile or the page's own
 * suggestions), written however people write it. Junk is turned away with the reason from checkTag; a real-looking name that simply
 * is not on the list yet gets `suggestable`, so the page can offer to send it to us.
 */
export function resolveTag(kind: TagKind, input: string, pool: string[] = []): TagResult {
  const basic = checkTag(kind, input, pool);
  if (!basic.ok) return basic;
  const list: Entry[] = [...(kind === 'skill' ? SKILL_VOCAB : INTEREST_VOCAB), ...pool.map((n): Entry => [n])];
  const hit = matchExact(list, basic.value);
  if (hit) return { ok: true, value: hit };
  const what = kind === 'skill' ? 'skill' : 'interest';
  return { ok: false, suggestable: true, reason: `“${basic.value}” isn’t on our list of ${what}s yet. If it’s real, suggest it and we’ll review it.` };
}

/** What to offer under the box as someone types: matching entries from the approved list, not already chosen. */
export function tagSuggestions(kind: TagKind, input: string, pool: string[] = [], chosen: string[] = [], max = 6): string[] {
  const list: Entry[] = [...(kind === 'skill' ? SKILL_VOCAB : INTEREST_VOCAB), ...pool.map((n): Entry => [n])];
  const have = new Set(chosen.map((c) => c.toLowerCase()));
  return suggest(list, input, max + chosen.length).filter((n) => !have.has(n.toLowerCase())).slice(0, max);
}
