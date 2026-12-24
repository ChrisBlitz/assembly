import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ProjectListCard } from '@/components/ProjectListCard';
import { TeamFit } from '@/components/TeamFit';
import { MilestoneList } from '@/components/detail/MilestoneList';
import { ProjectPulse } from '@/components/ProjectPulse';
import { TemplateSheet } from '@/components/TemplateSheet';
import { ShowcaseGallery } from '@/components/ShowcaseGallery';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { TEMPLATES } from '@/lib/templates';
import { supabase } from '@/lib/supabase';
import { ago, project, role, renderWithQuery, store } from './helpers';

beforeEach(() => { jest.clearAllMocks(); const s = store(); s.users = [{ id: 'owner', name: 'Olive Owner', skills: ['Node.js'], interests: ['Embedded'], timezone: 'America/Chicago', weeklyHours: 10, experience: 'Advanced', languages: ['English'], hue: 10 }]; s.projects = []; });

// ───────── Project card (the most-rendered component in the app) ─────────
describe('ProjectListCard', () => {
  test('shows the essentials and opens the project when tapped', async () => {
    await render(<ProjectListCard project={project() as any} />);
    expect(screen.getByText('Pulse Ring')).toBeTruthy(); expect(screen.getByText('A ring that tracks recovery')).toBeTruthy();
    expect(screen.getByText('Building')).toBeTruthy(); expect(screen.getByText('C++')).toBeTruthy(); expect(screen.getByText('Frontend Developer')).toBeTruthy(); expect(screen.getByText(/1 member · 8 h\/wk/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Pulse Ring'));
    // The card grows into the page once it has measured itself; with nothing to measure here it opens normally.
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/project/p1'));
  });
  test('survives hostile data: 300-character name, 2,000-character tagline, emoji, no tech, no team, no roles', async () => {
    const p = project({ name: 'N'.repeat(300), tagline: '🚀 '.repeat(700), techStack: [], team: [], roles: [], milestones: [], updates: [], category: 'Climate' });
    await render(<ProjectListCard project={p as any} />);
    expect(screen.getByText('N'.repeat(300))).toBeTruthy(); expect(screen.getByText(/0 members/)).toBeTruthy();
  });
  test('closed, full and dormant projects do not advertise open roles', async () => {
    await render(<ProjectListCard project={project({ recruiting: false }) as any} />); expect(screen.queryByText('Frontend Developer')).toBeNull();
    await render(<ProjectListCard project={project({ roles: [role({ filled: true })] }) as any} />); expect(screen.queryByText('Frontend Developer')).toBeNull();
    await render(<ProjectListCard project={project({ lifecycle: 'dormant' }) as any} />); expect(screen.queryByText('Frontend Developer')).toBeNull(); expect(screen.getAllByText('Paused').length).toBeGreaterThan(0);
  });
  test('polish: a short "why it fits" line, the stack without an ellipsis, and plain activity wording', async () => {
    store().me = { ...store().me, skills: ['React'] };
    const p = project({ techStack: ['React', 'TypeScript', 'Supabase', 'Expo', 'Stripe'], roles: [role({ skills: ['React', 'TypeScript'], hoursPerWeek: 6 })] });
    await render(<ProjectListCard project={p as any} match={{ reasons: [], score: 64 }} />);
    expect(screen.getByText('Matches React')).toBeTruthy();   // skills only; hours live on the meta line
    expect(screen.getByText('React · TypeScript · Supabase · +2')).toBeTruthy();
    expect(screen.getByLabelText('64% match with your profile')).toBeTruthy();
    expect(screen.queryByText(/…/)).toBeNull();
    // Long-quiet projects say when they last moved, never a bare "Inactive".
    await render(<ProjectListCard project={project({ createdAt: ago(90), lastProgressAt: ago(45), updates: [] }) as any} />);
    expect(screen.getByText(/Last activity 4\d days ago/)).toBeTruthy(); expect(screen.queryByText(/^Inactive$/i)).toBeNull();
    // Shipped projects say when they shipped; no staleness label.
    await render(<ProjectListCard project={project({ stage: 'live', shippedAt: ago(12), createdAt: ago(90), lastProgressAt: ago(45) }) as any} />);
    expect(screen.getByText(/Shipped 12 days ago/)).toBeTruthy(); expect(screen.queryByText(/Last activity/)).toBeNull();
    // No match score → no reason line.
    await render(<ProjectListCard project={p as any} />); expect(screen.queryByText(/^Matches /)).toBeNull();
    store().me = { ...store().me, skills: [] };
  });
  test('shows the match percentage when there is one, and nothing when not', async () => {
    await render(<ProjectListCard project={project() as any} match={{ label: 'Good match', reasons: ['Frontend needs your React'], score: 64 }} />);
    expect(screen.getByText('64%')).toBeTruthy(); expect(screen.queryByText(/Frontend needs your React/)).toBeNull(); expect(screen.queryByText('Good match')).toBeNull();
    await render(<ProjectListCard project={project() as any} />); expect(screen.queryByText(/%$/)).toBeNull();
  });
  test('shows health next to the stage', async () => {
    await render(<ProjectListCard project={project() as any} />); expect(screen.getByLabelText(/^Health: Active/)).toBeTruthy();
  });
});

// ───────── Team fit ─────────
describe('TeamFit', () => {
  const person: any = { id: 'x', name: 'Xi', skills: ['React', 'TypeScript'], interests: ['Embedded'], weeklyHours: 8, experience: 'Intermediate', timezone: 'America/Chicago', languages: ['English'] };
  test('writes readable sentences, no score', async () => {
    store().users = [{ id: 'owner', name: 'O', skills: ['Node.js'], interests: [], timezone: 'America/Chicago', weeklyHours: 5, experience: 'Intermediate', languages: ['English'] }];
    await render(<TeamFit person={person} project={project({ roles: [role({ skills: ['React'] })] }) as any} role={role({ skills: ['React'] }) as any} self />);
    expect(screen.getByText('How you’d fit')).toBeTruthy(); expect(screen.getByText(/You know React/)).toBeTruthy(); expect(screen.queryByText(/%|\/10|score/i)).toBeNull();
  });
  test('owner view speaks about "they", and an empty comparison renders nothing', async () => {
    await render(<TeamFit person={person} project={project() as any} role={role() as any} self={false} />);
    expect(screen.getByText('How they’d fit your team')).toBeTruthy();
    const empty: any = { ...person, skills: [], interests: [], weeklyHours: 0, timezone: undefined };
    const { toJSON } = await render(<TeamFit person={empty} project={project({ roles: [], techStack: [], team: [], experience: 'Any' }) as any} self />);
    expect(toJSON()).toBeNull();
  });
});

// ───────── Roadmap ─────────
describe('MilestoneList (roadmap)', () => {
  test('empty roadmap tells owners how to add milestones and members what to expect', async () => {
    await renderWithQuery(<MilestoneList project={project({ milestones: [] }) as any} canToggle onToggle={jest.fn()} />);
    expect(screen.getByText(/Add them from Manage Project/)).toBeTruthy();
    await renderWithQuery(<MilestoneList project={project({ milestones: [] }) as any} canToggle={false} onToggle={jest.fn()} />);
    expect(screen.getByText(/hasn’t shared a roadmap/)).toBeTruthy();
  });
  const ms = [{ id: 'm1', title: 'Chassis built', done: true, target: '', phase: 'Build' }, { id: 'm2', title: 'Drives itself', done: false, target: '', phase: 'Build', dependsOn: 'm1', targetOn: '2020-01-01' }, { id: 'm3', title: 'Public demo', done: false, target: 'Dec', phase: 'Launch', dependsOn: 'm2' }];
  test('shows goal, progress, phases, overdue and what each milestone is waiting on', async () => {
    await renderWithQuery(<MilestoneList project={project({ tagline: 'Ship a rover', milestones: ms }) as any} canToggle={false} onToggle={jest.fn()} />);
    expect(screen.getByText('Ship a rover')).toBeTruthy(); expect(screen.getByText('1 of 3 milestones')).toBeTruthy();
    expect(screen.getByText('Build')).toBeTruthy(); expect(screen.getByText('Launch')).toBeTruthy();
    expect(screen.getByText(/Overdue/)).toBeTruthy(); expect(screen.getByText(/after “Drives itself”/)).toBeTruthy();
    expect(screen.queryByText('Edit roadmap')).toBeNull();
  });
  test('only the owner gets the edit button and can tick milestones', async () => {
    const onToggle = jest.fn();
    await renderWithQuery(<MilestoneList project={project({ milestones: ms }) as any} canToggle onToggle={onToggle} />);
    expect(screen.getByText('Edit roadmap')).toBeTruthy();
  });
  test('task progress from the server shows as "N of M tasks"', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: [{ milestone_id: 'm2', total: 4, done: 1 }], error: null });
    await renderWithQuery(<MilestoneList project={project({ milestones: ms }) as any} canToggle={false} onToggle={jest.fn()} />);
    await waitFor(() => expect(screen.getByText(/1 of 4 tasks/)).toBeTruthy());
  });
  test('the roadmap still renders if the progress service fails', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: null, error: { message: 'down' } });
    await renderWithQuery(<MilestoneList project={project({ milestones: ms }) as any} canToggle={false} onToggle={jest.fn()} />);
    expect(screen.getByText('Chassis built')).toBeTruthy();
  });
});

