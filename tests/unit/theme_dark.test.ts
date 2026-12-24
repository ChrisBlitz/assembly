import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MODE, isMode, parseMode, resolveScheme } from '@/theme/themeResolve';
import { DARK_EXTRA, DARK_TOKENS, LIGHT_EXTRA, LIGHT_TOKENS } from '@/theme/webTokens.web';

test('an explicit choice wins; "system" follows the device', () => {
  assert.equal(resolveScheme('light', true), 'light');
  assert.equal(resolveScheme('dark', false), 'dark');
  assert.equal(resolveScheme('system', true), 'dark');
  assert.equal(resolveScheme('system', false), 'light');
});

test('a saved choice is read safely; anything else falls back to the default', () => {
  for (const m of ['light', 'dark', 'system']) assert.equal(parseMode(m), m);
  for (const bad of [null, undefined, '', 'DARK', 'blue', '1']) assert.equal(parseMode(bad), DEFAULT_MODE);
  assert.ok(isMode('system') && !isMode('auto'));
});

test('dark has every colour light has (nothing falls back to a light colour by accident)', () => {
  assert.deepEqual(Object.keys(DARK_TOKENS).sort(), Object.keys(LIGHT_TOKENS).sort());
  assert.deepEqual(Object.keys(DARK_EXTRA).sort(), Object.keys(LIGHT_EXTRA).sort());
  for (const v of [...Object.values(DARK_TOKENS), ...Object.values(DARK_EXTRA)]) assert.match(v, /^#[0-9A-Fa-f]{6}$/);
});

// WCAG contrast
const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const D = DARK_TOKENS;

test('dark text meets WCAG AA (4.5:1) on the canvas, cards and pressed rows', () => {
  for (const [text, ground] of [['ink', 'bg'], ['mute', 'bg'], ['faint', 'bg'], ['ink', 'surface'], ['mute', 'surface'], ['faint', 'surface'], ['ink', 'raised'], ['mute', 'raised'], ['faint', 'raised']] as const)
    assert.ok(ratio(D[text], D[ground]) >= 4.5, `${text} on ${ground}: ${ratio(D[text], D[ground]).toFixed(2)}`);
});

test('dark status and match colours meet AA on their own tints', () => {
  for (const [text, ground] of [['accentInk', 'accentSoft'], ['liveInk', 'liveSoft'], ['warnInk', 'warnSoft'], ['neutralInk', 'neutralSoft'], ['danger', 'bg'], ['danger', 'surface'], ['accent', 'surface']] as const)
    assert.ok(ratio(D[text], D[ground]) >= 4.5, `${text} on ${ground}: ${ratio(D[text], D[ground]).toFixed(2)}`);
});

test('text and icons on an ink surface (primary buttons, badges) stay readable in both themes', () => {
  assert.ok(ratio(LIGHT_TOKENS.onInk, LIGHT_TOKENS.ink) >= 7);
  assert.ok(ratio(D.onInk, D.ink) >= 7, `dark onInk on ink: ${ratio(D.onInk, D.ink).toFixed(2)}`);
});

test('light mode is unchanged: the light tokens and extras still hold the values the app shipped with', () => {
  assert.equal(LIGHT_TOKENS.bg, '#FAF8F4'); assert.equal(LIGHT_TOKENS.ink, '#1B1915'); assert.equal(LIGHT_TOKENS.surface, '#FFFFFF');
  assert.equal(LIGHT_EXTRA.borderStrong, '#D3CEC1'); assert.equal(LIGHT_EXTRA.sunken, '#F3F0E9');
});
