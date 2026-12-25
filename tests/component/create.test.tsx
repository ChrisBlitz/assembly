import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Create from '@/app/(tabs)/create';
import { TEMPLATES } from '@/lib/templates';
import { STUDIO_DRAFT_VERSION, studioDraftKey } from '@/components/project-form/studioDraft';
import { store, action } from './helpers';

const ai = TEMPLATES.find((t) => t.id === 'ai-app')!;
const KEY = studioDraftKey('me');

beforeEach(async () => {
  jest.clearAllMocks();
  // These tests are about the manual form, which the chooser opens with ?manual=1 ("Start from scratch").
  jest.spyOn(require('expo-router'), 'useLocalSearchParams').mockReturnValue({ manual: '1' });
  await AsyncStorage.clear();
  store().me = { id: 'me', name: 'Sam Lee', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], country: 'India', hue: 100, onboarded: true };
  action('createProject').mockResolvedValue({ id: 'new1', name: 'Doc Bot', roleCount: 3, milestoneCount: 5 });
});

const next = async () => fireEvent.press(screen.getByText(/^Continue/));
const title = async (t: string) => fireEvent.changeText(screen.getByPlaceholderText('e.g. AI Study Assistant'), t);
/** Stage 2 (Vision): the V1 scope fields. */
const fillVision = async () => {
  // The problem-and-solution box starts empty (a template never writes it), so the person types their own.
  await fireEvent.changeText(screen.getByLabelText('The problem and your solution, required'), 'Students lose hours reformatting notes by hand before every exam; this turns uploaded notes into a short quiz they can take the same evening.');
  await fireEvent.changeText(screen.getByLabelText('In V1, required'), 'Upload notes, get a quiz');
  await fireEvent.changeText(screen.getByLabelText('Out of scope, required'), 'Mobile app, payments');
};
const pickTemplate = async (name: string) => { await fireEvent.press(screen.getByText(name)); };
const toVision = async (name = 'Doc Bot') => { await title(name); await next(); };
const sprint = async () => fireEvent.press(screen.getByLabelText('Show the project plan'));
const toTeam = async () => { await toVision(); await fillVision(); await next(); await next(); };   // the vision, then your first sprint, then the team
const chat = async () => fireEvent.press(screen.getByText('Discord'));   // how the team communicates is required
const addTech = async (t = 'React') => { await fireEvent.changeText(screen.getByLabelText('Add a technology'), t); await fireEvent(screen.getByLabelText('Add a technology'), 'submitEditing'); };
const toLaunch = async () => { await toTeam(); await next(); await chat(); await next(); };
const published = () => action('createProject').mock.calls[0][0];
const stored = async () => { const raw = await AsyncStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; };
const validDraft = (o: any = {}) => ({
  v: STUDIO_DRAFT_VERSION, at: Date.now() - 60_000, step: 0, maxStep: 0, title: 'Saved Idea', pitch: 'A pitch that is long enough', category: 'Software', description: '', mvpIn: '', mvpOut: '', sprintDays: 30,
  links: { github: '', figma: '', discord: '' }, stage: 'idea', roles: [], roleInfo: {}, collab: { isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: null },
  roadmapWeeks: 8, drafts: [], roadmapTouched: false, tech: [], projHours: 8, level: 'Any', templateId: null, ...o,
});

