// Demo data for the screenshot gallery only. Never shipped, never touches the real database.
const day = 86_400_000;
export const ago = (d: number, h = 0) => new Date(Date.now() - d * day - h * 3_600_000).toISOString();
const ymd = (offsetDays: number) => { const d = new Date(Date.now() + offsetDays * day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const profile = (id: string, handle: string, name: string, headline: string, hue: number, skills: string[], extra: Record<string, unknown> = {}) => ({
  id, handle, name, headline, bio: '', hue, weekly_hours: 8, experience: 'Intermediate', github: null, avatar_url: null,
  skills, interests: [], github_stats: null, onboarded_at: typeof window !== 'undefined' && window.location.search.includes('onboard=1') ? null : ago(40), past_projects: [], languages: ['English'], university: '', degree: '', ...extra,
});
export const IDS = { dana: 'u-dana', marcus: 'u-marcus', leo: 'u-leo', ana: 'u-ana', sw: 'p-budget' };
const step = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '').get('step') ?? 'live';
const shipped = step === 'shipped', launch = step === 'launch', live = step === 'live' || launch || shipped, started = live;

const profiles = [
  profile(IDS.dana, 'dana', 'Dana Whitfield', 'Full-stack developer', 280, ['TypeScript', 'React Native', 'Postgres'], { country: 'US', timezone: 'America/Los_Angeles', github: 'github.com/danaw', figma: '@dana-designs' }),
  profile(IDS.marcus, 'marcus', 'Marcus Lindqvist', 'Frontend developer, Berlin', 100, ['React', 'TypeScript', 'Tailwind', 'Figma'], { country: 'DE', timezone: 'Europe/Berlin', github: 'github.com/marcusl', figma: '@marcus.l', bio: 'Frontend dev who cares about accessible interfaces.', past_projects: [{ id: 'pp2', user_id: IDS.marcus, name: 'Habit board', role: 'Frontend', year: '2025', summary: 'Kanban for habits', tech: ['React'] }] }),
  profile(IDS.leo, 'leo', 'Leo Tran', 'Backend engineer', 340, ['Node', 'Postgres', 'Supabase'], { country: 'CA', timezone: 'America/Toronto' }),
  profile(IDS.ana, 'ana', 'Ana Souza', 'ML engineer', 160, ['Python', 'PyTorch'], { country: 'BR', timezone: 'America/Sao_Paulo' }),
];

const W = (id: string, title: string, week: number, doneIn = false, assignee: string | null = null, pos = 0) =>
  ({ id, project_id: IDS.sw, title, target: `Week ${week}`, done: shipped || (launch && id !== 'c10') || doneIn, position: pos, phase: `Week ${week}`, target_on: ymd(-9 + Math.round(30 * week / 4)), depends_on: null, assignee_id: assignee });
const checklist = [
  W('c1', 'Architecture setup', 1, true, IDS.leo, 0), W('c2', 'Auth', 1, true, IDS.leo, 1), W('c3', 'Wireframes', 1, true, IDS.marcus, 2),
  W('c4', 'Core API endpoints', 2, false, IDS.leo, 3), W('c5', 'Key UI views', 2, false, IDS.marcus, 4),
  W('c6', 'End-to-end system integration', 3, false, null, 5), W('c7', 'Polish', 3, false, null, 6),
  W('c8', 'Staging deployment', 4, false, null, 7), W('c9', 'QA', 4, false, null, 8), W('c10', 'Public launch', 4, false, null, 9),
];

const members = [
  { project_id: IDS.sw, user_id: IDS.dana, role_title: 'Founder', joined_at: ago(25) },
  { project_id: IDS.sw, user_id: IDS.leo, role_title: 'Backend Engineer', joined_at: ago(15) },
  { project_id: IDS.sw, user_id: IDS.marcus, role_title: 'Frontend Developer', joined_at: ago(10) },
  ...(live ? [{ project_id: IDS.sw, user_id: IDS.ana, role_title: 'ML Engineer', joined_at: ago(10) }] : []),
];

const projects = [{
  id: IDS.sw, owner_id: IDS.dana, name: 'StudyMate', tagline: 'An AI study assistant that turns lecture notes into adaptive quizzes.',
  description: 'Students waste hours rewriting notes into flashcards. StudyMate turns lecture notes into adaptive quizzes: upload notes, get questions, see what you actually know. We keep it focused: no accounts for teachers, no social features.',
  category: 'AI / ML', stage: 'building', tech_stack: ['React Native', 'TypeScript', 'Supabase', 'Python'], weekly_hours: 8, experience: 'Intermediate',
  github_url: 'https://github.com/danaw/studymate', demo_url: launch || shipped ? 'https://studymate.app' : null, figma_url: step === 'prestart' ? null : 'https://figma.com/file/studymate', discord_url: 'https://discord.gg/studymate',
  mvp_in: 'Upload notes, get a quiz, track scores per topic', mvp_out: 'Teacher accounts, social features, a web app',
  sprint_ends_on: ymd(shipped ? -1 : launch ? 3 : live ? 21 : 30), sprint_started_at: started ? ago(launch || shipped ? 27 : 9) : null,
  shipped_at: shipped ? ago(1) : null, shipped_note: shipped ? 'StudyMate turns lecture notes into adaptive quizzes for university students. 40 testers in beta.' : null, lifecycle_override: null,
  last_activity_at: ago(0, 2), created_at: ago(25), last_progress_at: ago(1), lifecycle: 'active', is_remote: true, accepts_international: true,
  communication: 'Discord', languages: ['English'], country: 'US', recruiting: true, cover_url: null, screenshots: [],
  project_members: members,
  project_roles: [
    { id: 'r-fe', project_id: IDS.sw, title: 'Frontend Developer', description: 'Build the quiz and review screens in React Native.', skills: ['React', 'TypeScript', 'Figma'], hours_per_week: 6, filled: live || step === 'accepted', work_mode: 'remote' },
    { id: 'r-be', project_id: IDS.sw, title: 'Backend Engineer', description: 'Supabase schema, policies and the quiz API.', skills: ['Postgres', 'Supabase'], hours_per_week: 5, filled: true, work_mode: 'remote' },
    { id: 'r-ml', project_id: IDS.sw, title: 'ML Engineer', description: 'Question generation from notes.', skills: ['Python', 'PyTorch'], hours_per_week: 6, filled: live, work_mode: 'remote' },
  ],
  project_updates: [
    { id: 'u1', project_id: IDS.sw, author_id: IDS.leo, title: '', body: 'Schema and row-level security merged. Quiz API next.', created_at: ago(2), kind: 'progress', is_announcement: false },
  ],
  milestones: started ? checklist : [],
}];

// More projects from other founders, so Discover and Home have something to rank in the web/desktop gallery.
const extra = (n: number, owner: string, name: string, tagline: string, category: string, stage: string, stack: string[], roles: [string, string[]][], hours = 6, extraFields: Record<string, unknown> = {}) => {
  const id = `p-x${n}`;
  return {
    id, owner_id: owner, name, tagline, description: tagline, category, stage, tech_stack: stack, weekly_hours: hours, experience: 'Intermediate',
    github_url: null, demo_url: null, figma_url: null, discord_url: null, mvp_in: '', mvp_out: '', sprint_ends_on: null, sprint_started_at: null,
    shipped_at: null, shipped_note: null, lifecycle_override: null, last_activity_at: ago(n % 4), created_at: ago(10 + n), last_progress_at: ago(n % 5),
    lifecycle: 'active', is_remote: true, accepts_international: true, communication: 'Discord', languages: ['English'], country: 'US', recruiting: true,
    cover_url: null, screenshots: [], project_members: [{ project_id: id, user_id: owner, role_title: 'Founder', joined_at: ago(10 + n) }],
    project_roles: roles.map(([title, skills], i) => ({ id: `${id}-r${i}`, project_id: id, title, description: '', skills, hours_per_week: hours, filled: false, work_mode: 'remote' })),
    project_updates: [], milestones: [], ...extraFields,
  };
};
const more = [
  extra(1, IDS.marcus, 'Lecture Lens', 'Turn recorded lectures into searchable, timestamped notes.', 'Education', 'building', ['React', 'TypeScript', 'Supabase', 'Whisper', 'Postgres'], [['Backend Engineer', ['Postgres', 'Supabase']], ['ML Engineer', ['Python']]]),
  extra(2, IDS.leo, 'Splitwise for flats', 'Shared bills, chores and a house fund for student flats.', 'Fintech', 'idea', ['React Native', 'TypeScript', 'Postgres'], [['Mobile Developer', ['React Native', 'TypeScript']], ['Designer', ['Figma']]], 5),
  extra(3, IDS.ana, 'Pollen Watch', 'Hyperlocal pollen forecasts from open sensor data.', 'Climate', 'building', ['Python', 'FastAPI', 'React'], [['Data Engineer', ['Python']], ['Frontend Developer', ['React', 'TypeScript']]], 8),
  extra(4, IDS.marcus, 'Commit Coach', 'A GitHub app that reviews your first open-source pull requests kindly.', 'Developer Tools', 'building', ['TypeScript', 'Node', 'GitHub API'], [['Backend Engineer', ['Node', 'TypeScript']]], 6),
  extra(5, IDS.leo, 'Gym Buddy', 'Match with a training partner at your campus gym.', 'Health', 'idea', ['Flutter', 'Firebase'], [['Mobile Developer', ['Flutter']]], 4),
  extra(6, IDS.ana, 'Tiny Arcade', 'A weekly one-button game jam you can play in the browser.', 'Games', 'live', ['TypeScript', 'Phaser'], [['Game Developer', ['TypeScript']]], 5, { shipped_at: ago(12), recruiting: false }),
];
const hwApp = null;
const app = { id: 'a-marcus', project_id: IDS.sw, role_id: 'r-fe', applicant_id: IDS.marcus, message: '', status: 'pending', created_at: ago(0, 20), highlighted_skills: ['React', 'TypeScript', 'Figma'], highlighted_work: [{ name: 'Habit board', role: 'Frontend', summary: 'Kanban for habits' }], stage: 'reviewing',
  week1_proposal: 'The quiz screen: render questions from the API one at a time, with a progress bar and a score summary at the end.', stake_agreed_hours: 6 };
const app2 = { id: 'a-ana', project_id: IDS.sw, role_id: 'r-ml', applicant_id: IDS.ana, message: '', status: 'pending', created_at: ago(1, 4), highlighted_skills: ['Python'], highlighted_work: [], stage: 'applied',
  week1_proposal: 'A script that turns a page of notes into five multiple-choice questions with a small open model.', stake_agreed_hours: 6 };

const notifications = [
  { id: 'n1', user_id: IDS.marcus, type: 'application_accepted', actor_id: IDS.dana, project_id: IDS.sw, application_id: 'a-marcus', update_id: null, detail: null, read_at: null, created_at: ago(0, 1) },
  { id: 'n2', user_id: IDS.marcus, type: 'pulse_due', actor_id: null, project_id: IDS.sw, application_id: null, update_id: null, detail: null, read_at: null, created_at: ago(0, 3) },
  { id: 'n3', user_id: IDS.dana, type: 'pulse_flagged', actor_id: IDS.ana, project_id: IDS.sw, application_id: null, update_id: null, detail: null, read_at: null, created_at: ago(0, 3) },
  { id: 'n4', user_id: IDS.dana, type: 'application_received', actor_id: IDS.marcus, project_id: IDS.sw, application_id: 'a-marcus', update_id: null, detail: null, read_at: null, created_at: ago(0, 20) },
];

const row = (user: string, role: string, owner: boolean, health: string, streak: number, last: any) => ({ user_id: user, role_title: role, is_owner: owner, joined_at: ago(20), last_checkin_at: last?.at ?? null, last_status: last?.status ?? null, last_proof_url: last?.url ?? null, last_summary: last?.summary ?? null, missed_streak: streak, checked_in_now: !!last?.now, health });
const pulseRows = [
  row(IDS.dana, 'Founder', true, 'active', 0, { at: ago(2), status: 'completed', url: 'https://github.com/danaw/studymate/pull/14', summary: 'Wired the quiz API into the app shell', now: true }),
  row(IDS.leo, 'Backend Engineer', false, 'active', 0, { at: ago(1), status: 'blocked', summary: 'Need the OpenAI key to test question generation', now: true }),
  row(IDS.marcus, 'Frontend Developer', false, 'warning', 1, { at: ago(9), status: 'completed', url: 'https://figma.com/file/studymate?node-id=12', summary: 'Finished wireframes for the quiz flow' }),
  row(IDS.ana, 'ML Engineer', false, 'flagged', 2, null),
];

const T = (id: string, title: string, status: string, who: string | null, ms: string, due: number | null, blocked = false, reason = '') =>
  ({ id, project_id: IDS.sw, title, description: '', status, assignee_id: who, due_on: due == null ? null : ymd(due), created_by: IDS.dana, created_at: ago(14), priority: 'normal', blocked, blocked_reason: reason, milestone_id: ms, status_changed_at: ago(2), completed_at: status === 'done' ? ago(3) : null });
const demoTasks = started ? [
  T('t1', 'Schema and row-level security', 'done', IDS.leo, 'c1', -4), T('t2', 'Magic-link sign-in', 'done', IDS.leo, 'c2', -3),
  T('t3', 'Quiz screen layout', 'done', IDS.marcus, 'c3', -5), T('t4', 'Question API endpoint', 'review', IDS.leo, 'c4', 2),
  T('t5', 'Score summary view', 'doing', IDS.marcus, 'c5', 3), T('t6', 'Prompt for question generation', 'doing', IDS.ana, 'c6', 5),
  T('t7', 'Load-test generation', 'doing', IDS.ana, 'c6', 6, true, 'Needs the model key to run'), T('t8', 'Empty state for first quiz', 'todo', IDS.marcus, 'c5', 4), T('t9', 'Notes upload', 'todo', IDS.dana, 'c4', 7),
] : [];
export const TABLES: Record<string, any[]> = {
  profiles, projects: [...projects, ...more], applications: step === 'browse' ? [] : [app, app2], notifications, tasks: demoTasks, messages: [], project_briefs: [], project_resources: [], project_setup_steps: [], setup_progress: [], sprints: [],
  project_files: [], direct_messages: [
    { id: 'dm1', sender_id: IDS.marcus, recipient_id: IDS.dana, body: 'Hey! Saw StudyMate. Is the frontend role still open?', created_at: ago(0, 5), read_at: ago(0, 4), client_id: null },
    { id: 'dm2', sender_id: IDS.dana, recipient_id: IDS.marcus, body: 'It is. Send an application with a first-week plan and I’ll look today.', created_at: ago(0, 4), read_at: null, client_id: null },
    { id: 'dm3', sender_id: IDS.leo, recipient_id: IDS.dana, body: 'Pushed the quiz API. Can you review PR #14?', created_at: ago(0, 1), read_at: null, client_id: null },
  ], saved_projects: [], user_blocks: [], badges: shipped ? [
    { id: 'b1', user_id: IDS.marcus, project_id: IDS.sw, project_name: 'StudyMate', kind: 'builder_30', awarded_at: ago(1) },
    { id: 'b2', user_id: IDS.leo, project_id: IDS.sw, project_name: 'StudyMate', kind: 'builder_30', awarded_at: ago(1) },
    { id: 'b3', user_id: IDS.dana, project_id: IDS.sw, project_name: 'StudyMate', kind: 'builder_30', awarded_at: ago(1) },
  ] : [], contributions: [
    ...(started ? [
      { id: 'p-dana', user_id: IDS.dana, project_id: IDS.sw, project_name: 'StudyMate', role_title: 'Founder', joined_at: ago(25), left_at: null, ended_reason: null, updates_count: 1, shipped, sprints_completed: 0, tasks_done: 0, checkins_count: 3, summary: 'Product, integration and the launch' },
      { id: 'p-leo', user_id: IDS.leo, project_id: IDS.sw, project_name: 'StudyMate', role_title: 'Backend Engineer', joined_at: ago(15), left_at: null, ended_reason: null, updates_count: 2, shipped, sprints_completed: 0, tasks_done: 0, checkins_count: 3, summary: 'Schema, row-level security and the quiz API' },
      { id: 'p-marcus', user_id: IDS.marcus, project_id: IDS.sw, project_name: 'StudyMate', role_title: 'Frontend Developer', joined_at: ago(10), left_at: null, ended_reason: null, updates_count: 0, shipped, sprints_completed: 0, tasks_done: 0, checkins_count: 2, summary: 'Built the quiz screen and the score summary' },
      { id: 'p-ana', user_id: IDS.ana, project_id: IDS.sw, project_name: 'StudyMate', role_title: 'ML Engineer', joined_at: ago(10), left_at: null, ended_reason: null, updates_count: 0, shipped, sprints_completed: 0, tasks_done: 0, checkins_count: 0, summary: '' },
    ] : []),
    { id: 'k1', user_id: IDS.marcus, project_id: null, project_name: 'Habit board', role_title: 'Frontend', joined_at: ago(200), left_at: null, ended_reason: null, updates_count: 4, shipped: true, sprints_completed: 1, tasks_done: 0, checkins_count: 4, summary: '' },
    { id: 'k2', user_id: IDS.marcus, project_id: null, project_name: 'Notes app', role_title: 'Frontend', joined_at: ago(300), left_at: ago(250), ended_reason: 'left', updates_count: 0, shipped: false, sprints_completed: 0, tasks_done: 0, checkins_count: 0, summary: '' },
    { id: 'k3', user_id: IDS.marcus, project_id: null, project_name: 'Budget tracker', role_title: 'Designer', joined_at: ago(150), left_at: null, ended_reason: null, updates_count: 3, shipped: true, sprints_completed: 1, tasks_done: 0, checkins_count: 3, summary: '' },
  ], vouches: [], contribution_confirmations: [], ownership_claims: [], application_notes: [], past_projects: [], reports: [],
};
export const RPC: Record<string, (a: any) => any> = {
  my_conversations: () => [
    { other_id: IDS.leo, last_body: 'Pushed the quiz API. Can you review PR #14?', last_at: ago(0, 1), last_from_me: false, unread: 1, can_reply: true },
    { other_id: IDS.marcus, last_body: 'It is. Send an application with a first-week plan and I’ll look today.', last_at: ago(0, 4), last_from_me: true, unread: 0, can_reply: true },
  ],
  can_message: () => true,
  mark_conversation_read: () => 0,
  roadmap_progress: () => [],
  project_pulse: () => [{ tasks_done_30d: 0, tasks_open: 0, tasks_overdue: 0, tasks_blocked: 0, last_task_done_at: null, members_total: 4, members_active_14d: 3 }],
  pulse_status: () => pulseRows,
  ship_preview: () => [
    { user_id: IDS.dana, role_title: 'Founder', is_owner: true, checkins: 3, missed_streak: 0, summary: 'Product, integration and the launch', built: ['Public launch'], badge_eligible: true },
    { user_id: IDS.leo, role_title: 'Backend Engineer', is_owner: false, checkins: 3, missed_streak: 0, summary: 'Schema, row-level security and the quiz API', built: ['Architecture setup', 'Auth'], badge_eligible: true },
    { user_id: IDS.marcus, role_title: 'Frontend Developer', is_owner: false, checkins: 2, missed_streak: 0, summary: '', built: ['Wireframes', 'Key UI views'], badge_eligible: true },
    { user_id: IDS.ana, role_title: 'ML Engineer', is_owner: false, checkins: 0, missed_streak: 2, summary: '', built: [], badge_eligible: false },
  ],
};
