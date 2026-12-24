// Pure rules for judging a domain's setup from DNS and HTTPS answers. No network here, so it can be unit-tested with fake answers.
// The network part lives in domain-check.mjs. Everything is advisory except where a result is marked FAIL.

/** answers: { a: string[], www: { cname: string[], a: string[] }, txt: string[] (root), spfHost: string[] (txt at send.<domain>), dkim: string[] (txt at resend._domainkey), dmarc: string[], mx: {exchange:string}[],
 *             https: { apex: Probe, www: Probe } } where Probe = { ok: boolean, status?: number, location?: string, error?: string } */
export function judgeDomain(domain, answers) {
  const rows = []; const add = (area, status, text) => rows.push({ area, status, text });
  const a = answers.a ?? []; const www = answers.www ?? { cname: [], a: [] };

  // Website (Vercel)
  if (a.length) add('website', 'ok', `apex ${domain} resolves (${a.join(', ')})`); else add('website', 'FAIL', `apex ${domain} has no A record yet (add the A record Vercel shows in Settings, Domains)`);
  if ((www.cname ?? []).length || (www.a ?? []).length) add('website', 'ok', `www.${domain} resolves (${[...(www.cname ?? []), ...(www.a ?? [])].join(', ')})`); else add('website', 'warn', `www.${domain} has no record (add the CNAME Vercel shows, so one of the two can redirect to the other)`);
  for (const [name, p] of Object.entries(answers.https ?? {})) {
    if (!p) continue;
    const host = name === 'apex' ? domain : `www.${domain}`;
    if (p.ok) add('website', 'ok', `https://${host} answers over HTTPS (${p.status}${p.location ? ` redirecting to ${p.location}` : ''})`);
    else add('website', name === 'apex' ? 'FAIL' : 'warn', `https://${host} did not answer over HTTPS${p.error ? ` (${p.error})` : ''}. Certificates can take a few minutes after DNS is right`);
  }
  const ap = answers.https?.apex, wp = answers.https?.www;
  if (ap?.ok && wp?.ok) {
    const apexRedirects = ap.location && new URL(ap.location, `https://${domain}`).hostname === `www.${domain}`;
    const wwwRedirects = wp.location && new URL(wp.location, `https://www.${domain}`).hostname === domain;
    if (apexRedirects !== wwwRedirects || (!apexRedirects && !wwwRedirects)) { if (!apexRedirects && !wwwRedirects) add('website', 'warn', 'both the apex and www serve the app. Choose one as the main address and redirect the other (the sign-in links use whichever address people are on, so both would need to be allowed everywhere)'); }
    else add('website', 'warn', 'apex and www redirect to each other (a loop). Make one the main address in Vercel');
  }

  // Email sending (SPF, DKIM, DMARC)
  const spf = [...(answers.txt ?? []), ...(answers.spfHost ?? [])].filter((t) => /^v=spf1\b/i.test(t));
  if (spf.length) add('email', 'ok', 'an SPF record exists'); else add('email', 'warn', 'no SPF record found (the email provider shows the record to add)');
  if (spf.length > 1 && (answers.txt ?? []).filter((t) => /^v=spf1\b/i.test(t)).length > 1) add('email', 'FAIL', 'more than one SPF record at the root: email providers reject that. Merge them into one');
  if ((answers.dkim ?? []).length) add('email', 'ok', 'a DKIM key is published (resend._domainkey)'); else add('email', 'warn', 'no DKIM key found at resend._domainkey (use the exact record NAME your email provider shows; other providers use another name)');
  const dm = (answers.dmarc ?? []).find((t) => /^v=DMARC1/i.test(t));
  if (dm) add('email', 'ok', `DMARC exists (${(/p=(\w+)/i.exec(dm) ?? [])[1] ?? 'policy not found'})`); else add('email', 'warn', 'no DMARC record (recommended: start with p=none and a report address)');

  // Support inbox
  if ((answers.mx ?? []).length) add('inbox', 'ok', `the domain can receive mail (MX: ${answers.mx.map((m) => m.exchange).join(', ')})`); else add('inbox', 'warn', 'no MX record: the support address cannot receive mail yet');

  return { rows, failed: rows.filter((r) => r.status === 'FAIL').length, warned: rows.filter((r) => r.status === 'warn').length };
}

export function domainProblem(d) {
  if (!/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i.test(d ?? '')) return 'enter a bare domain like example.com (no https://, no path)';
  if (/(^|\.)example\.(com|org|net)$/i.test(d)) return 'example.com is a placeholder';
  return null;
}
