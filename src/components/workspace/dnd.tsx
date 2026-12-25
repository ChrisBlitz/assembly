import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { colors } from '@/theme';

// Browser drag-and-drop for the website. (React Native Web does not pass drag events through, so they are attached to the real element.)
// Only imported by web-only files.
type El = HTMLElement & { setAttribute: (k: string, v: string) => void };

/** Wraps something the founder can pick up. Clicking it still works: a drag only starts once the mouse moves. */
export function Draggable({ id, enabled, onStart, onEnd, children }: { id: string; enabled: boolean; onStart: (id: string) => void; onEnd: () => void; children: ReactNode }) {
  const ref = useRef<unknown>(null);
  useEffect(() => {
    const el = ref.current as El | null; if (!el || !enabled || typeof el.addEventListener !== 'function') return;
    const start = (e: DragEvent) => { e.dataTransfer?.setData('text/plain', id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; onStart(id); };
    const end = () => onEnd();
    el.setAttribute('draggable', 'true'); el.addEventListener('dragstart', start); el.addEventListener('dragend', end);
    return () => { el.removeAttribute('draggable'); el.removeEventListener('dragstart', start); el.removeEventListener('dragend', end); };
  }, [id, enabled, onStart, onEnd]);
  return <View ref={ref as never}>{children}</View>;
}

/** A row that things can be dropped on. Tints while a task is held over it. */
export function DropRow({ active, ok = true, onDropTask, className, style, children }: { active: boolean; ok?: boolean; onDropTask: () => void; className?: string; style?: ViewStyle; children: ReactNode }) {
  const ref = useRef<unknown>(null);
  const [over, setOver] = useState(false);
  const drop = useRef(onDropTask);
  useEffect(() => { drop.current = onDropTask; });
  useEffect(() => {
    const el = ref.current as HTMLElement | null; if (!el || !active || typeof el.addEventListener !== 'function') { setOver(false); return; }
    const hover = (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; setOver(true); };
    const leave = (e: DragEvent) => { if (!el.contains(e.relatedTarget as Node | null)) setOver(false); };
    const dropped = (e: DragEvent) => { e.preventDefault(); setOver(false); drop.current(); };
    el.addEventListener('dragover', hover); el.addEventListener('dragleave', leave); el.addEventListener('drop', dropped);
    return () => { el.removeEventListener('dragover', hover); el.removeEventListener('dragleave', leave); el.removeEventListener('drop', dropped); };
  }, [active]);
  return <View ref={ref as never} className={className} style={[style, over ? { backgroundColor: ok ? `${colors.ink}0D` : `${colors.danger}10`, outlineColor: ok ? colors.ink : colors.danger, outlineStyle: 'dashed', outlineWidth: 2, outlineOffset: -2 } as ViewStyle : null]}>{children}</View>;
}
