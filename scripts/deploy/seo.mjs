// Search and sharing metadata for the static web build. Pure functions (no file access) so they can be unit-tested.
// A browser-rendered app has nothing for search engines and link previews to read, so these tags are written into index.html at
// staging time from the environment's SITE_URL. Link previews (Slack, iMessage, X, LinkedIn) read this file, not the running app.

export const SITE_NAME = 'Assembly';
export const TITLE = 'Assembly: build real projects with real teams';
export const DESCRIPTION = 'Assembly is where students and early engineers discover real projects, apply for a role, build together, ship verified work and showcase their contributions.';
export const FLOW = ['Discover projects', 'Apply to a role', 'Build together', 'Ship verified work', 'Showcase your contributions'];
/** Pages a signed-out visitor can open. Everything else needs an account and is kept out of search. */
export const PUBLIC_PATHS = ['/sign-in', '/legal/privacy', '/legal/terms'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const siteOrigin = (siteUrl) => new URL(siteUrl).origin;

/** Placeholder or non-public addresses that must never be published as the canonical site. */
export function siteProblem(siteUrl) {
  let u; try { u = new URL(siteUrl); } catch { return 'SITE_URL is not a valid address'; }
  if (u.protocol !== 'https:') return 'SITE_URL must be https';
  if (/(^|\.)example\.(com|org|net)$/i.test(u.hostname) || /^(localhost|127\.|0\.0\.0\.0)/.test(u.hostname) || /your-|yourdomain/i.test(u.hostname)) return `SITE_URL (${u.hostname}) is still a placeholder: set the real domain in deploy/production.env`;
  if (u.pathname !== '/' || u.search || u.hash) return 'SITE_URL must be a bare origin with no path';
  return null;
}

export function headTags({ siteUrl, indexable }) {
  const o = siteOrigin(siteUrl);
  const tags = [
    `<meta name="description" content="${esc(DESCRIPTION)}">`,
    `<meta name="robots" content="${indexable ? 'index, follow' : 'noindex, nofollow'}">`,
    `<meta name="theme-color" content="#F5F4F0">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    `<link rel="canonical" href="${esc(o)}/">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${esc(TITLE)}">`,
    `<meta property="og:description" content="${esc(DESCRIPTION)}">`,
    `<meta property="og:url" content="${esc(o)}/">`,
    `<meta property="og:image" content="${esc(o)}/og-image.png">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="Assembly: discover projects, apply, build together, ship verified work, showcase your contributions">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(TITLE)}">`,
    `<meta name="twitter:description" content="${esc(DESCRIPTION)}">`,
    `<meta name="twitter:image" content="${esc(o)}/og-image.png">`,
  ];
  return tags.join('\n    ');
}

/** What search engines and people without JavaScript see instead of an empty page. */
export function noscriptHtml() {
  return `<noscript><h1>${SITE_NAME}</h1><p>${esc(DESCRIPTION)}</p><ol>${FLOW.map((f) => `<li>${esc(f)}</li>`).join('')}</ol><p>Assembly needs JavaScript to run. Please turn it on, then reload this page.</p><p><a href="/legal/privacy">Privacy Policy</a> · <a href="/legal/terms">Terms of Service</a></p></noscript>`;
}

/** Rewrites the title, adds the tags once, and replaces the bare noscript message. Running it twice changes nothing. */
export function injectSeo(html, opts) {
  if (html.includes('data-assembly-seo')) return html;
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(TITLE)}</title>`);
  out = out.replace(/<meta name="description"[^>]*>\s*/g, '');
  out = out.replace('</head>', `    <!-- data-assembly-seo -->\n    ${headTags(opts)}\n  </head>`);
  out = out.replace(/<noscript>[\s\S]*?<\/noscript>/, noscriptHtml());
  return out;
}

export function sitemapXml(siteUrl) {
  const o = siteOrigin(siteUrl);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PUBLIC_PATHS.map((p) => `  <url><loc>${o}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
}

/** Production: allow the public pages, keep the signed-in app out of search. Preview: keep everything out. */
export function robotsTxt({ siteUrl, indexable }) {
  if (!indexable) return 'User-agent: *\nDisallow: /\n';
  const app = ['/workspace/', '/apply/', '/applicant/', '/chat/', '/edit-profile', '/edit-project/', '/inbox', '/notifications', '/applications', '/requests', '/create', '/discover', '/profile'];
  return `User-agent: *\nAllow: /\n${app.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${siteOrigin(siteUrl)}/sitemap.xml\n`;
}

/**
 * Optional page counter for visitors and sign-up page views: Vercel Web Analytics (no cookies, no personal data, same-origin
 * script, so the site's Content-Security-Policy needs no change). Off unless the environment file says ANALYTICS=vercel.
 * It must also be switched on in the Vercel project (Analytics tab), and the privacy policy must mention it.
 */
export function analyticsTag(mode) {
  return mode === 'vercel' ? '<script defer src="/_vercel/insights/script.js" data-assembly-analytics></script>' : '';
}
export function injectAnalytics(html, mode) {
  const tag = analyticsTag(mode);
  if (!tag || html.includes('data-assembly-analytics')) return html;
  return html.replace('</head>', `    ${tag}\n  </head>`);
}
