import { textScale } from '@/lib/textScale';
import type { ComponentType, ReactNode } from 'react';
import { useContext } from 'react';
import { Pressable, Text as RNText, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { InsidePress } from '@/components/ui/PressableScale';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

import { pick } from '@/theme/scheme';
/**
 * The web design's building blocks, with the dimensions from its own stylesheet (Concept C UI). Browser only: nothing
 * here is imported by phone screens. Every value is a design token or a number from the design.
 */
const MONO = { 400: 'GeistMono_400Regular', 500: 'GeistMono_500Medium' } as const;
/** The web design sets its sans text in italic; the real italic faces are loaded by `webFonts.web.ts`. */
const SANS_ITALIC = { 400: 'Geist_400Regular', 500: 'Geist_500Medium', 600: 'Geist_600SemiBold', 700: 'Geist_700Bold' } as const;   // upright now (the name is historical)
export type Tone = 'ink' | 'ink2' | 'ink3' | 'or' | 'orx' | 'red' | 'white' | 'live';
const TONE: Record<Tone, string> = { ink: colors.ink, ink2: colors.mute, ink3: colors.faint, or: colors.accent, orx: colors.accentInk, red: colors.danger, white: colors.onInk, live: colors.liveInk };

/** Text in the design's scale: size in px, weight 400/500/600/700, tone, optional Geist Mono / Newsreader. */
export function Tx({ s = 14, w = 400, tone = 'ink', mono, serif, lh, ls, up, style, children, numberOfLines }: {
  s?: number; w?: 400 | 500 | 600 | 700; tone?: Tone; mono?: boolean; serif?: boolean; lh?: number; ls?: number; up?: boolean; style?: StyleProp<TextStyle>; children?: ReactNode; numberOfLines?: number;
}) {
  const size = (up ? 12 : s) * textScale;
  // Secondary text (ink2 / ink3) is set one step heavier (Medium) so it reads clearly and is not washed out.
  const weight: 400 | 500 | 600 | 700 = w === 400 && (tone === 'ink2' || tone === 'ink3') ? 500 : w;
  const family = up || mono ? MONO[weight >= 500 ? 500 : 400] : serif ? 'Newsreader_500Medium' : SANS_ITALIC[weight];
  return (
    <RNText numberOfLines={numberOfLines}
      style={[{ fontFamily: family, fontSize: size, lineHeight: Math.round(size * (lh ?? (serif ? 1.1 : 1.45))), fontWeight: 'normal', color: up ? colors.faint : TONE[tone], letterSpacing: up ? 0.48 : serif ? -0.01 * size : ls, textTransform: up ? 'uppercase' : undefined }, style]}>
      {children}
    </RNText>
  );
}

/** `.up`: the small Geist Mono uppercase label above sections. */
export const Up = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <Tx up style={style}>{children}</Tx>;
/** `.mono-meta`: IDs, hours, dates. */
export const Meta = ({ children, tone = 'ink3', style }: { children: ReactNode; tone?: Tone; style?: StyleProp<TextStyle> }) => <Tx mono s={12} tone={tone} style={style}>{children}</Tx>;

/** `.card`: white, 1px border, radius 12 (10 for `sm`). No shadow. `hv` firms the border on hover (global CSS). */
export function Card({ children, sm, style, pad, hv, gap }: { children?: ReactNode; sm?: boolean; style?: StyleProp<ViewStyle>; pad?: number; hv?: boolean; gap?: number }) {
  return <View className={hv ? 'assembly-card' : undefined} style={[{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: sm ? 10 : 12, padding: pad, gap }, style]}>{children}</View>;
}
/** `.sunk`: the sunken well. */
export const Sunk = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 10 }, style]}>{children}</View>;

export type ChipTone = 'default' | 'or' | 'idea' | 'bld' | 'shp' | 'red' | 'flat' | 'setup';
const CHIP: Record<ChipTone, { bg: string; bd: string; fg: string; dot?: string }> = {
  default: { bg: colors.surface, bd: colors.line, fg: colors.mute },
  or: { bg: colors.accentSoft, bd: WEB_EXTRA.matchBorder, fg: colors.accentInk },
  idea: { bg: colors.neutralSoft, bd: WEB_EXTRA.chipIdea, fg: colors.neutralInk, dot: WEB_EXTRA.dotIdea },
  bld: { bg: colors.warnSoft, bd: WEB_EXTRA.chipBuilding, fg: colors.warnInk, dot: WEB_EXTRA.dotBuilding },
  shp: { bg: colors.liveSoft, bd: WEB_EXTRA.chipShipped, fg: colors.liveInk, dot: WEB_EXTRA.dotShipped },
  red: { bg: WEB_EXTRA.dangerSoft, bd: WEB_EXTRA.chipBlocked, fg: colors.danger, dot: WEB_EXTRA.dotBlocked },
  flat: { bg: WEB_EXTRA.sunken, bd: 'transparent', fg: colors.mute },
  setup: { bg: 'transparent', bd: colors.line, fg: colors.faint },
};
/** `.ch`: 22px chip, radius 6, 12px. `dot` adds the 8px status dot. */
export function Chip({ tone = 'default', dot, children, mono, onPress, style }: { tone?: ChipTone; dot?: boolean; children: ReactNode; mono?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const c = CHIP[tone];
  const body = (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 22, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: c.bd, borderStyle: tone === 'setup' ? 'dashed' : 'solid', backgroundColor: c.bg, alignSelf: 'flex-start' }, style]}>
      {dot && c.dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.dot }} /> : null}
      <Tx s={12} mono={mono} lh={1} style={{ color: c.fg }}>{children}</Tx>
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button">{body}</Pressable> : body;
}
export const Dot = ({ tone, size = 8, style }: { tone: 'idea' | 'bld' | 'shp' | 'red' | 'or' | 'ink'; size?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: { idea: WEB_EXTRA.dotIdea, bld: WEB_EXTRA.dotBuilding, shp: WEB_EXTRA.dotShipped, red: WEB_EXTRA.dotBlocked, or: colors.accent, ink: colors.ink }[tone] }, style]} />
);

