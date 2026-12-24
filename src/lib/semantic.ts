import type { Project, User } from '@/types';

/**
 * On-device "smart matching". It does three things the exact-word matcher can't:
 *  1. Related skills count. Next.js experience helps on a React role; FastAPI helps on a Python one.
 *  2. Words count. Your headline, bio and past projects are read against each project's pitch, problem, scope and roles
 *     (TF-IDF: a word that appears in few projects says more than "app" or "platform").
 *  3. It can say why: which related skills and which shared words made the match.
 * Nothing leaves the phone, there is no model or API key involved, and the same input always gives the same ranking.
 */

// ───────── Skills that mean the same thing, or sit close together ─────────
const SAME: Record<string, string> = {
  nextjs: 'next.js', 'next js': 'next.js', node: 'node.js', nodejs: 'node.js', postgres: 'postgresql', ml: 'machine learning', 'deep learning': 'machine learning',
  ts: 'typescript', js: 'javascript', py: 'python', k8s: 'kubernetes', 'react.js': 'react', reactjs: 'react', vuejs: 'vue', golang: 'go', 'c plus plus': 'c++',
  llms: 'llm', 'ui/ux': 'ux', 'ui design': 'ux', 'ux design': 'ux', 'product design': 'ux', tf: 'tensorflow', sklearn: 'scikit-learn', 'react-native': 'react native', rn: 'react native',
};
// Each cluster is a family of technologies. Two different members of one cluster are "related" (0.6): not the same skill, but experience carries over.
const CLUSTERS: string[][] = [
  ['react', 'next.js', 'remix', 'gatsby', 'redux'],
  ['react', 'react native', 'expo'],
  ['react native', 'flutter', 'swift', 'swiftui', 'kotlin', 'ios', 'android', 'expo'],
  ['javascript', 'typescript', 'node.js', 'express', 'deno', 'bun'],
  ['vue', 'nuxt', 'svelte', 'angular', 'tailwind', 'css', 'html'],
  ['python', 'fastapi', 'django', 'flask', 'pandas', 'numpy'],
  ['machine learning', 'pytorch', 'tensorflow', 'scikit-learn', 'llm', 'nlp', 'computer vision', 'data science'],
  ['postgresql', 'sql', 'supabase', 'mysql', 'sqlite', 'prisma', 'firebase'],
  ['graphql', 'rest', 'api', 'fastapi', 'express', 'node.js'],
  ['figma', 'ux', 'sketch', 'prototyping', 'design'],
  ['docker', 'kubernetes', 'aws', 'gcp', 'terraform', 'devops', 'ci/cd'],
  ['go', 'rust', 'c++', 'c', 'java'],
];
export const RELATED_WEIGHT = 0.6;

export const canonical = (s: string): string => { const k = s.trim().toLowerCase(); return SAME[k] ?? k; };

const CLUSTER_OF = (() => { const m = new Map<string, Set<number>>(); CLUSTERS.forEach((c, i) => c.forEach((x) => { if (!m.has(x)) m.set(x, new Set()); m.get(x)!.add(i); })); return m; })();

