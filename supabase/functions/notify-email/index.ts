// notify-email: sends the short "something needs you" emails for notifications, ONLY for people who switched email on.
// OFF unless ALL of these are set as Supabase secrets: EMAIL_ENABLED=true, RESEND_API_KEY, EMAIL_FROM, NOTIFY_EMAIL_SECRET.
// Deploy:  supabase functions deploy notify-email --project-ref <ref> --no-verify-jwt --yes     (the function checks the secret itself)
// Run: something calls it with the header  x-notify-secret: <NOTIFY_EMAIL_SECRET>  (a scheduled job, every 10 minutes).
// Limits: EMAIL_DAILY_CAP emails a day (default 80, under Resend's free 100). Over the cap the rest simply wait for tomorrow (2 days at most).
// Emails say what happened and link to the app. They never contain a message, a task or anything a person wrote.
import { renderEmail } from '../_shared/emailText.ts';
import { admin, json } from '../_shared/http.ts';

const CAP = Math.max(1, Number(Deno.env.get('EMAIL_DAILY_CAP') ?? '80') || 80);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const secret = Deno.env.get('NOTIFY_EMAIL_SECRET'); const apiKey = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('EMAIL_FROM');
  if (!secret || req.headers.get('x-notify-secret') !== secret) return json({ error: 'Not allowed' }, 401);
  if (Deno.env.get('EMAIL_ENABLED') !== 'true' || !apiKey || !from) return json({ sent: 0, skipped: 'Email is switched off.' });

  const db = admin();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from('notifications').select('id', { count: 'exact', head: true }).gte('emailed_at', dayAgo);
  const room = CAP - (count ?? 0);
  if (room <= 0) return json({ sent: 0, skipped: 'Daily email limit reached.' });

  const { data: jobs, error } = await db.rpc('email_outbox', { p_limit: Math.min(room, 50) });
  if (error) { console.error('[notify-email outbox]', error.message); return json({ error: 'Could not read the queue.' }, 500); }

  const done: string[] = []; let failed = 0;
  for (const j of (jobs ?? []) as { notification_id: string; email: string; kind: string; project_name: string | null; actor_name: string | null }[]) {
    const mail = renderEmail({ kind: j.kind, projectName: j.project_name, actorName: j.actor_name });
    if (!mail) { done.push(j.notification_id); continue; }   // a kind we never email: just stop considering it
    try {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [j.email], subject: mail.subject, text: mail.text, html: mail.html }) });
      if (r.ok) done.push(j.notification_id); else { failed++; console.error('[notify-email send]', r.status); }
    } catch (e) { failed++; console.error('[notify-email send]', (e as Error).message); }
  }
  if (done.length) await db.rpc('mark_emailed', { p_ids: done });
  return json({ sent: done.length, failed });
});