describe('Stage 1 — the idea', () => {
  test('templates are optional and quiet: one row, labelled optional; the idea needs a name, a pitch and a category', async () => {
    await render(<Create />);
    expect(screen.getByText('Start with the idea')).toBeTruthy(); expect(screen.getByLabelText('Start from a template')).toBeTruthy(); expect(screen.getAllByText('optional').length).toBeGreaterThan(0);
    await title('Hand Built'); await next();
    expect(screen.getByText('Choose a category.')).toBeTruthy(); expect(screen.getByText(/Say what it is in one line/)).toBeTruthy();
  });
  test('an empty name is explained, and limits are enforced as you type', async () => {
    await render(<Create />); await next(); expect(screen.getByText('Give your project a name.')).toBeTruthy();
    expect(screen.getByLabelText('One-line pitch').props.maxLength).toBe(140); expect(screen.getByPlaceholderText('e.g. AI Study Assistant').props.maxLength).toBe(60);
  });
  test('a category is chosen from visible options, and technologies can be added and removed', async () => {
    await render(<Create />);
    await fireEvent.press(screen.getByText('Health')); await fireEvent.changeText(screen.getByLabelText('Add a technology'), 'Rust'); await fireEvent(screen.getByLabelText('Add a technology'), 'submitEditing');
    expect(screen.getByText('Rust')).toBeTruthy(); await fireEvent.press(screen.getByLabelText('Remove Rust')); expect(screen.queryByText('Rust')).toBeNull();
  });
  test('picking a template fills category and roles but NEVER the problem-and-solution box — that stays empty for the person to write', async () => {
    await render(<Create />); await pickTemplate('AI-powered app');
    expect(screen.getAllByText('AI-powered app').length).toBeGreaterThan(0); expect(screen.getAllByText('AI / ML').length).toBeGreaterThan(0);
    await title('Doc Bot'); await next(); expect(screen.queryByDisplayValue(ai.description)).toBeNull(); expect(screen.getByLabelText('The problem and your solution, required').props.value).toBe('');
    await fillVision(); await next(); await next(); for (const r of ai.roles) expect(screen.getAllByText(r.title).length).toBeGreaterThan(0);   // all three seats are pre-filled
  });
  test('a template never overwrites a description the person already wrote', async () => {
    const mine = 'This is my own long description of what I am building.';
    await render(<Create />); await title('Mine'); await fireEvent.press(screen.getByText('Software')); await fireEvent.changeText(screen.getByLabelText('One-line pitch'), 'A long enough pitch for the studio'); await addTech();
    await next(); await fireEvent.changeText(screen.getByLabelText('The problem and your solution, required'), mine); await fireEvent.press(screen.getAllByLabelText('Back')[0]);
    await pickTemplate('Mobile app'); await next();
    expect(screen.getByDisplayValue(mine)).toBeTruthy(); expect(screen.queryByDisplayValue(TEMPLATES.find((t) => t.id === 'mobile-app')!.description)).toBeNull();
  });
  test('removing the template returns to a clean custom project (its seats go with it)', async () => {
    await render(<Create />); await pickTemplate('Full-stack web app'); await fireEvent.press(screen.getByText('Blank')); await addTech();
    await toTeam(); await next(); expect(screen.getByText('Pick at least one role you need.')).toBeTruthy();
  });
});

describe('real answers are required, not optional extras', () => {
  test('the idea needs a pitch of real length and at least one technology', async () => {
    await render(<Create />); await title('Short'); await fireEvent.press(screen.getByText('Software')); await fireEvent.changeText(screen.getByLabelText('One-line pitch'), 'A short pitch.'); await next();
    expect(screen.getByText(/at least 30 characters\), so people understand it at a glance/)).toBeTruthy(); expect(screen.getByText(/Add at least one technology/)).toBeTruthy();
    expect(screen.getByText('Technologies and tags *')).toBeTruthy();   // marked required; only the cover (and tool links) stay optional
  });
  test('the vision needs a real problem statement and real scope, not a few characters', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision();
    await fireEvent.changeText(screen.getByLabelText('The problem and your solution, required'), 'It is a thing that does stuff for people.'); await fireEvent.changeText(screen.getByLabelText('In V1, required'), 'login'); await fireEvent.changeText(screen.getByLabelText('Out of scope, required'), 'more'); await next();
    expect(screen.getByText(/Describe the problem and how you’ll solve it.*at least 60 characters/)).toBeTruthy(); expect(screen.getByText(/List what is in V1 \(at least 15 characters\)/)).toBeTruthy(); expect(screen.getByText(/at least 10 characters\)/)).toBeTruthy();
  });
  test('every seat needs skills and a description of what the person will do', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await fillVision(); await next(); await next();
    await fireEvent.press(screen.getByLabelText(/^Seat 1:/)); await fireEvent.changeText(screen.getByLabelText('Responsibilities'), 'Builds it'); await next();
    expect(screen.getByText(/Say what the .* will do \(at least 20 characters\)/)).toBeTruthy(); expect(screen.getByText('What will this person do? *')).toBeTruthy(); expect(screen.getByText('Skills needed *')).toBeTruthy();
  });
  test('collaboration needs a way to communicate, and an on-site project needs a country', async () => {
    store().me = { ...store().me, country: undefined } as any;
    await render(<Create />); await pickTemplate('AI-powered app'); await toTeam(); await next(); await next();
    expect(screen.getByText('Choose how the team will communicate.')).toBeTruthy(); expect(action('createProject')).not.toHaveBeenCalled();
    await chat(); await fireEvent.press(screen.getByText('On-site')); await next(); expect(screen.getByText('Choose a country, since this project meets in person.')).toBeTruthy();
  });
});

