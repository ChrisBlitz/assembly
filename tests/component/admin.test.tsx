import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Admin from '@/app/admin';
import { renderWithQuery } from './helpers';

// The admin page: only admins see reports and the error log; the database also refuses everyone else (migration 031/048).
const mockMutate = jest.fn();
let mockAdmin = true;
jest.mock('@/lib/admin', () => ({
  useIsAdmin: () => ({ isAdmin: mockAdmin, isLoading: false }),
  useAdminReports: (status: string) => ({ isLoading: false, error: null, data: status === 'open'
    ? [{ id: 'r1', kind: 'project', targetId: 'p1', targetName: 'Spam Project', reason: 'Spam or scam', detail: 'Asks people to pay to join.', status: 'open', reporterId: null, createdAt: new Date().toISOString(), resolutionNote: null }]
    : [] }),
  useResolveReport: () => ({ mutate: mockMutate, isPending: false }),
  useAdminErrors: () => ({ isLoading: false, error: null, data: [{ message: 'TypeError: x is undefined', route: '/discover', release: null, occurrences: 3, people: 2, lastSeen: new Date().toISOString(), sampleStack: null }] }),
}));
beforeEach(() => { jest.clearAllMocks(); mockAdmin = true; });

test('someone who is not an admin sees "Not available" and no reports', async () => {
  mockAdmin = false;
  await renderWithQuery(<Admin />);
  expect(screen.getByText('Not available')).toBeTruthy();
  expect(screen.queryByText('Spam or scam')).toBeNull();
});
test('an admin sees open reports with what was reported, and can record a decision with a note', async () => {
  await renderWithQuery(<Admin />);
  expect(screen.getByText('Open reports 1')).toBeTruthy();
  expect(screen.getByText('Spam or scam')).toBeTruthy(); expect(screen.getByText('Spam Project')).toBeTruthy(); expect(screen.getByText('Asks people to pay to join.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Resolution note'), 'Removed the project.');
  await fireEvent.press(screen.getByText('Action taken'));
  await waitFor(() => expect(mockMutate).toHaveBeenCalledWith({ id: 'r1', status: 'actioned', note: 'Removed the project.' }, expect.anything()));
});
test('an admin can dismiss a report', async () => {
  await renderWithQuery(<Admin />);
  await fireEvent.press(screen.getByText('Dismiss'));
  await waitFor(() => expect(mockMutate).toHaveBeenCalledWith({ id: 'r1', status: 'dismissed', note: '' }, expect.anything()));
});
test('the error log groups errors with how often and for how many people', async () => {
  await renderWithQuery(<Admin />);
  await fireEvent.press(screen.getByText('Error log'));
  expect(screen.getByText('TypeError: x is undefined')).toBeTruthy();
  expect(screen.getByText(/3 times · 2 people · \/discover/)).toBeTruthy();
});
