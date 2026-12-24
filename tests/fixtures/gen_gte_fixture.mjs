// Regenerates tests/fixtures/gte_small.json: REAL gte-small embeddings (384-d, mean-pooled, normalised, the same weights the
// Supabase `embed` Edge Function runs) of a small controlled corpus, so tests can check that recommendations are
// meaningfully relevant, not just that a vector exists.
//
//   cd <an empty folder outside the repo> && npm i @huggingface/transformers
//   node <repo>/tests/fixtures/gen_gte_fixture.mjs        (needs network once, to download Supabase/gte-small)
//
// The texts are built exactly like project_embed_text / profile_embed_text in migration 042.
import { writeFileSync } from 'node:fs';
import { pipeline } from '@huggingface/transformers';

const project = (id, name, tagline, category, description, stack, roles) => ({
  id, text: [name, tagline, category, description, `Built with: ${stack.join(', ')}`, `Roles: ${roles.map((r) => `${r[0]} (${r[1].join(', ')})`).join('; ')}`].join('\n'),
});
const profile = (id, headline, bio, skills, interests) => ({ id, text: [headline, bio, `Skills: ${skills.join(', ')}`, `Interested in: ${interests.join(', ')}`].join('\n') });

const projects = [
  project('studymate', 'StudyMate', 'Quizzes from your lecture notes', 'Education', 'Students drown in notes. We turn lecture notes into spaced-repetition flashcards and quizzes so they remember more with less time.', ['React', 'TypeScript', 'Supabase'], [['Frontend Developer', ['React', 'TypeScript']]]),
  project('plantdoc', 'Plant Doctor', 'Diagnose crop disease from a photo', 'Climate', 'A computer vision model that looks at a leaf photo and tells smallholder farmers which disease it has and how to treat it.', ['Python', 'PyTorch'], [['ML Engineer', ['PyTorch', 'Computer Vision']]]),
  project('cafe', 'Café Finder', 'Quiet cafés to work from', 'Social', 'A map of cafés with fast wifi, power outlets and low noise, rated by remote workers.', ['Swift', 'SwiftUI'], [['iOS Engineer', ['Swift', 'SwiftUI']]]),
  project('ledger', 'Ledger', 'Budgeting for students', 'Fintech', 'Track spending, split bills with roommates and see where the money goes each month.', ['Node.js', 'PostgreSQL'], [['Backend Developer', ['Node.js', 'PostgreSQL']]]),
  // Closest in meaning to the "learning" profile below, but with NO open role (so it must never outrank a joinable project).
  project('lingo', 'LinguaLoop', 'Learn a language by chatting', 'Education', 'Conversation practice for language learners with instant feedback on grammar and pronunciation.', ['React Native'], []),
];
const profiles = [
  profile('edu-dev', 'Frontend developer who loves education technology', 'I build interfaces that help students learn and remember.', ['React', 'TypeScript'], ['Education']),
  // Shares NO words with StudyMate's text ("learn", "remember"...) except through meaning.
  profile('teacher', 'Former high-school teacher turned app builder', 'I make tools that help pupils revise for exams and retain what they studied.', ['Figma', 'JavaScript'], ['Education']),
  profile('ml', 'Machine learning engineer', 'I train neural networks for image recognition and deploy them to phones.', ['PyTorch', 'Python'], ['Climate']),
  profile('ios', 'iOS developer', 'I ship polished iPhone apps and care about maps and local discovery.', ['Swift', 'SwiftUI'], ['Social']),
  profile('backend', 'Backend engineer', 'I design APIs and databases for money and payments products.', ['Node.js', 'PostgreSQL'], ['Fintech']),
];

const ex = await pipeline('feature-extraction', 'Supabase/gte-small', { dtype: 'fp32' });
const embed = async (t) => Array.from((await ex(t, { pooling: 'mean', normalize: true })).data, (x) => Math.round(x * 1e6) / 1e6);
const out = { model: 'gte-small', dims: 384, projects: [], profiles: [] };
for (const p of projects) out.projects.push({ ...p, vector: await embed(p.text) });
for (const p of profiles) out.profiles.push({ ...p, vector: await embed(p.text) });
writeFileSync(new URL('./gte_small.json', import.meta.url), JSON.stringify(out));
console.log('wrote', out.projects.length, 'projects and', out.profiles.length, 'profiles');
