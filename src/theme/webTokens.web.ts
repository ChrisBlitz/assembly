import { palette } from '@/theme';
import { scheme } from '@/theme/scheme';

/**
 * The web design's tokens ("Concept C"), applied to the browser only. They map onto the existing token names
 * (nothing new is added; native keeps the values in theme/index.ts). Two places need them:
 *  - JS: `colors.x` (icons, inline styles) reads the same object, so it is updated in place before anything renders
 *    (this module is imported first in app/_layout.tsx);
 *  - CSS: NativeWind compiled classes (`bg-bg`, `text-ink`, `border-line` …) get the same values from `webCss`.
 */
const LIGHT_TOKENS: Record<string, string> = {
  bg: '#FAF8F4',          // canvas
  surface: '#FFFFFF',     // cards, inputs
  raised: '#ECE8DF',      // surfacePressed: selected rows, tracks
  line: '#E6E2D8',        // border
  hairline: '#EEEAE1',    // dividers inside cards
  ink: '#1B1915',         // text, primary buttons
  mute: '#46423A',        // textSecondary
  faint: '#6A655A',       // textTertiary (smallest allowed on white)
  accent: '#E5591B',      // match fill: rings and meters only
  accentSoft: '#FDEBDD',  // matchTint
  accentInk: '#A93A0A',   // matchText
  live: '#2A7449',
  liveSoft: '#E1F1E4',    // statusShippedBg
  liveInk: '#1D6A34',
  idea: '#A74D08',
  warnSoft: '#FBEFCF',    // statusBuildingBg
  warnInk: '#7A5000',
  neutralSoft: '#EEEBE4', // statusIdeaBg
  neutralInk: '#55514A',
  danger: '#A8261B',
  onInk: '#FFFFFF',       // text and icons on an ink surface
};

/** The same names for dark mode: a warm near-black canvas, light text, the same orange for matching. */
const DARK_TOKENS: Record<string, string> = {
  bg: '#141413', surface: '#1D1C1A', raised: '#2A2926', line: '#34322E', hairline: '#2C2B28',
  ink: '#EFEDE8', mute: '#C9C6BE', faint: '#A9A59C',
  accent: '#F07A3E', accentSoft: '#3A2418', accentInk: '#F7A982',
  live: '#5FBF87', liveSoft: '#1E3326', liveInk: '#9AD9B2',
  idea: '#E8A040', warnSoft: '#3A2C17', warnInk: '#F2C47E',
  neutralSoft: '#2A2926', neutralInk: '#C9C6BE',
  danger: '#F26D5B',
  onInk: '#141413',
};
export const WEB_TOKENS: Record<string, string> = scheme === 'dark' ? DARK_TOKENS : LIGHT_TOKENS;
export { DARK_TOKENS, LIGHT_TOKENS };
// Names the design adds that the app has no token for yet.
const LIGHT_EXTRA = { sunken: '#F3F0E9', borderStrong: '#D3CEC1', matchBorder: '#F5C9AE', dangerSoft: '#FBE8E5', chipIdea: '#DDD9CF', chipBuilding: '#EBD79C', chipShipped: '#BFDDC6', chipBlocked: '#EFC3BD', dotIdea: '#9A958A', dotBuilding: '#D99A12', dotShipped: '#2E9A52', dotBlocked: '#C93A2B' };
const DARK_EXTRA: typeof LIGHT_EXTRA = { sunken: '#191816', borderStrong: '#4A4741', matchBorder: '#6B3A1F', dangerSoft: '#3A1D19', chipIdea: '#3A3833', chipBuilding: '#5B4817', chipShipped: '#2D5A3F', chipBlocked: '#6B2F28', dotIdea: '#8A8578', dotBuilding: '#E8A040', dotShipped: '#5FBF87', dotBlocked: '#F26D5B' };
export { DARK_EXTRA, LIGHT_EXTRA };
export const WEB_EXTRA: typeof LIGHT_EXTRA = scheme === 'dark' ? DARK_EXTRA : LIGHT_EXTRA;

Object.assign(palette.light as Record<string, string>, WEB_TOKENS);

const rgb = (hex: string) => `${parseInt(hex.slice(1, 3), 16)} ${parseInt(hex.slice(3, 5), 16)} ${parseInt(hex.slice(5, 7), 16)}`;
const rule = (cls: string, prop: string, v: string, op: string) => `.${cls}{--tw-${op}-opacity:1;${prop}:rgb(${rgb(v)}/var(--tw-${op}-opacity,1))}`;

/** The compiled-class overrides (same specificity as NativeWind's, appended later so they win). */
const OPACITIES = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 95];
/** `bg-ink/5`, `border-live/30` ...: NativeWind bakes these with the light colour, so each used step is restated from the current tokens. */
const alpha = (cls: string, prop: string, v: string, pct: number) => `.${cls}\\/${pct}{${prop}:rgb(${rgb(v)}/${pct / 100})}`;
/** The few classes written with a fixed colour (`bg-[#FAF9F6]`, `text-[#2C2B28]` ...). Light mode keeps them; dark mode restates them. */
const ARBITRARY_DARK = [
  '.text-\\[\\#2C2B28\\]{color:#EFEDE8}',
  '.bg-\\[\\#FAF9F6\\]{background-color:#191816}',
  '.bg-\\[\\#CFCBC2\\]{background-color:#4A4741}',
  '.bg-\\[\\#D6D3CB\\]{background-color:#4A4741}',
  '.border-\\[\\#D3CEC1\\]{border-color:#4A4741}',
];
export const webCss = Object.entries(WEB_TOKENS)
  .flatMap(([k, v]) => [
    rule(`bg-${k}`, 'background-color', v, 'bg'), rule(`text-${k}`, 'color', v, 'text'), rule(`border-${k}`, 'border-color', v, 'border'),
    // Only dark mode restates the opacity classes, so light mode renders exactly as before.
    ...(scheme === 'dark' ? OPACITIES.flatMap((o) => [alpha(`bg-${k}`, 'background-color', v, o), alpha(`text-${k}`, 'color', v, o), alpha(`border-${k}`, 'border-color', v, o)]) : []),
  ])
  // Tailwind's own white, used for text on ink buttons, follows the "on ink" colour.
  .concat(scheme === 'dark' ? [`.text-white{color:rgb(${rgb(WEB_TOKENS.onInk)})}`, ...ARBITRARY_DARK] : [])
  .join('\n');
