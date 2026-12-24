/** @type {import('tailwindcss').Config} */
// Plain Node can't import the TypeScript theme, so read the palette out of it (one source of truth).
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, 'src/theme/index.ts'), 'utf8');
const light = src.slice(src.indexOf('light: {'), src.indexOf('dark: {'));
const palette = { light: Object.fromEntries([...light.matchAll(/(\w+): '(#[0-9A-Fa-f]{6})'/g)].map((m) => [m[1], m[2]])) };
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  // Colour scheme is fixed by the tokens below (light). Class-based so the web build never tries to follow the OS setting.
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      fontFamily: {
        mono: ['GeistMono_400Regular'],
      },
      // The palette lives in src/theme/index.ts (light + dark variants); this is the light theme the app renders.
      colors: palette.light,
    },
  },
  plugins: [],
};