describe('Stage 2 — the vision and the project plan', () => {
  test('the blueprint is required: problem, what is in V1 and what is out of scope', async () => {
    await render(<Create />); await title('X Y'); await fireEvent.press(screen.getByText('Software')); await fireEvent.changeText(screen.getByLabelText('One-line pitch'), 'A long enough pitch for the studio'); await addTech(); await next();
    await next(); for (const m of [/Describe the problem and how you’ll solve it/, /List what is in V1/, /List what is out of scope/]) expect(screen.getByText(m)).toBeTruthy();
  });
  test('the stage has two parts, the vision then the project plan: Continue and Back move between them before leaving the stage', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await fillVision();
    expect(screen.queryByText('Your phases')).toBeNull(); await next(); expect(screen.getByText('Your phases')).toBeTruthy();
    await fireEvent.press(screen.getByText('Back')); expect(screen.queryByText('Your phases')).toBeNull(); expect(screen.getByText('Shape the vision')).toBeTruthy();
  });
  test('a problem over 300 words is refused with its word count', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision();
    await fireEvent.changeText(screen.getByLabelText('The problem and your solution, required'), Array.from({ length: 320 }, (_, i) => 'w' + i).join(' '));
    expect(screen.getByText('320 of 300 words')).toBeTruthy(); await next(); expect(screen.getByText('That’s 320 words. The limit is 300.')).toBeTruthy();
  });
  test('the project plan is one list of phases; there is no separate phase length to set', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await sprint();
    expect(screen.getByText('Your phases')).toBeTruthy(); expect(screen.queryByText('Proposed phase length')).toBeNull(); expect(screen.queryByText('30 days')).toBeNull();
  });
  test('the roadmap is suggested from the description, labelled as a suggestion, with starter tasks and a timeline', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await sprint();
    expect(screen.getByText(/Suggested by Assembly for a AI product/)).toBeTruthy(); expect(screen.getByText(/nothing here is fixed/)).toBeTruthy();
    expect(screen.getByDisplayValue('Problem & Data')).toBeTruthy(); expect(screen.getByDisplayValue('Build a baseline model or prompt')).toBeTruthy(); expect(screen.getByLabelText(/phases over 8 weeks/)).toBeTruthy();
  });
  test('the founder edits, reorders, removes and adds phases and tasks before publishing; what they approve is what is posted', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await fillVision(); await next();
    await fireEvent.changeText(screen.getByLabelText('Phase 1 title'), 'Research');
    await fireEvent.press(screen.getByLabelText('Move phase 2 up'));
    await fireEvent.press(screen.getByLabelText('Remove phase 4'));
    // Tapping a task edits it (it does not vanish); only its X removes it.
    await fireEvent.changeText(screen.getByDisplayValue('Build a baseline model or prompt'), 'Build a baseline prompt');
    expect(screen.getByDisplayValue('Build a baseline prompt')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Remove task: Build a baseline prompt'));
    expect(screen.queryByDisplayValue('Build a baseline prompt')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Add a task to phase 1'), 'Pick the model provider'); await fireEvent.press(screen.getByLabelText('Add task to phase 1'));
    await fireEvent.press(screen.getByLabelText('Add a phase')); await fireEvent.changeText(screen.getByLabelText('Phase 4 title'), 'Demo day');
    await next(); await next(); await chat(); await next(); await fireEvent.press(screen.getByText(/^Launch /));
    await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1));
    const ms = published().milestones;
    expect(ms.map((m: any) => m.title)).toEqual(['Model & Core Development', 'Research', 'Product & Integration', 'Demo day']);
    expect(ms[0].tasks).not.toContain('Build a baseline model or prompt'); expect(ms[0].tasks).toContain('Pick the model provider');
  });
  test('a roadmap needs at least one phase, and every phase a title', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await fillVision(); await next();
    await fireEvent.changeText(screen.getByLabelText('Phase 2 title'), '  '); await next();
    expect(screen.getByText('Every phase needs a title.')).toBeTruthy(); expect(action('createProject')).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText('Remove phase 1'));
    await next(); expect(screen.getByText('Add at least one phase.')).toBeTruthy();
  });
  test('the timeline can be longer than a phase; it is worked in phases of up to 30 days and the phases are re-spread', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toVision(); await fillVision(); await next();
    for (let i = 0; i < 4; i++) await fireEvent.press(screen.getAllByLabelText('Increase')[0]);
    expect(screen.getByText(/How long the whole plan takes/)).toBeTruthy();
    await next(); await next(); await chat(); await next(); await fireEvent.press(screen.getByText(/^Launch /));
    await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1));
    const p = published(); expect(p.roadmapWeeks).toBe(12); expect(p.milestones[p.milestones.length - 1].endWeek).toBe(12);
  });
});