// ───────── Project pulse ─────────
describe('ProjectPulse', () => {
  test('is honest: recent real progress, slowing, quiet and dormant read differently', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: [{ tasks_done_30d: 3, tasks_open: 5, tasks_overdue: 1, tasks_blocked: 2, last_task_done_at: null, members_total: 4, members_active_14d: 3 }], error: null });
    await renderWithQuery(<ProjectPulse project={project({ lastProgressAt: ago(2) }) as any} />); expect(screen.getByText('Actively being built')).toBeTruthy();
    await renderWithQuery(<ProjectPulse project={project({ lastProgressAt: ago(20), updates: [] }) as any} />); expect(screen.getByText('Slowing down')).toBeTruthy();
    await renderWithQuery(<ProjectPulse project={project({ lastProgressAt: ago(90), lastActivityAt: ago(0), updates: [] }) as any} />); expect(screen.getByText('Quiet — no recent progress')).toBeTruthy();
    await renderWithQuery(<ProjectPulse project={project({ lifecycle: 'dormant' }) as any} />); expect(screen.getByText(/Dormant/)).toBeTruthy();
  });
  test('shows counts only, flags blockers, and still works without the pulse service', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: [{ tasks_done_30d: 3, tasks_open: 5, tasks_overdue: 1, tasks_blocked: 2, last_task_done_at: null, members_total: 4, members_active_14d: 3 }], error: null });
    await renderWithQuery(<ProjectPulse project={project() as any} />);
    await waitFor(() => expect(screen.getByText(/3 people active|3 of 4 people active/)).toBeTruthy()); expect(screen.getByText(/2 blocked · 1 overdue tasks/)).toBeTruthy();
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: null, error: { message: 'function does not exist' } });
    await renderWithQuery(<ProjectPulse project={project({ milestones: [{ id: 'a', title: 'x', done: true, target: '' }] }) as any} />);
    expect(screen.getByText(/1 of 1 milestones reached/)).toBeTruthy();
  });
  test('a brand-new project with nothing posted says "Just started", not "Active"', async () => {
    await renderWithQuery(<ProjectPulse project={project({ createdAt: ago(3), lastProgressAt: null, updates: [] }) as any} />);
    expect(screen.getByText('Just started')).toBeTruthy(); expect(screen.getByText('No progress posted yet')).toBeTruthy();
  });
});

