/** Pure rules for choosing light or dark. No browser access here, so it is shared with phones and easy to test. */
export type ThemeMode = 'light' | 'dark' | 'system';
export type Scheme = 'light' | 'dark';

/** What a person gets before they choose: follow their device. Change this one line to change the default. */
export const DEFAULT_MODE: ThemeMode = 'light';

export const isMode = (v: unknown): v is ThemeMode => v === 'light' || v === 'dark' || v === 'system';

/** The saved choice, or the default when nothing valid is saved. */
export const parseMode = (saved: string | null | undefined): ThemeMode => (isMode(saved) ? saved : DEFAULT_MODE);

/** The scheme actually shown: an explicit choice wins; "system" follows the device. */
export const resolveScheme = (mode: ThemeMode, deviceIsDark: boolean): Scheme => (mode === 'system' ? (deviceIsDark ? 'dark' : 'light') : mode);
