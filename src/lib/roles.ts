/**
 * Role families: "Frontend Developer", "Frontend Engineer" and "UI Engineer (React)" are the same kind of role, so the
 * discovery feed filters on the family instead of an exact title nobody else typed the same way.
 */
export const ROLE_FAMILIES = ['Frontend', 'Backend', 'Full-stack', 'Mobile', 'AI / ML', 'Data', 'Design', 'Product', 'DevOps', 'QA'] as const;
export type RoleFamily = (typeof ROLE_FAMILIES)[number] | 'Other';

// Checked in order, on the title first (what the founder called it), then on the skills they asked for.
const TITLE_RULES: [RoleFamily, RegExp][] = [
  ['Full-stack', /full[\s-]?stack/],
  ['Frontend', /\b(ui engineer|ui developer)\b/],
  ['AI / ML', /\b(ml|ai|machine learning|deep learning|nlp|llm|data scientist|computer vision|prompt)\b/],
  ['Design', /\b(design|designer|ux|ui\/ux|ui|product design|illustrat|brand|motion)\b/],
  ['Mobile', /\b(mobile|ios|android|react native|flutter|swift|kotlin)\b/],
  ['Frontend', /\b(front[\s-]?end|web developer|ui engineer|react|vue|angular|svelte)\b/],
  ['Backend', /\b(back[\s-]?end|api|server|platform engineer|database|supabase)\b/],
  ['DevOps', /\b(devops|sre|infrastructure|cloud|platform|site reliability)\b/],
  ['Data', /\b(data engineer|data analyst|analytics|analyst|bi\b|etl)\b/],
  ['QA', /\b(qa|quality|tester|testing|test engineer)\b/],
  ['Product', /\b(product manager|product owner|\bpm\b|project manager|founder|growth|marketing|community|writer|content)\b/],
];
const SKILL_RULES: [RoleFamily, string[]][] = [
  ['AI / ML', ['pytorch', 'tensorflow', 'machine learning', 'ml', 'llm', 'nlp', 'scikit-learn']],
  ['Design', ['figma', 'ux', 'ui design', 'sketch', 'prototyping']],
  ['Mobile', ['react native', 'swift', 'swiftui', 'kotlin', 'flutter', 'expo', 'ios', 'android']],
  ['Frontend', ['react', 'vue', 'svelte', 'angular', 'tailwind', 'css', 'html', 'next.js']],
  ['Backend', ['node.js', 'node', 'fastapi', 'django', 'flask', 'postgresql', 'postgres', 'sql', 'supabase', 'graphql', 'express', 'go', 'rust', 'java']],
  ['DevOps', ['docker', 'kubernetes', 'aws', 'gcp', 'terraform']],
];

export function roleFamily(title: string, skills: string[] = []): RoleFamily {
  const t = title.toLowerCase();
  for (const [fam, re] of TITLE_RULES) if (re.test(t)) return fam;
  const s = new Set(skills.map((x) => x.toLowerCase()));
  for (const [fam, list] of SKILL_RULES) if (list.some((x) => s.has(x))) return fam;
  return 'Other';
}