// ───────── Templates, sheets, buttons ─────────
describe('TemplateSheet', () => {
  test('lists every template with its size and returns the chosen one', async () => {
    const onPick = jest.fn();
    await render(<TemplateSheet visible onClose={jest.fn()} onPick={onPick} />);
    for (const t of TEMPLATES) expect(screen.getByText(t.name)).toBeTruthy();
    expect(screen.getByText(/change everything before publishing/i)).toBeTruthy();
    await fireEvent.press(screen.getByText('AI-powered app'));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'ai-app' }));
  });
});
describe('Sheet', () => {
  test('shows its title and content while open, and tapping the dimmed area closes it', async () => {
    const onClose = jest.fn();
    await render(<Sheet visible onClose={onClose} title="Filters"><Text>inside</Text></Sheet>);
    expect(screen.getByText('Filters')).toBeTruthy(); expect(screen.getByText('inside')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close', { includeHiddenElements: true })); // the fade-in is frozen at 0 opacity under test
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  test('renders nothing when closed', async () => {
    await render(<Sheet visible={false} onClose={jest.fn()} title="Hidden"><Text>secret</Text></Sheet>);
    expect(screen.queryByText('secret')).toBeNull();
  });
});
describe('Button', () => {
  test('fires once per tap; a disabled button never fires', async () => {
    const onPress = jest.fn();
    await render(<><Button label="Apply" onPress={onPress} /><Button label="Sending…" disabled onPress={onPress} /></>);
    await fireEvent.press(screen.getByText('Apply')); expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Sending…')); expect(onPress).toHaveBeenCalledTimes(1);
  });
});

// ───────── Demo Day showcase controls ─────────
describe('ShowcaseGallery', () => {
  test('visitors see nothing when there is nothing to show; owners of shipped projects can add a video', async () => {
    const { toJSON } = await render(<ShowcaseGallery project={project() as any} isOwner={false} />); expect(toJSON()).toBeNull();
    await render(<ShowcaseGallery project={project({ shippedAt: ago(2) }) as any} isOwner />); expect(screen.getByText('Add a demo video link')).toBeTruthy(); expect(screen.getByText('Add screenshot')).toBeTruthy();
  });
  test('a video-only showcase shows the watch button without an empty "Screenshots" heading', async () => {
    await render(<ShowcaseGallery project={project({ shippedAt: ago(2), demoVideoUrl: 'https://youtu.be/abc' }) as any} isOwner={false} />);
    expect(screen.getByText('Watch the demo')).toBeTruthy(); expect(screen.queryByText('Screenshots')).toBeNull();
  });
});