type BtnSize = 'sm' | 'md' | 'lg';
const BTN: Record<BtnSize, { h: number; px: number; fs: number; r: number }> = { sm: { h: 28, px: 10, fs: 12, r: 7 }, md: { h: 32, px: 12, fs: 13, r: 8 }, lg: { h: 40, px: 16, fs: 14, r: 10 } };
/** `.bt`: the design's button. primary = ink, default = white with a strong border, ghost = no border. */
export function Btn({ children, onPress, kind = 'default', size = 'md', icon, disabled, danger, style, accessibilityLabel, full, soft }: {
  children?: ReactNode; onPress?: () => void; kind?: 'default' | 'primary' | 'ghost'; size?: BtnSize; icon?: ReactNode; disabled?: boolean; danger?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; /** Quiet press feedback (a 150ms colour fade and a 0.98 press), used by the setup flow. */ soft?: boolean; full?: boolean;
}) {
  const b = BTN[size];
  const nested = useContext(InsidePress); // a button inside a clickable card is a link role (a <button> can't hold a <button>)
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole={nested ? 'link' : 'button'} accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: !!disabled }}
      style={(st) => {
        const h = !!(st as { hovered?: boolean }).hovered && !disabled;
        const soften = soft ? { transitionProperty: 'background-color, transform', transitionDuration: '150ms', transitionTimingFunction: 'ease-in-out', transform: [{ scale: (st as { pressed?: boolean }).pressed && !disabled ? 0.98 : 1 }] } : null;
        const bg = kind === 'primary' ? (h ? pick('#34302A', '#FFFFFF') : colors.ink) : kind === 'ghost' ? (h ? WEB_EXTRA.sunken : 'transparent') : h ? WEB_EXTRA.sunken : colors.surface;
        return [{ height: b.h, paddingHorizontal: b.px, borderRadius: b.r, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: kind === 'primary' ? colors.ink : kind === 'ghost' ? 'transparent' : danger ? WEB_EXTRA.chipBlocked : WEB_EXTRA.borderStrong, backgroundColor: bg, opacity: disabled ? 0.4 : 1, alignSelf: full ? 'stretch' : 'flex-start' }, soften, style] as StyleProp<ViewStyle>;
      }}>
      {icon}
      {typeof children === 'string' ? <Tx s={b.fs} w={500} tone={kind === 'primary' ? 'white' : danger ? 'red' : 'ink'} lh={1}>{children}</Tx> : children}
    </Pressable>
  );
}

/** `.pb`: the 6px progress bar. */
export function Bar({ pct, tone = 'ink' }: { pct: number; tone?: 'ink' | 'or' | 'gr' }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', borderRadius: 3, backgroundColor: tone === 'or' ? colors.accent : tone === 'gr' ? WEB_EXTRA.dotShipped : colors.ink }} />
    </View>
  );
}

/** `.tg`: the 34×20 toggle. */
export function Toggle({ on, onPress, label }: { on: boolean; onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={'switch' as never} aria-checked={on} accessibilityLabel={label}
      style={{ width: 34, height: 20, borderRadius: 10, backgroundColor: on ? colors.ink : WEB_EXTRA.borderStrong, justifyContent: 'center' }}>
      <View style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.surface }} />
    </Pressable>
  );
}

/** `.kbd`: a keyboard key hint. */
export const Kbd = ({ children }: { children: ReactNode }) => (
  <View style={{ minWidth: 20, height: 20, paddingHorizontal: 5, borderWidth: 1, borderBottomWidth: 2, borderColor: WEB_EXTRA.borderStrong, borderRadius: 5, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
    <Tx mono s={12} w={500} tone="ink3" lh={1}>{children}</Tx>
  </View>
);

/** `.nv` style link row used inside pages (not the sidebar). */
export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;

export type { ComponentType };
