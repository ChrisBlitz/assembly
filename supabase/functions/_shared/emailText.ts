// The words of the notification emails. Pure: no network, no Deno, so it is easy to test.
// Rules: never put message text, task text or anything a person wrote into an email. Say what happened and send them to the app.

export interface EmailJob { kind: string; projectName: string | null; actorName: string | null }
export const SITE = 'https://www.assemblyapp.dev';

const clean = (s: string | null, fallback: string) => (s ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, 60) || fallback;

export function emailFor(j: EmailJob): { subject: string; text: string; path: string } | null {
  const who = clean(j.actorName, 'Someone'); const proj = clean(j.projectName, 'your project');
  switch (j.kind) {
    case 'application_received': return { subject: `${who} applied to ${proj}`, text: `${who} applied to join ${proj}. Open Assembly to read the application and answer it.`, path: '/requests' };
    case 'application_accepted': return { subject: `You’re in: ${proj}`, text: `Your application to ${proj} was accepted. Open Assembly to meet the team.`, path: '/' };
    case 'application_declined': return { subject: `An answer about ${proj}`, text: `The founder of ${proj} answered your application. Open Assembly to read it, and to find other projects that fit.`, path: '/discover' };
    case 'team_invite': return { subject: `${who} invited you to ${proj}`, text: `${who} invited you to join ${proj}. The invitation expires after 7 days. Open Assembly to accept or decline.`, path: '/invites' };
    case 'invite_accepted': return { subject: `${who} accepted your invitation`, text: `${who} joined ${proj}. Open Assembly to say hello.`, path: '/' };
    case 'task_assigned': return { subject: `A task was assigned to you on ${proj}`, text: `Open Assembly to see it on the board.`, path: '/' };
    case 'task_in_review': return { subject: `Work is ready for review on ${proj}`, text: `A teammate finished a task and is waiting for your review. Open Assembly to look at it.`, path: '/' };
    case 'moderation_action': return { subject: 'A decision about your Assembly account or project', text: 'A decision was made about your account or one of your projects. Open Assembly to read the reason. You can appeal it there.', path: '/moderation' };
    case 'appeal_decided': return { subject: 'Your appeal has an answer', text: 'A person read your appeal. Open Assembly to read the answer.', path: '/moderation' };
    case 'handover_needed': return { subject: `${proj} has gone quiet`, text: `The founder of ${proj} has not been active for three weeks. Open Assembly to see your options.`, path: '/' };
    case 'project_health': return { subject: `Something needs attention on ${proj}`, text: `A milestone or task is overdue, or a blocker has waited two days. Open Assembly to look at the board.`, path: '/' };
    default: return null;   // anything else is never emailed
  }
}

export const KINDS_EMAILED = ['application_received', 'application_accepted', 'application_declined', 'team_invite', 'invite_accepted', 'task_assigned', 'task_in_review', 'moderation_action', 'appeal_decided', 'handover_needed', 'project_health'] as const;

export function renderEmail(j: EmailJob): { subject: string; text: string; html: string } | null {
  const e = emailFor(j); if (!e) return null;
  const link = `${SITE}${e.path}`;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return {
    subject: e.subject,
    text: `${e.text}\n\n${link}\n\nYou get these because you turned on email in Assembly settings. You can turn it off there at any time.`,
    html: `<p>${esc(e.text)}</p><p><a href="${link}">Open Assembly</a></p><p style="color:#777;font-size:12px">You get these because you turned on email in Assembly settings. You can turn it off there at any time.</p>`,
  };
}
