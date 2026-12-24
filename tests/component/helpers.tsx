import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';

export const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
export const role = (o: any = {}) => ({ id: 'r1', title: 'Frontend Developer', description: '', skills: ['React'], hoursPerWeek: 6, filled: false, workMode: 'remote', ...o });
export const project = (o: any = {}) => ({
  id: 'p1', name: 'Pulse Ring', tagline: 'A ring that tracks recovery', description: 'desc', category: 'Embedded', stage: 'building', techStack: ['C++'], weeklyHours: 8, experience: 'Intermediate',
  ownerId: 'owner', team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(40) }], roles: [role()], milestones: [], updates: [], lifecycle: 'active', recruiting: true,
  lastActivityAt: ago(1), lastProgressAt: ago(1), createdAt: ago(60), isRemote: true, acceptsInternational: true, communication: 'Discord', languages: ['English'], screenshots: [], ...o,
});
export const store = () => require('@/lib/store').__state;
/** Render with a fresh query client (retries off) so data hooks behave predictably. */
export const renderWithQuery = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};
export const action = (name: string): jest.Mock => require('@/lib/store').actions[name];
export const safety = () => require('@/lib/safety');
export const blockedIds = (ids: string[]) => { safety().__state.ids = ids; };
