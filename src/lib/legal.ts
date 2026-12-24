/**
 * In-app privacy policy and terms, written in plain language to match what Assembly actually does.
 * DRAFT of 23 Dec 2026: every statement below was checked against the code or the Production database (see
 * docs/LEGAL_DRAFT_REVIEW_2026-12-23.md, which lists the evidence and what still needs a decision or a qualified reviewer).
 * Nothing here is legal advice and nothing claims legal compliance. Have a qualified person review it before launch.
 *
 * Before launch, fill in the two values below. While they are empty the pages show no operator name and no contact line
 * (rather than a placeholder), and `legalLaunchBlockers()` lists what is still missing.
 */
export const OPERATOR_NAME = 'Krish Parapoil';   // the individual who runs Assembly, as given by the owner on 24 Dec 2026
export const SUPPORT_EMAIL = 'support@assemblyapp.dev';   // CONFIRM: Porkbun forwarding exists, but inbound delivery has NOT been tested yet; test it before launch
export const LEGAL_UPDATED = 'December 2026';

/** What must be filled in before the pages can honestly go live. Empty means nothing is missing. */
export const legalLaunchBlockers = (): string[] => [
  ...(OPERATOR_NAME ? [] : ['OPERATOR_NAME: who runs Assembly']),
  ...(SUPPORT_EMAIL ? [] : ['SUPPORT_EMAIL: how people can contact you']),
];

export type LegalDoc = 'privacy' | 'terms';
export interface LegalSection { heading: string; body: string[] }

const WHO = OPERATOR_NAME ? `Assembly is run by ${OPERATOR_NAME}.` : 'Assembly is a small independent project, run by the people who publish this website.';

