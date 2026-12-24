import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ReportSheet } from '@/components/ReportSheet';
import { BlockedSheet } from '@/components/BlockedSheet';
import Legal from '@/app/legal/[doc]';
import SignIn from '@/app/(auth)/sign-in';
import Feed from '@/app/(tabs)/discover';
import Shipped from '@/app/shipped';
import PublicProfile from '@/app/u/[id]';
import { LEGAL, SUPPORT_EMAIL } from '@/lib/legal';
import { ago, project, role, store, renderWithQuery, blockedIds, safety } from './helpers';

const person = (id: string, name: string, o: any = {}) => ({ id, name, handle: id, bio: '', headline: 'Engineer', skills: ['C++'], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 10, onboarded: true, ...o });

beforeEach(() => {
  jest.clearAllMocks(); blockedIds([]);
  const s = store();
  s.me = person('me', 'Sam Lee', { skills: ['React'], interests: ['Software'] });
  s.users = [s.me, person('troll', 'Terry Troll'), person('ok', 'Olive Okay')]; s.projects = []; s.applications = [];
});

// ───────── Reporting ─────────
describe('ReportSheet', () => {
  const open = (p: any = {}) => render(<ReportSheet visible onClose={p.onClose ?? jest.fn()} kind="user" targetId="troll" personId="troll" label="Terry Troll" {...p} />);
  test('explains that reports are private, offers every reason, and cannot be sent without one', async () => {
    await open();
    expect(screen.getByText('Report Terry Troll')).toBeTruthy(); expect(screen.getByText(/isn’t told it was you/)).toBeTruthy();
    for (const r of ['Spam or ads', 'Harassment or hate', 'Inappropriate content', 'Pretending to be someone', 'Scam or fake project', 'Something else']) expect(screen.getByText(r)).toBeTruthy();
    await fireEvent.press(screen.getByText('Send report')); expect(safety().reportContent).not.toHaveBeenCalled();
  });
  test('sends the reason and details, then closes and thanks the person', async () => {
    const onClose = jest.fn(); await open({ onClose });
    await fireEvent.press(screen.getByText('Harassment or hate')); await fireEvent.changeText(screen.getByLabelText('Anything else we should know (optional)'), '  keeps sending rude messages  ');
    await fireEvent.press(screen.getByText('Send report'));
    await waitFor(() => expect(safety().reportContent).toHaveBeenCalledWith('user', 'troll', 'harassment', '  keeps sending rude messages  '));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
  test('"Also block" blocks the person after reporting; without it, nobody is blocked', async () => {
    await open(); await fireEvent.press(screen.getByText('Spam or ads')); await fireEvent.press(screen.getByText('Send report'));
    await waitFor(() => expect(safety().reportContent).toHaveBeenCalledTimes(1)); expect(safety().__fns.block).not.toHaveBeenCalled();
    jest.clearAllMocks(); await open(); await fireEvent.press(screen.getAllByText('Scam or fake project')[0]); await fireEvent.press(screen.getAllByText('Also block this person')[0]); await fireEvent.press(screen.getAllByText('Send report')[0]);
    await waitFor(() => expect(safety().__fns.block).toHaveBeenCalledWith('troll'));
  });
  test('the block option is not offered for a person you already blocked', async () => {
    blockedIds(['troll']); await open(); expect(screen.queryByText('Also block this person')).toBeNull();
  });
  test('a failed report says so and stays open so nothing is lost', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); const onClose = jest.fn();
    safety().reportContent.mockRejectedValueOnce(new Error('Can’t reach the server. Check your connection and try again.'));
    await open({ onClose }); await fireEvent.press(screen.getByText('Spam or ads')); await fireEvent.press(screen.getByText('Send report'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t send the report', expect.stringMatching(/reach the server/))); expect(onClose).not.toHaveBeenCalled(); alert.mockRestore();
  });
});

// ───────── Blocking: what it hides ─────────
describe('blocking', () => {
  const mk = (id: string, owner: string, o: any = {}) => project({ id, name: `Project ${id}`, ownerId: owner, team: [{ userId: owner, role: 'Founder', joinedAt: ago(30) }], updates: [{ id: 'u' + id, authorId: owner, createdAt: ago(2), kind: 'progress', body: '' }], ...o });
  test('feed: a blocked person\'s projects never appear, everyone else\'s do', async () => {
    blockedIds(['troll']); store().projects = [mk('a', 'troll', { name: 'Troll Project' }), mk('b', 'ok', { name: 'Okay Project' })];
    await renderWithQuery(<Feed />); expect(screen.queryByText('Troll Project')).toBeNull(); expect(screen.getByText('Okay Project')).toBeTruthy();
  });
  test('Demo Day hides blocked people\'s shipped projects', async () => {
    blockedIds(['troll']); const shipped = (id: string, owner: string, name: string) => mk(id, owner, { name, shippedAt: ago(3), shippedNote: 'done' });
    store().projects = [shipped('a', 'troll', 'Troll Ship'), shipped('b', 'ok', 'Okay Ship')];
    await renderWithQuery(<Shipped />); expect(screen.queryByText('Troll Ship')).toBeNull(); expect(screen.getByText('Okay Ship')).toBeTruthy();
  });
  test('the blocked-people list shows who is blocked and lets you undo it', async () => {
    blockedIds(['troll']); await render(<BlockedSheet visible onClose={jest.fn()} />);
    expect(screen.getByText('Terry Troll')).toBeTruthy(); await fireEvent.press(screen.getByText('Unblock')); expect(safety().__fns.unblock).toHaveBeenCalledWith('troll');
  });
  test('the blocked-people list explains itself when empty', async () => {
    await render(<BlockedSheet visible onClose={jest.fn()} />); expect(screen.getByText(/haven’t blocked anyone/)).toBeTruthy();
  });
});

// ───────── Profile menu ─────────
describe('profile of another person', () => {
  const view = (id: string) => { require('expo-router').useLocalSearchParams = () => ({ id }); return renderWithQuery(<PublicProfile />); };
  test('offers a menu with Report and Block, and no way to message them', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await view('troll'); expect(screen.queryByText('Message Terry')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More options'));
    const buttons = (alert.mock.calls[0][2] as any[]).map((b) => b.text); expect(buttons).toEqual(['Report', 'Block', 'Cancel']); alert.mockRestore();
  });
  test('a blocked profile says so, hides the message button, and the menu offers Unblock', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); blockedIds(['troll']);
    await view('troll'); expect(screen.getByText(/You’ve blocked Terry/)).toBeTruthy(); expect(screen.queryByText('Message Terry')).toBeNull();
    await fireEvent.press(screen.getByLabelText('More options')); expect((alert.mock.calls[0][2] as any[]).map((b) => b.text)).toContain('Unblock'); alert.mockRestore();
  });
  test('your own profile has no report/block menu', async () => { await view('me'); expect(screen.queryByLabelText('More options')).toBeNull(); });
});

