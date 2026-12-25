import { Platform, StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { textScale } from '@/lib/textScale';

const variants = {
  hero: 'text-[34px] leading-[37px] font-semibold tracking-tighter text-ink',
  display: 'text-[28px] leading-[32px] font-semibold tracking-tighter text-ink',
  cardTitle: 'text-[21px] leading-[26px] font-bold tracking-tight text-ink',
  title: 'text-[22px] leading-[28px] font-bold tracking-tight text-ink',
  section: 'text-[18px] leading-[23px] font-semibold tracking-tight text-ink',
  heading: 'text-[17px] leading-[22px] font-semibold tracking-tight text-ink',
  strong: 'text-[15px] leading-[20px] font-medium text-ink',
  body: 'text-[15px] leading-[22px] text-mute',
  soft: 'text-[15px] leading-[22px] text-faint',
  meta: 'text-[13px] leading-[18px] font-medium text-faint',
  caption: 'text-[12px] leading-[16px] text-faint',
  // Small metadata only (the one place monospace is used). 12pt minimum, faint ≥ 4.5:1 on the background.
  label: 'font-mono text-[12px] leading-[16px] uppercase tracking-wide text-faint',
} as const;

export type TextVariant = keyof typeof variants;

type Group = 'size' | 'leading' | 'weight' | 'tracking' | 'color';
function groupOf(t: string): Group | null {
  if (/^text-\[\d+(\.\d+)?px\]$/.test(t)) return 'size';
  if (t.startsWith('leading-')) return 'leading';
  if (/^font-(thin|light|normal|medium|semibold|bold|extrabold|black)$/.test(t)) return 'weight';
  if (t.startsWith('tracking-')) return 'tracking';
  if (/^text-(\[#|ink|mute|faint|accent|cyan|live|idea|danger|bg|white|black|warn|neutral)/.test(t)) return 'color';
  return null;
}

/**
 * Variant classes first, caller classes win. Tailwind doesn't guarantee that a later class
 * in the string overrides an earlier one, so conflicting variant classes are dropped
 * (e.g. `variant="title" className="text-[28px]"` renders at 28, deterministically).
 */
export function mergeText(base: string, extra: string): string {
  const mine = extra.split(/\s+/).filter(Boolean);
  const overridden = new Set(mine.map(groupOf).filter(Boolean));
  return [...base.split(/\s+/).filter((t) => !overridden.has(groupOf(t) as Group)), ...mine].join(' ');
}

/** Caps system font scaling so large accessibility sizes don't break tight layouts. */
/**
 * Geist ships one file per weight, so the weight class picks the font file (and the platform weight is reset,
 * otherwise Android falls back to the system font). `font-mono` switches to Geist Mono.
 */
// The sans text is set in italic (the design's voice); the italic faces come from `src/lib/webFonts.ts`. Mono stays upright.
const SANS_SLANT = { bold: 'Geist_700Bold_Italic', semibold: 'Geist_600SemiBold_Italic', medium: 'Geist_500Medium_Italic', normal: 'Geist_400Regular_Italic' } as const;
// On the website the text is upright (easier to read, and italics are kept for emphasis); the phone apps keep their italic voice.
const SANS_UPRIGHT = { bold: 'Geist_700Bold', semibold: 'Geist_600SemiBold', medium: 'Geist_500Medium', normal: 'Geist_400Regular' } as const;
const SANS = Platform.OS === 'web' ? SANS_UPRIGHT : SANS_SLANT;
const MONO = { bold: 'GeistMono_500Medium', semibold: 'GeistMono_500Medium', medium: 'GeistMono_500Medium', normal: 'GeistMono_400Regular' } as const;
export function fontFor(classes: string): string {
  const w = /\bfont-(extrabold|black|bold)\b/.test(classes) ? 'bold'
    : /\bfont-semibold\b/.test(classes) ? 'semibold'
    : /\bfont-medium\b/.test(classes) ? 'medium' : 'normal';
  const mono = /\bfont-mono\b/.test(classes);
  // Secondary text (text-mute / text-faint) is set one step heavier (Medium) so it reads clearly and is not washed out.
  const quiet = !mono && w === 'normal' && /\btext-(mute|faint)\b/.test(classes);
  return (mono ? MONO : SANS)[quiet ? 'medium' : w];
}

/** Caps system font scaling so large accessibility sizes don't break tight layouts. */
export function Text({
  variant = 'body', className = '', style, ...props
}: TextProps & { variant?: TextVariant; className?: string }) {
  const classes = mergeText(variants[variant], className);
  // Browser only: draw the text slightly larger (textScale is 1 on phones, so nothing changes there).
  let bigger: { fontSize?: number; lineHeight?: number } | undefined;
  if (textScale !== 1) {
    const flat = (StyleSheet.flatten(style) ?? {}) as { fontSize?: number; lineHeight?: number };
    const fs = flat.fontSize ?? Number(/\btext-\[(\d+(?:\.\d+)?)px\]/.exec(classes)?.[1]);
    const lh = flat.lineHeight ?? Number(/\bleading-\[(\d+(?:\.\d+)?)px\]/.exec(classes)?.[1]);
    bigger = { ...(fs ? { fontSize: fs * textScale } : null), ...(lh ? { lineHeight: lh * textScale } : null) };
  }
  return <RNText maxFontSizeMultiplier={1.25} className={classes} style={[{ fontFamily: fontFor(classes), fontWeight: 'normal' }, style, bigger]} {...props} />;
}
