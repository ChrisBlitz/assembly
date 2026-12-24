import { momentum } from '@/lib/momentum';
import type { Project } from '@/types';

/**
 * Forgiving project search. Every word you type must match somewhere (AND), and
 * results are ranked by *where* it matched: name > tech > roles > tagline > description (which includes the V1 scope and role descriptions).
 * Supports prefixes ("reac" → React), ignores case/accents, tolerates a 1-letter typo.
 */

const clean = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s: string) => clean(s).split(/[^a-z0-9+#.]+/).filter(Boolean);

export const tokenize = (q: string) => words(q).map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);

/** Shorthand people type → words that actually appear in project data. */
const ALIASES: Record<string, string[]> = {
  ml: ['ai', 'machine', 'learning'], ai: ['ml', 'machine', 'learning'], js: ['javascript'], ts: ['typescript'], py: ['python'],
  cpp: ['c++'], golang: ['go'], rn: ['react', 'native'], ux: ['design', 'figma'], ui: ['design', 'figma'],
  web3: ['blockchain', 'solidity'], backend: ['api', 'server', 'node'], frontend: ['react', 'ui'], mobile: ['ios', 'android', 'native'],
};
/** Words that mean "projects like this" rather than text to find. */
const FLAGS: Record<string, (p: Project) => boolean> = {
  remote: (p) => p.isRemote,
  beginner: (p) => p.experience === 'Beginner' || p.experience === 'Any',
  beginners: (p) => p.experience === 'Beginner' || p.experience === 'Any',
  advanced: (p) => p.experience === 'Advanced',
  hiring: (p) => p.roles.some((r) => !r.filled),
  recruiting: (p) => p.roles.some((r) => !r.filled),
  active: (p) => momentum(p).level !== 'quiet',
};

interface Prepared {
  name: string[]; nameStr: string; tech: string[]; roles: string[]; category: string; catWords: string[]; tagline: string[]; desc: string;
}
const cache = new WeakMap<Project, Prepared>();
function prepare(p: Project): Prepared {
  let c = cache.get(p);
  if (!c) {
    c = {
      name: words(p.name),
      nameStr: clean(p.name),
      tech: p.techStack.flatMap(words),
      roles: p.roles.flatMap((r) => [...words(r.title), ...r.skills.flatMap(words)]),
      category: clean(p.category),
      catWords: words(p.category),
      tagline: words(p.tagline),
      // The problem and solution, what is in and out of V1, and what each role will do: everything a founder wrote about the project.
      desc: clean([p.description, p.mvpIn, p.mvpOut, ...p.roles.map((r) => r.description)].filter(Boolean).join(' ')),
    };
    cache.set(p, c);
  }
  return c;
}

/** True when a and b differ by at most one insertion, deletion or substitution. */
function withinOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function tokenScore(t: string, f: Prepared): number {
  let best = 0;
  const bump = (n: number) => { if (n > best) best = n; };

  if (f.name.includes(t)) bump(10);
  else if (f.name.some((w) => w.startsWith(t))) bump(8);
  else if (f.nameStr.includes(t)) bump(6);

  if (f.tech.includes(t)) bump(8);
  else if (f.tech.some((w) => w.startsWith(t))) bump(6);
  else if (t.length >= 3 && f.tech.some((w) => w.includes(t))) bump(4);

  if (f.roles.includes(t)) bump(5);
  else if (f.roles.some((w) => w.startsWith(t))) bump(4);

  if (f.catWords.includes(t) || (t.length >= 3 && f.category.includes(t))) bump(3);
  if (f.tagline.some((w) => w.startsWith(t))) bump(4);
  else if (t.length >= 3 && f.tagline.some((w) => w.includes(t))) bump(2);
  if (t.length >= 3 && f.desc.includes(t)) bump(2);

  if (best === 0 && t.length >= 5 && [...f.name, ...f.tech].some((w) => withinOne(w, t))) bump(3); // typo tolerance
  return best;
}

/** Relevance score, or null if any word fails to match (project is excluded). */
export function searchScore(p: Project, tokens: string[]): number | null {
  if (!tokens.length) return 0;
  const f = prepare(p);
  let total = 0;
  for (const t of tokens) {
    let s = tokenScore(t, f);
    for (const a of ALIASES[t] ?? []) s = Math.max(s, tokenScore(a, f) - 1); // an alias match counts a little less than the exact word
    if (s === 0 && FLAGS[t]?.(p)) s = 1; // "remote", "beginner", "hiring"… describe the project, they aren't words in it
    if (s === 0) return null;
    total += s;
  }
  return total;
}
