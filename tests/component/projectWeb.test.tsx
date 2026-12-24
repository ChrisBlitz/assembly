// The website's project page (ProjectWeb.web.tsx): the match card, header, roles, team and health. Rendered with fake data; the real page is not involved.
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ProjectWeb } from '@/components/ProjectWeb.web';
import { ago, project, role, store, renderWithQuery } from './helpers';

const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: '', skills: ['React'], interests: ['Embedded'], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 200, timezone: 'Europe/London', ...o });
const base = (over: any = {}) => {
  const s = store();
  s.me = person('me', 'Sam Lee'); s.users = [s.me, person('owner', 'Priya Nair', { skills: ['Rust'] })];
  const p = project({ id: 'p1', name: 'Kiln', tagline: 'Zero-config previews', techStack: ['Rust', 'Docker', 'Kubernetes', 'TypeScript'], team: [{ userId: 'owner', role: 'founder · Infra', joinedAt: ago(40) }], roles: [role({ id: 'r1', title: 'CLI engineer (Rust)', skills: ['Rust'] }), role({ id: 'r2', title: 'Frontend engineer', skills: ['React'] })], ...over.project });
  s.projects = [p]; s.applications = [];
  return { project: p, owner: s.users[1], users: s.users, me: s.me, isOwner: false, isMember: false, dormant: false, closed: false, applyable: p.roles, myLive: [], similar: [], updates: [], vouchState: () => null,
    onVouch: jest.fn(), onManage: jest.fn(), onMenu: jest.fn(), onShare: jest.fn(), onPost: jest.fn(), onApply: jest.fn(), onWorkspace: jest.fn(), renderReplies: () => null, ...over.props };
};
const mount = async (o: any = {}) => { const props = base(o); await renderWithQuery(<ProjectWeb {...(props as any)} />); return props; };

describe('project page (website)', () => {
  test('the match card shows each factor as a label, a bar and ONE percentage, with a legend', async () => {
    await mount();
    expect(screen.getByText('Why it fits you')).toBeTruthy();
    expect(screen.getByText('Role skills')).toBeTruthy();
    expect(screen.getAllByText(/^\d{1,3}%$/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/^[\d.]+ \/ [\d.]+$/)).toBeNull();
    expect(screen.getByLabelText('How is this score worked out?')).toBeTruthy();
  });
  test('the sidebar has no "How you\'d fit" list and no explanation paragraph, only the factor bars', async () => {
    await mount();
    expect(screen.queryByText(/How you.d fit/)).toBeNull();
    expect(screen.queryByText(/Based on profile details only/)).toBeNull();
    expect(screen.queryByText(/You have every skill/)).toBeNull();
    expect(screen.getByText('Role skills')).toBeTruthy();
  });
  test('the sidebar has the one primary Apply, with the 48-hour note; roles have their own outline Apply buttons', async () => {
    const props = await mount();
    fireEvent.press(screen.getByText(/^Apply for /));
    expect(props.onApply).toHaveBeenCalled();
    expect(screen.getByText(/expire 48 hours/)).toBeTruthy();
    expect(screen.getByLabelText('Apply for CLI engineer (Rust)')).toBeTruthy();
    expect(screen.getByLabelText('Apply for Frontend engineer')).toBeTruthy();
  });
  test('the founder line says "Founder" once, and the metadata is plain text', async () => {
    await mount();
    expect(screen.queryByText(/Founder, founder/i)).toBeNull();
    expect(screen.getByText('Founder · Infra')).toBeTruthy();
    expect(screen.getByText(/Founder Priya Nair · Team of 1/)).toBeTruthy();
  });
  test('the tech stack is shown as separate badges', async () => {
    await mount();
    for (const t of ['Rust', 'Docker', 'Kubernetes', 'TypeScript']) expect(screen.getAllByText(t).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Built with Rust, Docker, Kubernetes, TypeScript')).toBeTruthy();
  });
  test('a role you already applied to shows its state instead of a second Apply', async () => {
    await mount({ props: { myLive: [{ id: 'a1', roleId: 'r1', status: 'pending', applicantId: 'me' }] } });
    expect(screen.getByText('Applied')).toBeTruthy();
    expect(screen.queryByLabelText('Apply for CLI engineer (Rust)')).toBeNull();
  });
  test('team members get no match card, just their workspace button', async () => {
    await mount({ props: { isMember: true } });
    expect(screen.queryByText('Why it fits you')).toBeNull();
    expect(screen.getByText('Open workspace')).toBeTruthy();
  });
  test('the at-a-glance strip is worked out from the project: open seats, hours asked, team size', async () => {
    await mount({ project: { roles: [role({ id: 'r1', title: 'CLI engineer (Rust)', skills: ['Rust'], hoursPerWeek: 5 }), role({ id: 'r2', title: 'Frontend engineer', skills: ['React'], hoursPerWeek: 8 }), role({ id: 'r3', title: 'Filled', filled: true })] } });
    expect(screen.getByLabelText('Kiln at a glance')).toBeTruthy();
    expect(screen.getByText('5–8')).toBeTruthy();                       // hours asked: the range across OPEN seats only
    expect(screen.getByText('CLI engineer (Rust), Frontend engineer')).toBeTruthy();
    expect(screen.getByText('Not started')).toBeTruthy();               // no sprint has started
  });
  test('open seats show the hours asked as the lead number, and a skill you have is marked', async () => {
    await mount();
    expect(screen.getAllByText('HOURS / WEEK').length).toBe(2);
    expect(screen.getAllByText('1 open').length).toBe(2);
    expect(screen.getByText('✓ React')).toBeTruthy();                    // the viewer knows React
  });
  test('roadmap steps say their status in words, not only colour', async () => {
    await mount({ project: { milestones: [{ id: 'm1', title: 'CLI v1', done: true, target: 'Jan 2026', position: 1 }, { id: 'm2', title: 'Plugin API', done: false, target: 'Feb 2027', position: 2 }, { id: 'm3', title: 'Self-hosted', done: false, target: 'May 2027', position: 3 }] } });
    expect(screen.getByLabelText(/Milestone 1: CLI v1\. Done/)).toBeTruthy();
    expect(screen.getByLabelText(/Milestone 3: Self-hosted\. Planned/)).toBeTruthy();
    expect(screen.getByText('1 of 3 milestones done')).toBeTruthy();
  });
  test('sections are numbered headings in order', async () => {
    await mount();
    expect(screen.getByText('01')).toBeTruthy();
    expect(screen.getByText('04')).toBeTruthy();                        // no roadmap or scope here: Pitch 01, Open seats 02, Team 03, Updates 04
    expect(screen.getAllByText('Open seats').length).toBeGreaterThanOrEqual(2); // the strip and the heading
    expect(screen.getAllByText('Team').length).toBeGreaterThanOrEqual(2);
  });
});
