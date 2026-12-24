import { parseMode, resolveScheme, type Scheme, type ThemeMode } from '@/theme/themeResolve';

const KEY = 'assembly.theme';
const deviceIsDark = () => { try { return !!window.matchMedia?.('(prefers-color-scheme: dark)').matches; } catch { return false; } };
const saved = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };

/** What the person chose (Light, Dark or Match my device), read once when the page loads. */
export const themeMode: ThemeMode = parseMode(saved());
/** What is actually shown. Decided before anything renders (theme/webTokens.web.ts uses it). */
export const scheme: Scheme = resolveScheme(themeMode, deviceIsDark());

/** Remember the choice and reload, so every screen starts again with the right colours (no half-switched pages). */
export function setThemeMode(mode: ThemeMode): void {
  try { window.localStorage.setItem(KEY, mode); } catch { /* storage blocked: the choice lasts only until reload */ }
  window.location.reload();
}

// If "Match my device" is on and the device switches between light and dark, follow it.
if (themeMode === 'system') {
  try { window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (resolveScheme('system', e.matches) !== scheme) window.location.reload(); }); } catch { /* old browser: no live follow */ }
}

/** A colour that is `light` everywhere except the website's dark mode. */
export const pick = <T>(light: T, dark: T): T => (scheme === 'dark' ? dark : light);