export const LEGAL: Record<LegalDoc, { title: string; intro: string; sections: LegalSection[] }> = {
  privacy: {
    title: 'Privacy Policy',
    intro: 'Assembly is a website that helps students and early engineers find teammates, build projects together and keep a record of what they shipped. This page explains what we keep, who can see it, and how to remove it.',
    sections: [
      { heading: 'Who runs Assembly', body: [
        WHO,
        ...(SUPPORT_EMAIL ? [`Questions or requests about your data: ${SUPPORT_EMAIL}`] : []),
      ] },
      { heading: 'What we collect', body: [
        'Your account: your name, email address and password (the password is stored by our sign-in provider, never in readable form).',
        'Your profile, only what you add: skills, interests, bio, headline, availability, country, time zone, languages, university, a photo, your GitHub username and past projects.',
        'What you do in the app: projects you create, applications you send, messages, tasks, files, updates, milestones, vouches, saved projects, and reports or blocks you make.',
        'If you sign in with Google or GitHub: the name, email address and account identifiers that provider shares with us (for GitHub, also your GitHub username). We never receive your Google or GitHub password.',
        'Feedback you send from Settings: the topic, how serious it is, your message, the page you were on (without ids), and whether we may contact you. Please do not put passwords or other people’s private details in a message.',
        'A few records of how you use the app, so we can see where people get stuck: that you finished onboarding, that you opened a project for the first time, and which projects were shown to you in Discover and which you opened (with their position and which ranking was used). They are tied to your account.',
        'Error reports: if the website hits an error while you are signed in, it sends us the error text, part of the technical trace, the page address (without anything after a “?”), your browser’s identifying text (its user agent) and your account id. We delete these after 30 days.',
        'On your device: the website keeps your sign-in session in your browser’s local storage so you stay signed in until you sign out.',
        'A push-notification token for your phone, only if you use a phone app and allow notifications.',
      ] },
      { heading: 'Who can see what', body: [
        'Visible to other signed-in people: your profile, your projects, your shipped work, your track record and vouches. The rest of Assembly is not visible to people who are not signed in, with two exceptions you choose and one about images. profile photos and project cover images have public web addresses, so anyone who has an image’s address can open it without signing in.',
        'Public builder profile (off unless you switch it on in Settings): anyone with the link, including search engines, can see your name, @handle, headline, skills, photo, Verified Builder badge, and the shipped projects you were on, with your role and the work your teammates acknowledged (and its link). It never shows the email address on your account, or your bio, university, degree, country, time zone, hours, applications or messages. Teammates who have not made their own profile public appear only by their role. Switch it off at any time and the page disappears; copies other services already made may take time to go.',
        'Public project showcase (off unless the founder of a shipped project switches it on): anyone can see what the team built, its links, the team’s roles, and the acknowledged work of members whose own profile is public.',
        'Private: direct messages (only you and the other person), team chat, tasks and files (only the team), an owner’s private notes about applicants (only that owner), and the people you have blocked.',
        'Reports you send: you can see your own reports. The people who run Assembly can read all reports in order to review them.',
        'Feedback and error reports: only the people who run Assembly can read them. The email address on your account is shown next to a feedback message only if you ticked that we may contact you.',
        'Your track record is written by the system from real activity and by confirmations from teammates. You cannot edit those numbers.',
      ] },
      { heading: 'Who we share it with', body: [
        'We do not sell your data and we do not show ads.',
        'Assembly runs on services that handle data for us. Supabase provides our database, sign-in and file storage (our project is hosted in the United States). Vercel serves the website. Resend sends the sign-up confirmation and password-reset emails, so it sees the email address you signed up with and those messages. If a phone app is used, push notifications are delivered through Expo’s push service.',
        'If you add a GitHub username, or open a project that has a repository, your browser asks GitHub’s public service for the public repositories and activity, so GitHub can see that request, including your internet address. Linking a GitHub username does not prove the account is yours. Having GitHub check your pull requests is not available yet.',
        'If you use the Project Copilot when creating a project, what you type there and the project’s name, pitch, category, timeline, hours and your listed skills are sent to Anthropic, whose Claude AI writes the suggested plan. Nothing is sent unless you press the button. We keep a record that you used it (when, and how much it cost), not what you typed. The plan is only a suggestion: you decide what goes into your project.',
        'If you choose to sign in with Google or GitHub, that provider learns that you signed in to Assembly. Deleting your Assembly account does not remove Assembly’s access in your Google or GitHub settings; you can remove it there.',
      ] },
      { heading: 'Keeping and deleting your data', body: [
        'You can delete your account at any time from Settings. This removes your profile, track record, messages, saved items, feedback and the reports you sent. Projects you own pass to your longest-standing teammate, or are deleted if you are the only member.',
        'A report you sent is deleted with your account. A report about someone else is not deleted when the person it is about leaves.',
        'The people who run Assembly keep backup copies of the database, and no fixed time for deleting old copies has been set. Deleting your account does not change a backup that was already made, so your data can remain in a backup copy until that copy is deleted.',
      ] },
      { heading: 'Your choices', body: [
        'You can edit or remove anything on your profile, block people, report content, send feedback, and turn off notifications in your phone’s settings.',
      ] },
      { heading: 'Age', body: ['Assembly is for people aged 13 and over.'] },
      { heading: 'Changes and contact', body: [
        `We will update this page if anything important changes. Last updated ${LEGAL_UPDATED}.`,
        ...(SUPPORT_EMAIL ? [`Questions or requests: ${SUPPORT_EMAIL}`] : []),
      ] },
    ],
  },
  terms: {
    title: 'Terms of Service',
    intro: 'By creating an account you agree to these terms. They are short on purpose.',
    sections: [
      { heading: 'Who runs Assembly', body: [
        WHO,
        'Assembly is an early project. We may change it, pause it or stop it.',
      ] },
      { heading: 'Be a good teammate', body: [
        'Be honest about your skills, your time and your work. Do not pretend to be someone else.',
        'No harassment, hate, spam, scams, fake projects, or content that is illegal or unsafe.',
        'Do not try to game the track record, for example with throwaway tasks, fake accounts or trading confirmations. We may remove credit or accounts that do.',
      ] },
      { heading: 'Your content', body: [
        'You own what you post. You allow Assembly to show it to other people in the app as described in the Privacy Policy.',
        'Only post things you have the right to share. Do not upload other people’s private information, and do not put passwords or other people’s private details in feedback.',
      ] },
      { heading: 'Projects are between people', body: [
        'Assembly connects people, but projects are run by their owners and teams. We do not guarantee that a project will succeed, that anyone will reply, or that any work is accurate. Use your judgement before sharing personal details or committing your time.',
        'Labels such as “Confirmed” or “Active contributor” are based on recorded activity and teammate confirmations. They are signals, not guarantees of skill or character.',
        'A GitHub link on a profile is a link the person gave us. We do not check that it belongs to them.',
      ] },
      { heading: 'Reports, blocks and removal', body: [
        'You can report people and content, and block people. The people who run Assembly read reports. We may review them, remove content, or suspend accounts that break these terms.',
      ] },
      { heading: 'Ending your use', body: ['You can delete your account at any time in Settings. We may suspend or remove accounts that put others at risk.'] },
      { heading: 'No warranty', body: ['Assembly is provided as it is. To the fullest extent the law allows, we are not liable for losses from using the app or from dealings between users.'] },
      { heading: 'Changes and contact', body: [
        `We may update these terms and will say so in the app. Last updated ${LEGAL_UPDATED}.`,
        ...(SUPPORT_EMAIL ? [`Questions: ${SUPPORT_EMAIL}`] : []),
      ] },
    ],
  },
};
