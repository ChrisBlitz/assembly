import { useDialogLabel } from '@/lib/dialogLabel';
import { textScale } from '@/lib/textScale';
import { router, type Href } from 'expo-router';
import { Bell, Compass, Home, Inbox, Layers, Search, SlidersHorizontal, User } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ComponentType } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { closePalette, onPalette } from '@/lib/commandPalette';
import { setFilters } from '@/lib/exploreFilters';
import { scoreProject } from '@/lib/recommend';
import { searchScore, tokenize } from '@/lib/search';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

type Item = { key: string; label: string; hint?: string; Icon: ComponentType<{ size?: number; color?: string }>; run: () => void; section: string };

/**
 * ⌘K / Ctrl+K: find a project by name (with your match %), search Discover for what you typed, or go somewhere.
 * Arrow keys move, Enter picks, Esc closes. Projects and scores are the real ones (the same scoring as Discover).
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  useEffect(() => onPalette((o) => { setOpen(o); if (o) { setQ(''); setAt(0); setTimeout(() => input.current?.focus(), 30); } }), []);

  const go = (href: string) => () => { closePalette(); router.navigate(href as Href); };
  const items = useMemo<Item[]>(() => {
    const term = q.trim().toLowerCase();
    const found = term ? projects.filter((p) => p.name.toLowerCase().includes(term) || searchScore(p, tokenize(term)) != null).slice(0, 5) : [];
    const mine = (id: string) => projects.find((p) => p.id === id);
    const out: Item[] = found.map((p) => {
      const sc = scoreProject(p, me, applications).score;
      const member = p.ownerId === me.id || p.team.some((t) => t.userId === me.id);
      return { key: `p:${p.id}`, section: 'Projects', label: p.name, hint: sc > 0 ? `${sc}%` : member ? 'Your team' : undefined, Icon: Layers, run: go(member ? `/workspace/${p.id}` : `/project/${p.id}`) };
    });
    if (term) out.push({ key: 'search', section: 'Projects', label: `Search “${q.trim()}” in Discover`, Icon: Search, run: () => { closePalette(); setFilters({ query: q.trim(), categories: [] }); router.navigate('/discover'); } });
    const nav: Item[] = [
      { key: 'g-home', section: 'Go to', label: 'Home', Icon: Home, run: go('/') }, { key: 'g-disc', section: 'Go to', label: 'Discover', Icon: Compass, run: go('/discover') },
      { key: 'g-inbox', section: 'Go to', label: 'Inbox', Icon: Inbox, run: go('/inbox') }, { key: 'g-notif', section: 'Go to', label: 'Notifications', Icon: Bell, run: go('/notifications') },
      { key: 'g-prof', section: 'Go to', label: 'Profile', Icon: User, run: go('/profile') }, { key: 'g-set', section: 'Go to', label: 'Settings', Icon: SlidersHorizontal, run: go('/edit-profile') },
      { key: 'g-prog', section: 'Go to', label: 'My progress', Icon: User, run: go('/progress') },
      ...projects.filter((p) => (p.ownerId === me.id || p.team.some((t) => t.userId === me.id)) && !p.shippedAt).slice(0, 4).map((p): Item => ({ key: `g-${p.id}`, section: 'Go to', label: `${p.name} workspace`, Icon: Layers, run: go(`/workspace/${mine(p.id)!.id}`) })),
    ].filter((i) => !term || i.label.toLowerCase().includes(term));
    return [...out, ...nav];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, projects, me, applications]);

  const labelRef = useDialogLabel('Command palette', open);
  if (!open) return null;
  const sel = Math.min(at, Math.max(0, items.length - 1));
  const onKey = (e: unknown) => {
    const k = (e as { nativeEvent: { key: string }; preventDefault: () => void }).nativeEvent.key; const ev = e as { preventDefault: () => void };
    if (k === 'ArrowDown') { ev.preventDefault(); setAt((n) => Math.min(items.length - 1, n + 1)); }
    else if (k === 'ArrowUp') { ev.preventDefault(); setAt((n) => Math.max(0, n - 1)); }
    else if (k === 'Enter') { ev.preventDefault(); items[sel]?.run(); }
    else if (k === 'Escape') { ev.preventDefault(); closePalette(); }
  };
  const sections = ['Projects', 'Go to'].filter((s) => items.some((i) => i.section === s));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={closePalette}>
      <View style={{ flex: 1, alignItems: 'center', paddingTop: 110, backgroundColor: 'rgba(23,23,26,0.38)' }}>
        <Pressable accessibilityLabel="Close" onPress={closePalette} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View ref={labelRef as never} style={{ width: '100%', maxWidth: 560, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 40, shadowOffset: { width: 0, height: 16 } }}>
          <View className="flex-row items-center gap-3 border-b border-line px-4" style={{ height: 52 }}>
            <Search size={17} color={colors.faint} />
            <TextInput ref={input} value={q} onChangeText={(v) => { setQ(v); setAt(0); }} onKeyPress={onKey} placeholder="Search projects or jump to a page" placeholderTextColor={colors.faint} accessibilityLabel="Search"
              style={{ flex: 1, fontFamily: 'Geist_400Regular', fontSize: 16 * textScale, color: colors.ink, outlineStyle: 'none' as never }} />
            <View className="rounded-md border border-line px-1.5 py-0.5"><Text variant="caption" className="font-mono text-[11px]">esc</Text></View>
          </View>
          <View style={{ maxHeight: 380, padding: 8 }}>
            {items.length === 0 ? <Text variant="caption" className="p-4 text-[13.5px]">Nothing found.</Text> : null}
            {sections.map((s) => (
              <View key={s}>
                <Text variant="label" className="px-3 pb-1.5 pt-3">{s}</Text>
                {items.filter((i) => i.section === s).map((i) => {
                  const idx = items.indexOf(i); const on = idx === sel;
                  return (
                    <Pressable key={i.key} onPress={i.run} onHoverIn={() => setAt(idx)} accessibilityRole="button" accessibilityLabel={i.label}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, height: 40, borderRadius: 9, backgroundColor: on ? WEB_EXTRA.sunken : 'transparent' }}>
                      <View style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}><i.Icon size={13} color={colors.mute} /></View>
                      <Text variant="strong" className="flex-1 text-[14.5px] font-medium" numberOfLines={1}>{i.label}</Text>
                      {i.hint ? <View style={{ backgroundColor: i.hint.endsWith('%') ? colors.accentSoft : 'transparent', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1 }}><Text variant="strong" style={{ color: i.hint.endsWith('%') ? colors.accentInk : colors.faint }} className="text-[12.5px] font-semibold">{i.hint}</Text></View> : null}
                      {on ? <View className="rounded-md border border-line px-1.5 py-0.5"><Text variant="caption" className="font-mono text-[11px]">↵</Text></View> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
