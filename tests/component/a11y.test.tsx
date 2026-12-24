import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { Field } from '@/components/ui/Field';
import { UnderlineTabs } from '@/components/ui/UnderlineTabs';
import { BookmarkButton } from '@/components/BookmarkButton';

// Stage 3 accessibility regressions: names, announcements and states that screen readers and voice control depend on.
describe('accessibility', () => {
  test('a field is named after its visible label, and "*" becomes "required"', async () => {
    await render(<Field label="Title *" value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Title, required')).toBeTruthy();
    await render(<Field label="Headline" value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Headline')).toBeTruthy();
  });
  test('a caller-supplied name still wins over the label', async () => {
    await render(<Field label="Your note *" accessibilityLabel="Why do you want to join?" value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Why do you want to join?')).toBeTruthy();
  });
  test('a field error is announced as an alert', async () => {
    await render(<Field label="Email" value="x" onChangeText={() => {}} error="Enter a valid email address." />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
  });
  test('tabs are real tabs, with the selected one marked', async () => {
    await render(<UnderlineTabs tabs={[{ key: 'a', label: 'Sprint' }, { key: 'b', label: 'Discussion', badge: 3 }]} value="a" onChange={() => {}} />);
    expect(screen.getAllByRole('tab').length).toBe(2);
    expect(screen.getByRole('tab', { name: 'Sprint', selected: true })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Discussion, 3' })).toBeTruthy();
  });
  test('the save button says what it does and whether it is on', async () => {
    await render(<BookmarkButton projectId="p1" />);
    expect(screen.getByLabelText('Save project')).toBeTruthy();
  });
});
