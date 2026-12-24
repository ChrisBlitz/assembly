import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DiscoverEmpty } from '@/components/DiscoverEmpty.web';

const base = { searching: false, query: '', rescues: [], suggestions: [], onClear: jest.fn(), onRescue: jest.fn(), onSuggest: jest.fn() };

test('filtered empty state: one heading, one way to start over, no overlapping labels', async () => {
  await render(<DiscoverEmpty {...base} />);
  expect(screen.getByText('No seats match these filters')).toBeTruthy();
  expect(screen.queryByText('Closest options')).toBeNull();
  fireEvent.press(screen.getByText('Clear search and filters'));
  expect(base.onClear).toHaveBeenCalled();
});

test('it offers the closest options with how many seats each brings back', async () => {
  const onRescue = jest.fn();
  await render(<DiscoverEmpty {...base} onRescue={onRescue} rescues={[{ key: 'role', label: 'Frontend', n: 4 }, { key: 'time', label: 'Up to 5h / week', n: 1 }]} />);
  expect(screen.getByText('Closest options')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Remove Frontend · 4'));
  expect(onRescue).toHaveBeenCalledWith('role');
  expect(screen.getByLabelText('Remove Up to 5h / week · 1')).toBeTruthy();
});

test('a search with no results says what was searched for', async () => {
  await render(<DiscoverEmpty {...base} searching query="rustt" suggestions={['Rust', 'React']} />);
  expect(screen.getByText('Nothing found for “rustt”')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Rust'));
  expect(base.onSuggest).toHaveBeenCalledWith('Rust');
});
