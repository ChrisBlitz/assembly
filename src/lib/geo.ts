/** Countries, time zones, languages and the small bits of math that make remote collaboration legible. */

export const COUNTRIES: { code: string; name: string }[] = [
  ['AR','Argentina'],['AU','Australia'],['AT','Austria'],['BD','Bangladesh'],['BE','Belgium'],['BR','Brazil'],['CA','Canada'],['CL','Chile'],['CN','China'],
  ['CO','Colombia'],['CZ','Czechia'],['DK','Denmark'],['EG','Egypt'],['FI','Finland'],['FR','France'],['DE','Germany'],['GH','Ghana'],['GR','Greece'],
  ['HK','Hong Kong'],['HU','Hungary'],['IN','India'],['ID','Indonesia'],['IR','Iran'],['IE','Ireland'],['IL','Israel'],['IT','Italy'],['JP','Japan'],
  ['KE','Kenya'],['MY','Malaysia'],['MX','Mexico'],['NL','Netherlands'],['NZ','New Zealand'],['NG','Nigeria'],['NO','Norway'],['PK','Pakistan'],['PE','Peru'],
  ['PH','Philippines'],['PL','Poland'],['PT','Portugal'],['RO','Romania'],['RU','Russia'],['SA','Saudi Arabia'],['SG','Singapore'],['ZA','South Africa'],
  ['KR','South Korea'],['ES','Spain'],['LK','Sri Lanka'],['SE','Sweden'],['CH','Switzerland'],['TW','Taiwan'],['TH','Thailand'],['TR','Türkiye'],
  ['UA','Ukraine'],['AE','United Arab Emirates'],['GB','United Kingdom'],['US','United States'],['VN','Vietnam'],['OTHER','Other'],
].map(([code, name]) => ({ code, name }));

export const flag = (country?: string | null) => {
  const c = COUNTRIES.find((x) => x.name === country);
  if (!c || c.code === 'OTHER') return '🌍';
  return String.fromCodePoint(...[...c.code].map((ch) => 127397 + ch.charCodeAt(0)));
};

export const TIMEZONES: { id: string; label: string }[] = [
  ['Pacific/Honolulu', 'Hawaii'], ['America/Anchorage', 'Alaska'], ['America/Los_Angeles', 'Pacific (US)'], ['America/Denver', 'Mountain (US)'],
  ['America/Chicago', 'Central (US)'], ['America/New_York', 'Eastern (US)'], ['America/Sao_Paulo', 'Brasília'], ['America/Argentina/Buenos_Aires', 'Buenos Aires'],
  ['Atlantic/Reykjavik', 'Iceland'], ['Europe/London', 'London'], ['Europe/Berlin', 'Central Europe'], ['Europe/Athens', 'Eastern Europe'],
  ['Africa/Lagos', 'West Africa'], ['Africa/Cairo', 'Cairo'], ['Africa/Nairobi', 'East Africa'], ['Europe/Moscow', 'Moscow'], ['Asia/Dubai', 'Gulf'],
  ['Asia/Karachi', 'Pakistan'], ['Asia/Kolkata', 'India'], ['Asia/Dhaka', 'Bangladesh'], ['Asia/Bangkok', 'Indochina'], ['Asia/Singapore', 'Singapore'],
  ['Asia/Shanghai', 'China'], ['Asia/Tokyo', 'Japan / Korea'], ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'New Zealand'],
].map(([id, label]) => ({ id, label }));

export const LANGUAGES = ['English', 'Hindi', 'Spanish', 'Mandarin', 'French', 'Arabic', 'Portuguese', 'German', 'Japanese', 'Korean', 'Russian', 'Bengali', 'Urdu', 'Turkish', 'Italian', 'Indonesian', 'Swahili'];
export const COMMUNICATION = ['Discord', 'Slack', 'WhatsApp', 'Telegram', 'Email', 'Other'];

export function deviceTimezone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const formatterFor = (tz: string) => {
  let f = formatters.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); formatters.set(tz, f); }
  return f;
};

/**
 * UTC offset in hours (can be fractional, e.g. 5.5).
 * Reads the date's parts as numbers instead of formatting to a string and parsing it back: string parsing is engine-specific
 * (React Native's Hermes is stricter than V8), and building a formatter on every call was the slowest thing on the feed.
 */
export function utcOffset(tz: string, at = new Date()): number {
  try {
    const p: Record<string, number> = {};
    for (const part of formatterFor(tz).formatToParts(at)) if (part.type !== 'literal') p[part.type] = Number(part.value);
    // The clock time in that zone, read as if it were UTC, minus the real instant, is the offset. (Some engines print midnight as 24.)
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
    const offset = Math.round(((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 3_600_000) * 2) / 2;
    return Number.isFinite(offset) ? offset : 0;
  } catch { return 0; }
}

export const tzLabel = (tz?: string | null) => {
  if (!tz) return 'Flexible';
  const o = utcOffset(tz);
  const known = TIMEZONES.find((t) => t.id === tz)?.label ?? tz.split('/').pop()!.replace(/_/g, ' ');
  return `${known} (UTC${o >= 0 ? '+' : '−'}${Math.abs(o)})`;
};

export function localTime(tz?: string | null): string {
  if (!tz) return '';
  try { return new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }); } catch { return ''; }
}

/** Hours per day that two people's 9–18 workdays overlap. */
export function overlapHours(a?: string | null, b?: string | null, start = 9, end = 18): number | null {
  if (!a || !b) return null;
  const oa = utcOffset(a), ob = utcOffset(b);
  const [as, ae, bs, be] = [start - oa, end - oa, start - ob, end - ob]; // workday in UTC hours
  let best = 0;
  for (const shift of [-24, 0, 24]) best = Math.max(best, Math.min(ae, be + shift) - Math.max(as, bs + shift));
  return Math.max(0, Math.round(best * 2) / 2);
}
