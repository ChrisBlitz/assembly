import { router, usePathname } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { IconRail, SubNav, TopBar, TopBarProvider } from '@/components/web/Sidebar';
import { useShell } from '@/lib/layout';
import { openPalette } from '@/lib/commandPalette';
import { requestSearchFocus } from '@/lib/searchFocus';
import { CommandPalette } from '@/components/web/CommandPalette';
import { installErrorReporting } from '@/lib/errorReport';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';
import { scheme } from '@/theme/scheme';
import { webCss } from '@/theme/webTokens';

/**
 * Browser frame: a persistent sidebar beside the page on desktop (an icon rail on tablets), nothing extra on phone-sized
 * windows. The children (the router's Stack) always sit in the same place in the tree, so resizing the window or
 * signing in never remounts the navigator or loses where you are.
 */
const CSS = `
html { color-scheme: ${scheme}; }
html, body { background: ${colors.bg}; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
/* Visible keyboard focus for everything you can tab to (mouse clicks don't show it). */
[role="button"]:focus-visible, [role="link"]:focus-visible, [role="tab"]:focus-visible, [role="switch"]:focus-visible, [role="checkbox"]:focus-visible, [role="region"][tabindex="0"]:focus-visible, a:focus-visible {
  outline: 2px solid ${colors.ink} !important; outline-offset: 2px; border-radius: 10px;
}
[role="button"], [role="link"], [role="tab"] { cursor: pointer; transition: background-color .14s ease, border-color .14s ease, opacity .14s ease; }
/* Cards you can open: the border firms up on hover, no movement. */
.assembly-card { transition: border-color .14s ease; }
[role="button"]:hover .assembly-card, [role="link"]:hover .assembly-card { border-color: ${colors.faint} !important; }
/* Moving between pages: the new page eases in (fade and a short rise) instead of snapping. */
@keyframes assembly-page-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.assembly-page-in { animation: assembly-page-in .26s cubic-bezier(.2,.7,.2,1) both; }
/* People who ask their system for less motion get none. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; }
}
/* "Skip to content": the first Tab stop, hidden until it has focus. */
.assembly-skip { position: fixed; left: 12px; top: -64px; z-index: 100000; background: ${colors.ink}; color: ${colors.onInk}; padding: 10px 16px; border-radius: 8px; font: 500 14px/20px Geist_500Medium, system-ui, sans-serif; text-decoration: none; }
#assembly-page:focus { outline: none; }
.assembly-skip:focus { top: 12px; outline: 2px solid ${colors.onInk}; outline-offset: -4px; }
/* Quiet scrollbars that match the warm palette. */
* { scrollbar-width: thin; scrollbar-color: ${colors.line} transparent; }
*::-webkit-scrollbar { width: 10px; height: 10px; }
*::-webkit-scrollbar-thumb { background: ${colors.line}; border-radius: 10px; border: 3px solid transparent; background-clip: content-box; }
*::-webkit-scrollbar-thumb:hover { background: ${colors.faint}; background-clip: content-box; }
input::placeholder, textarea::placeholder { color: ${colors.faint}; }
`;

/**
 * Email links (sign-up confirmation, magic links) land on the site with a session in the address:
 *   https://…/sign-in?mode=in#access_token=…&refresh_token=…&type=signup
 * Sign the person in with it and take the tokens out of the address bar and history straight away. Password-reset
 * and GitHub links are handled by their own pages (/reset-password, /github-linked).
 */
let tokensInAddress = false;
if (typeof window !== 'undefined' && window.location.hash.includes('access_token') && !/^\/(reset-password|github-linked)/.test(window.location.pathname)) {
  const q = new URLSearchParams(window.location.hash.slice(1));
  const access_token = q.get('access_token'), refresh_token = q.get('refresh_token');
  tokensInAddress = true;
  if (access_token && refresh_token && q.get('type') !== 'recovery') void supabase.auth.setSession({ access_token, refresh_token }).catch(() => {});
}

// The address the browser opened with, read before the router redirects a signed-out visitor to sign-in.
const OPENED_AT = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/';
const AUTH_PAGES = /^\/(sign-in|welcome|reset-password|legal|github-linked|onboarding)(\/|\?|$)/;
const RETURN_KEY = 'assembly.returnTo';
let captured = false; // only the address the tab opened with (not again after a later sign-out)

/**
 * Signing in from a shared link: someone opens /project/123 signed out, is sent to sign-in, and after signing in
 * (and onboarding, if new) lands back on /project/123 instead of Home. Kept in sessionStorage, so only for this tab.
 */
function useReturnAfterSignIn(enabled: boolean) {
  useEffect(() => {
    try {
      if (!enabled) {
        if (!captured && OPENED_AT !== '/' && !AUTH_PAGES.test(OPENED_AT)) sessionStorage.setItem(RETURN_KEY, OPENED_AT);
        captured = true;
        return;
      }
      captured = true;
      const to = sessionStorage.getItem(RETURN_KEY);
      sessionStorage.removeItem(RETURN_KEY);
      if (to && to !== window.location.pathname + window.location.search) router.replace(to as never);
    } catch { /* storage blocked: just stay on Home */ }
  }, [enabled]);
}

function useWebGlobals(enabled: boolean) {
  useEffect(() => { installErrorReporting(); }, []);
  // After the router has taken the opening address, drop the tokens.
  useEffect(() => {
    if (!tokensInAddress) return;
    tokensInAddress = false;
    // Through the router, so the fragment leaves its state too (it rewrites the address from that state).
    const t = setTimeout(() => router.replace((window.location.pathname + window.location.search) as never), 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (document.getElementById('assembly-web-css')) return;
    const el = document.createElement('style');
    el.id = 'assembly-web-css';
    el.textContent = CSS + '\n' + webCss;
    document.head.appendChild(el);
  }, []);

  // The skip link (signed-in pages): jumps past the sidebar to the page itself.
  useEffect(() => {
    if (!enabled) return;
    const a = document.createElement('a');
    a.href = '#assembly-page'; a.className = 'assembly-skip'; a.textContent = 'Skip to content';
    a.addEventListener('click', (e) => {
      e.preventDefault(); // a plain anchor would rewrite the address the router owns
      const main = document.getElementById('assembly-page');
      if (main) { main.setAttribute('tabindex', '-1'); main.focus(); }
    });
    document.body.insertBefore(a, document.body.firstChild);
    return () => { a.remove(); };
  }, [enabled]);

  // ⌘K / Ctrl+K anywhere, or "/" outside a text field: jump to the project search.
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openPalette(); }
      else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); router.navigate('/discover'); requestSearchFocus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

export function AppFrame({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { wide, desktop } = useShell();
  useWebGlobals(enabled);
  useReturnAfterSignIn(enabled);
  const show = enabled && wide;
  const path = usePathname();
  // Replay the entrance each time the page changes (not on query-only changes such as switching a tab filter).
  useEffect(() => {
    const el = document.getElementById('assembly-page');
    if (!el) return;
    el.classList.remove('assembly-page-in');
    void el.offsetWidth;
    el.classList.add('assembly-page-in');
  }, [path]);
  return (
    <TopBarProvider>
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      {show ? <IconRail /> : null}
      {show && desktop ? <SubNav /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {show ? <TopBar /> : null}
        {show ? <CommandPalette /> : null}
        <View nativeID="assembly-page" accessibilityRole={'main' as never} style={{ flex: 1, minHeight: 0 }}>{children}</View>
      </View>
    </View>
    </TopBarProvider>
  );
}