describe('Stage 3 — build the team', () => {
  test('seats are added, edited and removed as cards; the team overview and the live preview follow', async () => {
    await render(<Create />); await title('Study Bot'); await addTech(); await fireEvent.press(screen.getByText('Software')); await fireEvent.changeText(screen.getByLabelText('One-line pitch'), 'A calm study companion for busy students');
    await next(); await fillVision(); await fireEvent.changeText(screen.getByLabelText('The problem and your solution, required'), 'Students forget most of what they read within a week, so we gently remind them at the right time.'); await next(); await next();
    expect(screen.getByText('Just you so far')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Add Frontend Developer'));
    expect(screen.getByText('Editing Frontend Developer')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. React, Figma'), 'React, TypeScript');
    await fireEvent.changeText(screen.getByLabelText('Responsibilities'), 'Builds the screens and keeps them fast'); await fireEvent.press(screen.getByLabelText('Increase'));
    await fireEvent.press(screen.getByLabelText('Add Backend Developer'));
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. React, Figma'), 'Supabase');
    expect(screen.getByText('You and 2 teammates wanted')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Remove seat Backend Developer')); expect(screen.getByText('You and 1 teammate wanted')).toBeTruthy(); expect(screen.queryByLabelText(/^Seat \d: Backend Developer/)).toBeNull();
    await fireEvent.press(screen.getByLabelText(/^Seat 1: Frontend Developer, 6 hours a week/)); await next(); await chat(); await next();
    await fireEvent.press(screen.getByText(/^Launch /)); await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1));
    expect(published().roles).toEqual([{ title: 'Frontend Developer', description: 'Builds the screens and keeps them fast', skills: ['React', 'TypeScript'], hoursPerWeek: 6, workMode: 'remote' }]);
  });
  test('a project can have at most 4 roles, and every role needs a tech tag', async () => {
    await render(<Create />); await pickTemplate('Full-stack web app'); await toVision(); await fillVision(); await next(); await next();
    const chosen = new Set(TEMPLATES.find((t) => t.id === 'web-saas')!.roles.map((r) => r.title));
    const presets = ['Frontend Developer', 'Backend Developer', 'Mobile Developer', 'ML Engineer', 'Product Designer'].filter((r) => !chosen.has(r));
    for (const r of presets.slice(0, 4 - chosen.size)) await fireEvent.press(screen.getByLabelText(`Add ${r}`));
    expect(screen.queryByText('A project can have up to 4 roles.')).toBeNull();
    await fireEvent.press(screen.getByLabelText(`Add ${presets[4 - chosen.size]}`)); expect(screen.getByText('A project can have up to 4 roles.')).toBeTruthy();
    await next(); expect(screen.getByText(/Add at least one tech tag to/)).toBeTruthy();   // the seats we added have no skills yet
  });
});

describe('Stage 4 — collaboration', () => {
  test('working style, who can join, level and hours are chosen from visible options and published as before', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toTeam(); await next();
    expect(screen.getByText('How you will work together')).toBeTruthy();
    await fireEvent.press(screen.getByText('On-site')); await fireEvent(screen.getByLabelText('International applicants welcome'), 'valueChange', false); await fireEvent.press(screen.getByText('Beginner friendly')); await fireEvent.press(screen.getByLabelText('Increase')); await chat();
    await next(); await fireEvent.press(screen.getByText(/^Launch /)); await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1));
    expect(published()).toEqual(expect.objectContaining({ isRemote: false, acceptsInternational: false, experience: 'Beginner', weeklyHours: ai.weeklyHours + 1, country: 'India' }));
  });
});

