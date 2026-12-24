import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FeedbackSheet } from '@/components/FeedbackSheet';
import { routeLabel } from '@/lib/feedback';
import { supabase } from '@/lib/supabase';

const insert = jest.fn();
beforeEach(() => { jest.clearAllMocks(); (supabase.from as jest.Mock).mockReturnValue({ insert }); insert.mockResolvedValue({ error: null }); });
const open = (onClose = jest.fn()) => render(<FeedbackSheet visible onClose={onClose} />);

describe('feedback', () => {
  test('offers every part of the journey, and cannot be sent without a topic and a real message', async () => {
    await open();
    for (const t of ['Getting started', 'Finding projects', 'Applying', 'Creating a project', 'Working with my team', 'Tasks and sprints', 'Messages', 'Why I stopped', 'Something missing', 'Something else']) expect(screen.getByText(t)).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Send feedback').slice(-1)[0]); expect(insert).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Your feedback'), 'too short');
    await fireEvent.press(screen.getByText('Applying')); await fireEvent.press(screen.getAllByText('Send feedback').slice(-1)[0]); expect(insert).not.toHaveBeenCalled();
  });

  test('sends the topic, how bad it was, the message, and consent to be contacted, then closes', async () => {
    const onClose = jest.fn(); await open(onClose);
    await fireEvent.press(screen.getByText('Applying')); await fireEvent.press(screen.getByText('It stopped me'));
    await fireEvent.changeText(screen.getByLabelText('Your feedback'), '  The Apply button did nothing on the second step.  ');
    await fireEvent.press(screen.getByText('You may email me about this')); await fireEvent.press(screen.getAllByText('Send feedback').slice(-1)[0]);
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][0]).toMatchObject({ category: 'applying', severity: 'blocked', message: 'The Apply button did nothing on the second step.', contact_ok: true });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  test('when the feedback table is not there yet, the person is told plainly and nothing is lost to a crash', async () => {
    insert.mockResolvedValue({ error: { code: 'PGRST205', message: 'Could not find the table \'public.feedback\' in the schema cache' } });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await open();
    await fireEvent.press(screen.getByText('Something missing')); await fireEvent.changeText(screen.getByLabelText('Your feedback'), 'I would like a way to save searches.');
    await fireEvent.press(screen.getAllByText('Send feedback').slice(-1)[0]);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(String(alert.mock.calls[0][0])).toMatch(/isn.t open yet/);
  });

  test('the page is recorded without ids, so the log says where without saying whose', () => {
    expect(routeLabel('/workspace/3f2a9c1e-1111-4222-8333-444455556666')).toBe('/workspace/:id');
    expect(routeLabel('/apply/12345?role=abc')).toBe('/apply/:id');
    expect(routeLabel('/discover')).toBe('/discover');
    expect(routeLabel('/sign-in')).toBe('/sign-in');
  });
});
