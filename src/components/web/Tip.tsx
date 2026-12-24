import { createElement, useState, type ReactNode } from 'react';
import { Tx } from '@/components/web/ui';

import { pick } from '@/theme/scheme';
/**
 * A small dark label that appears on hover or keyboard focus. Web only (used by the sidebar and Home).
 * `native` falls back to the browser's own tooltip, for spots inside a scrolling list where a floating label would be clipped.
 */
export function Tip({ label, children, side = 'right', native, wrap, block }: { label: string; children: ReactNode; side?: 'right' | 'below-end'; native?: boolean; wrap?: boolean; block?: boolean }) {
  const [on, setOn] = useState(false);
  if (native) return createElement('div', { title: label, style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } }, children);
  const pos = side === 'right'
    ? { left: '100%', top: '50%', marginLeft: 10, transform: 'translateY(-50%)' }
    : { right: 0, top: '100%', marginTop: 8 };
  return createElement('div', { onMouseEnter: () => setOn(true), onMouseLeave: () => setOn(false), onFocus: () => setOn(true), onBlur: () => setOn(false), onKeyDown: (e: { key: string }) => { if (e.key === 'Escape') setOn(false); }, style: { position: 'relative', display: block ? 'block' : 'flex', flexDirection: 'column', alignItems: 'center' } },
    children,
    on ? createElement('div', { role: 'tooltip', style: { position: 'absolute', ...pos, zIndex: 100, pointerEvents: 'none', background: pick('#1A1813', '#EFEDE8'), borderRadius: 7, padding: '6px 10px', whiteSpace: wrap ? 'normal' : 'nowrap', width: wrap ? 240 : undefined, boxShadow: '0 6px 18px rgba(30,26,18,0.18)' } }, createElement(Tx, { s: 12.5, tone: 'white', lh: 1.4 }, label)) : null);
}