describe('Stage 5 — launch', () => {
  test('publishing from a template saves the roles, tech, level and hours, and the roadmap the founder approved', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toLaunch();
    expect(screen.getByText('Ready to launch')).toBeTruthy(); expect(screen.getByText('Intermediate')).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Launch /));
    await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1));
    const p = published();
    expect(p).toEqual(expect.objectContaining({ name: 'Doc Bot', category: 'AI / ML', techStack: ai.techStack, weeklyHours: ai.weeklyHours, experience: 'Intermediate', mvpIn: 'Upload notes, get a quiz', mvpOut: 'Mobile app, payments' }));
    expect(p.roles.map((r: any) => r.title)).toEqual(ai.roles.map((r) => r.title)); expect(p.roles[0]).toEqual(expect.objectContaining({ hoursPerWeek: 6, skills: ['Python', 'PyTorch'] }));
    expect(p.roadmapWeeks).toBe(8); expect(p.milestones[0]).toEqual(expect.objectContaining({ title: 'Problem & Data', startWeek: 1, done: false })); expect(p.milestones[p.milestones.length - 1].endWeek).toBe(8);
    await waitFor(() => expect(screen.getByText('Doc Bot is live')).toBeTruthy());
  });
  test('a technology removed on review is NOT published', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toLaunch();
    await fireEvent.press(screen.getByText('PyTorch')); await fireEvent.press(screen.getByText(/^Launch /));
    await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1)); expect(published().techStack).not.toContain('PyTorch'); expect(published().techStack).toContain('Python');
  });
  test('any section can be edited from the review without starting over, then you return straight to the review', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toLaunch();
    await fireEvent.press(screen.getAllByLabelText('Edit Idea')[0]); expect(screen.getByDisplayValue('Doc Bot')).toBeTruthy();
    await title('Doc Bot Pro'); await fireEvent.press(screen.getByText('Back to review')); expect(screen.getByText('Ready to launch')).toBeTruthy(); expect(screen.getByText('Doc Bot Pro')).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Launch /)); await waitFor(() => expect(action('createProject')).toHaveBeenCalledTimes(1)); expect(published().name).toBe('Doc Bot Pro');
  });
  test('a failed publish shows the reason, keeps the form, and keeps the draft', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); action('createProject').mockRejectedValueOnce(new Error('Can’t reach the server. Check your connection and try again.'));
    await render(<Create />); await pickTemplate('Open-source tool'); await toLaunch();
    await fireEvent.press(screen.getByText(/^Launch /));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Couldn’t publish', expect.stringMatching(/reach the server/))); expect(screen.getByText(/^Launch /)).toBeTruthy();
    await waitFor(async () => expect(await stored()).not.toBeNull(), { timeout: 3000 }); alert.mockRestore();
  });
  test('an incomplete draft can never publish: it is sent back to the stage that is missing something', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(validDraft({ step: 4, maxStep: 4, pitch: 'A pitch that is definitely long enough', tech: ['React'], roles: ['Frontend Developer'], roleInfo: { 'Frontend Developer': { hours: 5, description: 'Builds the screens', skills: 'React' } } })));
    await render(<Create />); await waitFor(() => expect(screen.getByText(/^Launch /)).toBeTruthy());
    await fireEvent.press(screen.getByText(/^Launch /));
    expect(action('createProject')).not.toHaveBeenCalled(); await waitFor(() => expect(screen.getByText('List what is in V1.')).toBeTruthy());
  });
});

