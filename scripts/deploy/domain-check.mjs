// READ-ONLY check of a domain's DNS and HTTPS. It only asks public questions (DNS lookups and one HTTPS request per address); it changes nothing.
//   node scripts/deploy/domain-check.mjs --domain yourdomain.com
// Run it after each step in docs/DOMAIN_AND_EMAIL_SETUP.md. "warn" means "not yet" or "check this"; FAIL means something is wrong.
import dns from 'node:dns/promises';
import { judgeDomain, domainProblem } from './domainCheck.mjs';

const i = process.argv.indexOf('--domain'); const domain = (i > 0 ? process.argv[i + 1] : '')?.toLowerCase();
const bad = domainProblem(domain); if (bad) { console.error(`--domain: ${bad}`); process.exit(2); }
const q = async (fn) => { try { return await fn(); } catch { return []; } };
const flat = (rows) => rows.map((r) => (Array.isArray(r) ? r.join('') : r));
const probe = async (host) => {
  try { const r = await fetch(`https://${host}/`, { redirect: 'manual', signal: AbortSignal.timeout(15000) }); return { ok: true, status: r.status, location: r.headers.get('location') ?? undefined }; }
  catch (e) { return { ok: false, error: String(e.cause?.code ?? e.message ?? e).slice(0, 60) }; }
};
const answers = {
  a: await q(() => dns.resolve4(domain)),
  www: { cname: await q(() => dns.resolveCname(`www.${domain}`)), a: await q(() => dns.resolve4(`www.${domain}`)) },
  txt: flat(await q(() => dns.resolveTxt(domain))),
  spfHost: flat(await q(() => dns.resolveTxt(`send.${domain}`))),
  dkim: flat(await q(() => dns.resolveTxt(`resend._domainkey.${domain}`))),
  dmarc: flat(await q(() => dns.resolveTxt(`_dmarc.${domain}`))),
  mx: await q(() => dns.resolveMx(domain)),
  https: { apex: await probe(domain), www: await probe(`www.${domain}`) },
};
const r = judgeDomain(domain, answers);
console.log(`\nDomain check for ${domain} (read-only)\n`);
for (const x of r.rows) console.log(`${x.status === 'ok' ? 'ok  ' : x.status === 'FAIL' ? 'FAIL' : 'warn'} [${x.area}] ${x.text}`);
console.log(`\n${r.failed} failed, ${r.warned} to look at.`);
process.exit(r.failed ? 1 : 0);
