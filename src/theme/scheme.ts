import type { Scheme, ThemeMode } from '@/theme/themeResolve';

/** Phones always render the light theme. The website's dark mode lives in scheme.web.ts. */
export const scheme: Scheme = 'light';
export const themeMode: ThemeMode = 'light';
export const setThemeMode = (_mode: ThemeMode): void => {};

/** A colour that is `light` everywhere except the website's dark mode. Phones and light mode are unchanged. */
export const pick = <T>(light: T, _dark: T): T => light;