describe('the live preview', () => {
  test('on a phone it is a toggle, and it shows the listing as it is being built', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await title('Doc Bot');
    expect(screen.queryByLabelText('Live preview of your project listing')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Show preview'));
    expect(screen.getByLabelText('Live preview of your project listing')).toBeTruthy(); expect(screen.getAllByText('Doc Bot').length).toBeGreaterThan(0); expect(screen.getByText('Recruiting · 3 open roles')).toBeTruthy(); expect(screen.getByText('Backend Developer')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Hide preview')); expect(screen.queryByLabelText('Live preview of your project listing')).toBeNull();
  });
});

describe('the browser layout', () => {
  test('Studio fills the page, and "View live preview" opens a large preview that can be closed', async () => {
    const layout = require('@/lib/layout'); const spy = jest.spyOn(layout, 'useShell').mockReturnValue({ desktop: true, wide: true, sidebar: 300, content: 1200, roomy: true });
    await render(<Create />); await title('Doc Bot'); await fireEvent.press(screen.getByText('AI / ML'));
    expect(screen.queryByLabelText('Live preview of your project listing')).toBeNull();   // no permanent side panel
    await fireEvent.press(screen.getByText('View live preview'));
    expect(screen.getByLabelText('Live preview of your project listing')).toBeTruthy(); expect(screen.getAllByText('Doc Bot').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByText('Close preview')); await waitFor(() => expect(screen.queryByLabelText('Live preview of your project listing')).toBeNull());
    spy.mockRestore();
  });
});

describe('drafts kept on this device', () => {
  test('progress is saved automatically, and the screen says so', async () => {
    await render(<Create />); expect(screen.getByText('Your progress saves automatically on this device')).toBeTruthy();
    await title('Saved Idea'); await waitFor(async () => expect((await stored())?.title).toBe('Saved Idea'), { timeout: 3000 });
    await waitFor(() => expect(screen.getByText(/Draft saved locally/)).toBeTruthy());
  });
  test('an unfinished project is restored when the person returns, with its stage and template', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(validDraft({ step: 1, maxStep: 1, templateId: 'ai-app', description: 'Restored problem text that is long enough' })));
    await render(<Create />);
    await waitFor(() => expect(screen.getByDisplayValue('Restored problem text that is long enough')).toBeTruthy()); expect(screen.getByText(/We restored your unfinished project/)).toBeTruthy(); expect(screen.getByText('Shape the vision')).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText('Back')[0]); expect(screen.getByDisplayValue('Saved Idea')).toBeTruthy();
  });
  test('a draft saved earlier with a template\'s wording in the problem box comes back with that box empty (the person writes their own)', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(validDraft({ step: 1, maxStep: 1, templateId: 'ai-app', description: TEMPLATES.find((t) => t.id === 'ai-app')!.description })));
    await render(<Create />);
    await waitFor(() => expect(screen.getByText('Shape the vision')).toBeTruthy()); expect(screen.getByLabelText('The problem and your solution, required').props.value).toBe('');
    expect(screen.queryByDisplayValue(TEMPLATES.find((t) => t.id === 'ai-app')!.description)).toBeNull();
  });
  test('a damaged or outdated draft is dropped without a crash, and the form starts clean', async () => {
    await AsyncStorage.setItem(KEY, '{not json'); await render(<Create />);
    await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull(), { timeout: 3000 }); expect(screen.getByText('Start with the idea')).toBeTruthy(); expect(screen.queryByText(/We restored/)).toBeNull();
    await AsyncStorage.setItem(KEY, JSON.stringify(validDraft({ v: 0 }))); await render(<Create />);
    await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull(), { timeout: 3000 });
  });
  test('a draft belongs to one account: someone else on the same device never sees it', async () => {
    await AsyncStorage.setItem(studioDraftKey('someone-else'), JSON.stringify(validDraft({ title: 'Secret Idea' })));
    await render(<Create />); await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByDisplayValue('Secret Idea')).toBeNull(); expect(await AsyncStorage.getItem(studioDraftKey('someone-else'))).not.toBeNull();   // untouched
  });
  test('the draft can be discarded: after confirming, the form is empty and nothing is kept', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await AsyncStorage.setItem(KEY, JSON.stringify(validDraft())); await render(<Create />);
    await waitFor(() => expect(screen.getByDisplayValue('Saved Idea')).toBeTruthy()); await fireEvent.press(screen.getByLabelText('Discard draft'));
    expect(alert).toHaveBeenCalledWith('Discard this draft?', expect.any(String), expect.any(Array)); expect(screen.getByDisplayValue('Saved Idea')).toBeTruthy();   // asking is not discarding
    const confirm = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Discard draft'); await React.act(async () => { confirm.onPress(); });
    expect(screen.queryByDisplayValue('Saved Idea')).toBeNull(); await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull(), { timeout: 3000 }); alert.mockRestore();
  });
  test('the draft is cleared only after the project is published', async () => {
    await render(<Create />); await pickTemplate('AI-powered app'); await toLaunch();
    await waitFor(async () => expect(await stored()).not.toBeNull(), { timeout: 3000 });   // saved while unpublished
    await fireEvent.press(screen.getByText(/^Launch /)); await waitFor(() => expect(screen.getByText('Doc Bot is live')).toBeTruthy());
    await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull()); await new Promise((r) => setTimeout(r, 800)); expect(await AsyncStorage.getItem(KEY)).toBeNull();   // and not written back
  });
});

