import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { EmptyState } from '@/components/ui/EmptyState';
import { Inbox } from 'lucide-react-native';

test('EmptyState shows its text and calls the action when tapped', async () => {
  const onAction = jest.fn();
  await render(<EmptyState icon={Inbox} title="No applications" body="Nothing here yet" actionLabel="Browse projects" onAction={onAction} />);
  expect(screen.getByText('No applications')).toBeTruthy();
  await fireEvent.press(screen.getByText('Browse projects'));
  expect(onAction).toHaveBeenCalledTimes(1);
});