/** 1 for the same skill, 0.6 for a related one, otherwise 0. */
export function skillSimilarity(a: string, b: string): number {
  const x = canonical(a), y = canonical(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const cx = CLUSTER_OF.get(x), cy = CLUSTER_OF.get(y);
  if (cx && cy) for (const i of cx) if (cy.has(i)) return RELATED_WEIGHT;
  return 0;
}

export interface SkillCoverage {
  /** 0–1: how well your skills cover what is wanted (an exact skill counts fully, a related one at 0.6). */
  ratio: number;
  exact: string[];
  /** "You know X, they need Y": related but not the same. */
  related: { have: string; need: string }[];
}
export function skillCoverage(mine: string[], wanted: string[]): SkillCoverage {
  const exact: string[] = [], related: { have: string; need: string }[] = [];
  let total = 0;
  for (const w of wanted) {
    let best = 0, via = '';
    for (const m of mine) { const s = skillSimilarity(m, w); if (s > best) { best = s; via = m; } }
    total += best;
    if (best === 1) exact.push(w); else if (best > 0) related.push({ have: via, need: w });
  }
  return { ratio: wanted.length ? total / wanted.length : 0, exact, related };
}

// ───────── Words ─────────
const STOP = new Set(('a an and are as at be but by for from has have i in is it its of on or our that the their this to we will with you your can get make makes want need ' +
  'using use used into more most some such than then them these those who what when where which while also about build building built app apps application project projects team teams people person ' +
  'help helps simple small new first one two three version v1 free open source tool tools platform based like just not no yes all any each every very much many how why').split(/\s+/));
const stem = (w: string): string => (/[.+#0-9]/.test(w) || CLUSTER_OF.has(w) ? w : stemWord(w));
const stemWord = (w: string) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 4 && w.endsWith('es') && /(ss|sh|ch|x)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function tokens(text: string): string[] {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9+#.]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

type Vec = Map<string, number>;
const add = (v: Vec, words: string[], weight: number) => { for (const w of words) v.set(w, (v.get(w) ?? 0) + weight); };
/** A skill or tech name counts as one term ("next.js", "machine learning"), not as separate words. */
const term = (s: string) => canonical(s).replace(/\s+/g, '_');

function projectVector(p: Project): Vec {
  const v: Vec = new Map();
  add(v, tokens(p.name), 3); add(v, tokens(p.tagline), 2); add(v, tokens(p.category), 2);
  add(v, p.techStack.map(term), 3);
  for (const r of p.roles) { add(v, tokens(r.title), 2); add(v, r.skills.map(term), 2); add(v, tokens(r.description), 0.5); }
  add(v, tokens(p.description), 1); add(v, tokens(`${p.mvpIn ?? ''} ${p.mvpOut ?? ''}`), 0.5);
  return v;
}
function profileVector(u: User): Vec {
  const v: Vec = new Map();
  add(v, u.skills.map(term), 3); add(v, u.interests.flatMap(tokens), 3);
  add(v, tokens(u.headline ?? ''), 2); add(v, tokens(u.bio ?? ''), 1);
  for (const pp of u.pastProjects ?? []) { add(v, tokens(`${pp.name} ${pp.summary ?? ''}`), 1.5); add(v, (pp.tech ?? []).map(term), 2); }
  return v;
}

export interface SemanticIndex { idf: Map<string, number>; vectors: Map<string, Vec> }
/** Built once per ranking: how rare each word is across all projects, and each project's weighted word list. */
export function buildIndex(projects: Project[]): SemanticIndex {
  const vectors = new Map<string, Vec>(), df = new Map<string, number>();
  for (const p of projects) { const v = projectVector(p); vectors.set(p.id, v); for (const w of v.keys()) df.set(w, (df.get(w) ?? 0) + 1); }
  const n = Math.max(1, projects.length), idf = new Map<string, number>();
  for (const [w, c] of df) idf.set(w, Math.log(1 + n / c));
  return { idf, vectors };
}

export interface SemanticMatch { score: number; terms: string[] }
/** 0–1 similarity between a person and a project, with the words that carried it. */
export function semanticMatch(p: Project, me: User, index: SemanticIndex): SemanticMatch {
  const pv = index.vectors.get(p.id) ?? projectVector(p), uv = profileVector(me);
  const w = (v: Vec, k: string) => (v.get(k) ?? 0) * (index.idf.get(k) ?? Math.log(2 + index.vectors.size));
  let dot = 0, nu = 0, np = 0; const shared: [string, number][] = [];
  for (const [k] of uv) nu += w(uv, k) ** 2;
  for (const [k] of pv) np += w(pv, k) ** 2;
  for (const [k] of uv) if (pv.has(k)) { const c = w(uv, k) * w(pv, k); dot += c; shared.push([k, c]); }
  // Related skills count too: your Next.js against their React, at 0.6.
  for (const [k] of uv) if (!pv.has(k) && /^[a-z0-9+#._]+$/.test(k)) for (const [j] of pv) { const s = skillSimilarity(k.replace(/_/g, ' '), j.replace(/_/g, ' ')); if (s > 0 && s < 1) dot += RELATED_WEIGHT * 0.5 * w(uv, k) * w(pv, j) * s; }
  const cos = nu && np ? dot / Math.sqrt(nu * np) : 0;
  const nice = (t: string) => t.replace(/_/g, ' ');
  const terms = shared.filter(([k]) => k.length >= 4 || k.includes('_') || /[+#.]/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => nice(k));
  return { score: Math.max(0, Math.min(1, cos / 0.35)), terms };
}
