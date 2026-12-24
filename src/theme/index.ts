/**
 * Assembly's colour tokens — the one place colours are defined. `tailwind.config.js` reads the same palette, so
 * `className="text-faint"` and `colors.faint` always agree.
 *
 * Rules:
 *  - Text on `bg` meets WCAG AA (4.5:1) at every level: ink ≈ 17:1, mute ≈ 9:1, faint ≈ 6:1.
 *  - Orange (`accent`, `accentSoft`, `accentInk`) is reserved for MATCHING: the match % and "this role fits you" chips.
 *    Links, badges, selection and buttons use ink.
 *  - Status tints are soft: Shipped/live green, Building amber, Idea neutral gray.
 * `dark` is used by the website's dark mode (src/theme/scheme.web.ts, webTokens.web.ts). Phones render `light` only.
 */
export const palette = {
  light: {
    bg: '#F5F4F0',        // warm off-white ground
    surface: '#FFFFFF',   // cards
    raised: '#ECEAE4',    // pressed / subtle fills
    line: '#E3E0D8',      // card borders
    hairline: '#EEECE6',  // dividers inside cards
    ink: '#17171A',       // primary text, primary buttons, links
    mute: '#45443F',      // body text
    faint: '#5F5B54',     // secondary text: labels, counts, stack lines (≈6:1 on bg)
    accent: '#C2410C',    // matching only
    accentSoft: '#FBEBE2',
    accentInk: '#9A3412',
    cyan: '#EA580C',      // legacy alias (gradient end)
    live: '#2A7449',      // shipped / active / success
    liveSoft: '#E5F0E8',
    liveInk: '#245E3D',
    idea: '#A74D08',      // warning / attention (amber); also "Building"
    warnSoft: '#FBF0DF',
    warnInk: '#8A4B0B',
    neutralSoft: '#EFEDE8',
    neutralInk: '#4F4C46',
    danger: '#B42318',
    onInk: '#FFFFFF',     // text and icons ON an ink-coloured surface (white here, dark in dark mode)
  },
  dark: {
    bg: '#141413', surface: '#1D1C1A', raised: '#2A2926', line: '#34322E', hairline: '#2C2B28',
    ink: '#EFEDE8', mute: '#C9C6BE', faint: '#A9A59C',
    accent: '#F07A3E', accentSoft: '#3A2418', accentInk: '#F7A982', cyan: '#F59E5B',
    live: '#5FBF87', liveSoft: '#1E3326', liveInk: '#9AD9B2',
    idea: '#E8A040', warnSoft: '#3A2C17', warnInk: '#F2C47E',
    neutralSoft: '#2A2926', neutralInk: '#C9C6BE',
    danger: '#F26D5B',
    onInk: '#141413',
  },
} as const;

export const colors = palette.light;

export const gradient = {
  accent: ['#C2410C', '#EA580C'] as const,
};