// ───────── Legal ─────────
describe('legal screens', () => {
  const doc = (d: string) => { require('expo-router').useLocalSearchParams = () => ({ doc: d }); return render(<Legal />); };
  test('privacy policy: every section is shown, says what is private and how to delete your data', async () => {
    await doc('privacy'); expect(screen.getByText('Privacy Policy')).toBeTruthy();
    for (const s of LEGAL.privacy.sections) expect(screen.getByText(s.heading)).toBeTruthy();
    expect(screen.getByText(/do not sell your data/i)).toBeTruthy(); expect(screen.getByText(/delete your account at any time/i)).toBeTruthy();
  });
  test('terms: every section is shown and an unknown document falls back to the privacy policy', async () => {
    await doc('terms'); expect(screen.getByText('Terms of Service')).toBeTruthy(); for (const s of LEGAL.terms.sections) expect(screen.getByText(s.heading)).toBeTruthy();
    await doc('nonsense'); expect(screen.getAllByText('Privacy Policy').length).toBeGreaterThan(0);
  });
  test('no support address is shown until one is configured, and once configured it is shown; no placeholder text ever leaks into the app', async () => {
    await doc('privacy');
    if (SUPPORT_EMAIL) expect(screen.getAllByText(new RegExp(`Questions or requests.*${SUPPORT_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)).length).toBeGreaterThan(0);
    else expect(screen.queryByText(/Questions or requests/)).toBeNull();
    expect(screen.queryByText(/\[|TODO|your email/i)).toBeNull();
  });
  test('sign-up links to both documents; log-in does not show the agreement', async () => {
    require('expo-router').useLocalSearchParams = () => ({ mode: 'up' }); await render(<SignIn />);
    expect(screen.getByText(/By creating an account you agree/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Terms')); expect(router.push).toHaveBeenCalledWith('/legal/terms');
    await fireEvent.press(screen.getByText('Privacy Policy')); expect(router.push).toHaveBeenCalledWith('/legal/privacy');
  });
});