describe('Create Project first offers Copilot or the manual form', () => {
  test('without ?manual=1 it shows both choices; "Start from scratch" opens the form, "Create with Copilot" opens the guided page', async () => {
    (require('expo-router').useLocalSearchParams as jest.Mock).mockReturnValue({});
    await render(<Create />);
    await waitFor(() => expect(screen.getByText('Create a project')).toBeTruthy());
    expect(screen.getByText('Recommended')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Create with Copilot').slice(-1)[0]);
    expect(require('expo-router').router.push).toHaveBeenCalledWith('/create-copilot');
    await fireEvent.press(screen.getAllByText('Start from scratch').slice(-1)[0]);
    await waitFor(() => expect(screen.getByLabelText('Project name, required')).toBeTruthy());
  });
  test('an unfinished manual draft skips the choice and goes straight back to the form', async () => {
    (require('expo-router').useLocalSearchParams as jest.Mock).mockReturnValue({});
    await AsyncStorage.setItem(KEY, JSON.stringify({ v: STUDIO_DRAFT_VERSION, at: Date.now(), step: 0, maxStep: 0, title: 'Half done', pitch: '', category: null, description: '', mvpIn: '', mvpOut: '', sprintDays: 14, links: { github: '', figma: '', discord: '' }, stage: 'idea', roles: [], roleInfo: {}, collab: { isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: null }, roadmapWeeks: 8, drafts: [], roadmapTouched: false, tech: [], projHours: 8, level: 'Any', templateId: null }));
    await render(<Create />);
    await waitFor(() => expect(screen.getByDisplayValue('Half done')).toBeTruthy());
    expect(screen.queryByText('Recommended')).toBeNull();
  });
});
