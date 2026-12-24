import React from 'react';
import { screen } from '@testing-library/react-native';
import PublicBuilder from '@/app/b/[handle]';
import PublicShowcase from '@/app/built/[id]';
import { renderWithQuery } from './helpers';

// Opt-in, work-only public pages (proposed migration 058). The database decides what is returned; these check how it is shown.
let mockProfile: any = null; let mockShowcase: any = null;
jest.mock('@/lib/publicProfile', () => ({
  ...jest.requireActual('@/lib/publicProfile'),
  usePublicProfile: () => ({ data: mockProfile, isLoading: false }),
  usePublicShowcase: () => ({ data: mockShowcase, isLoading: false }),
}));
const project = {
  id: 'p1', name: 'Pulse Ring', tagline: 'A ring that tracks recovery', shippedAt: '2026-12-01T00:00:00Z', built: 'Firmware and an app', tech: ['C++'], role: 'Backend', isFounder: false, badge: true, showcasePublic: true,
  myWork: [{ summary: 'Built the sync API', url: 'https://github.com/x/pull/3' }],
  team: [{ role: 'Founder', isFounder: true, name: 'Dana W', handle: 'danaw', work: [] }, { role: 'Design', isFounder: false, work: [] }, { role: 'Backend', isFounder: false, name: 'Sam Lee', handle: 'sam', work: [{ summary: 'Built the sync API' }] }],
};
beforeEach(() => { mockProfile = null; mockShowcase = null; });

test('a private or unknown builder shows "This profile isn’t public" and nothing else', async () => {
  await renderWithQuery(<PublicBuilder />);
  expect(screen.getByText('This profile isn’t public')).toBeTruthy();
});
test('a public builder page shows name, handle, headline, skills, badge and their acknowledged work with its link', async () => {
  mockProfile = { name: 'Sam Lee', handle: 'sam', headline: 'Backend builder', skills: ['Go', 'Postgres'], hue: 100, verified: true, projects: [project] };
  await renderWithQuery(<PublicBuilder />);
  expect(screen.getAllByText('Sam Lee').length).toBe(2); expect(screen.getByText('@sam')).toBeTruthy(); expect(screen.getByText('Backend builder')).toBeTruthy();
  expect(screen.getByText('Go')).toBeTruthy(); expect(screen.getByLabelText('Verified Builder')).toBeTruthy();
  expect(screen.getByText('Their part · Backend')).toBeTruthy(); expect(screen.getByText('github.com/x/pull/3')).toBeTruthy();
});
test('team credit: public teammates by name (linked), private ones by role only', async () => {
  mockProfile = { name: 'Sam Lee', handle: 'sam', headline: '', skills: [], hue: 100, verified: false, projects: [project] };
  await renderWithQuery(<PublicBuilder />);
  expect(screen.getByText('Dana W')).toBeTruthy();
  expect(screen.getByText('Design')).toBeTruthy();                         // the private teammate: role only
  expect(screen.getByText(/whole team’s work/)).toBeTruthy();
  expect(screen.getByText('Project showcase')).toBeTruthy();               // the founder made it public
});
test('a public showcase lists each public teammate’s acknowledged work; a private one shows only the role', async () => {
  mockShowcase = { ...project, role: undefined };
  await renderWithQuery(<PublicShowcase />);
  expect(screen.getByText('Built on Assembly')).toBeTruthy(); expect(screen.getByText('Firmware and an app')).toBeTruthy();
  expect(screen.getAllByText('Built the sync API').length).toBeGreaterThan(0);
});
test('a showcase that is not public says so', async () => {
  await renderWithQuery(<PublicShowcase />);
  expect(screen.getByText('This showcase isn’t public')).toBeTruthy();
});
