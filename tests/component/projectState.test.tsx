import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProjectStateBanner } from '@/components/ProjectStateBanner';

const base: any = { id: 'p1', name: 'Test', ownerId: 'me', isDraft: false };
test('a draft shows its owner a Publish button', async () => {
  const onPublish = jest.fn();
  await render(<ProjectStateBanner project={{ ...base, isDraft: true }} isOwner onPublish={onPublish} onUnarchive={jest.fn()} />);
  expect(screen.getByText('Draft: only you can see this')).toBeTruthy();
  await fireEvent.press(screen.getByText('Publish project')); expect(onPublish).toHaveBeenCalled();
});
test('an archived project tells everyone, and only the owner can un-archive', async () => {
  const onUn = jest.fn();
  const { rerender } = await render(<ProjectStateBanner project={{ ...base, archivedAt: '2026-12-24' }} isOwner onPublish={jest.fn()} onUnarchive={onUn} />);
  await fireEvent.press(screen.getByText('Un-archive')); expect(onUn).toHaveBeenCalled();
  await rerender(<ProjectStateBanner project={{ ...base, archivedAt: '2026-12-24' }} isOwner={false} onPublish={jest.fn()} onUnarchive={onUn} />);
  expect(screen.getByText('Archived')).toBeTruthy(); expect(screen.queryByText('Un-archive')).toBeNull();
});
test('a normal project shows no banner', async () => {
  await render(<ProjectStateBanner project={base} isOwner onPublish={jest.fn()} onUnarchive={jest.fn()} />);
  expect(screen.queryByText(/Draft|Archived/)).toBeNull();
});
