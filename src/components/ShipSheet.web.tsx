import { useDialogLabel } from '@/lib/dialogLabel';
import { textScale } from '@/lib/textScale';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Btn, Tx, Up } from '@/components/web/ui';
import { httpsLink } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { warn } from '@/lib/haptics';
import { badgeReason, canShip, shipChecks, useShipPreview } from '@/lib/ship';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import type { Project, User } from '@/types';

import { WEB_EXTRA } from '@/theme/webTokens';
const MAX = 280;
export const BUILT_MAX = 1500;

const box = (focus?: boolean) => ({ borderWidth: 1, borderColor: focus ? colors.ink : WEB_EXTRA.borderStrong, borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 12, fontFamily: 'Geist_400Regular', fontSize: 13.5 * textScale, color: colors.ink } as const);

/** The design's "Ship {project}" dialog: link, what the team built, a checklist, and a plain "This cannot be undone" footer. Same rules as the phone sheet. */
export function ShipSheet({ project, users, visible, onClose, onShipped }: { project: Project; users: User[]; visible: boolean; onClose: () => void; onShipped?: () => void }) {
  const [note, setNote] = useState(''); const [built, setBuilt] = useState(''); const [live, setLive] = useState(project.demoUrl ?? ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | undefined>();
  const [seen, setSeen] = useState(visible);
  if (seen !== visible) { setSeen(visible); if (visible) { setLive(project.demoUrl ?? ''); setErr(undefined); } }
  const preview = useShipPreview(project.id, visible && !!project.sprintStartedAt);
  const liveLink = live.trim() ? httpsLink(live) : null;
  const checks = shipChecks(project, liveLink ?? undefined);
  const ready = canShip(project, liveLink ?? undefined) && !!note.trim();
  const rows = preview.data ?? [];
  const unverified = rows.filter((r) => badgeReason(r, false));

  const labelRef = useDialogLabel(`Ship ${project.name}`, visible);
  const ship = async () => {
    if (busy || !ready) return;
    if (live.trim() && !liveLink) { warn(); setErr('That doesn’t look like a valid link.'); return; }
    setBusy(true);
    try {
      if (liveLink && liveLink !== project.demoUrl) await actions.setProjectDemoUrl(project.id, liveLink);
      await actions.shipProject(project.id, note.trim(), built.trim());
      toast.show({ title: `${project.name} shipped 🚀`, message: 'Its showcase is live, and everyone who took part has their credit.' });
      onClose(); onShipped?.();
    } catch (e) { warn(); Alert.alert('Couldn’t ship', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const Check = ({ ok, children }: { ok: boolean; children: string }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 1, borderColor: ok ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: ok ? colors.ink : colors.surface, alignItems: 'center', justifyContent: 'center' }}>{ok ? <Tx s={11} tone="white" lh={1}>✓</Tx> : null}</View>
      <Tx s={13.5} tone={ok ? 'ink3' : 'ink'} style={ok ? { textDecorationLine: 'line-through' } : undefined}>{children}</Tx>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(27,25,21,.32)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Pressable ref={labelRef as never} onPress={() => {}} accessibilityRole="none" style={{ width: 600, maxWidth: '100%', maxHeight: '100%', backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, shadowColor: '#1B1915', shadowOpacity: 0.18, shadowRadius: 40, shadowOffset: { width: 0, height: 16 }, overflow: 'hidden' }}>
          <View style={{ padding: 20, paddingBottom: 16, gap: 4, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <Tx s={17} w={600}>Ship {project.name}</Tx>
            <Tx s={13} tone="ink2">Only the founder can ship. Shipping closes the roadmap and publishes credits to every profile.</Tx>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 6 }}>
              <Tx s={13} w={500}>Project link</Tx>
              <TextInput value={live} onChangeText={(v) => { setLive(v); setErr(undefined); }} placeholder="e.g. yourproject.app" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Project link" style={[box(), { height: 36 }]} />
              {err ? <Tx s={12} tone="red">{err}</Tx> : null}
            </View>
            <View style={{ gap: 6 }}>
              <Tx s={13} w={500}>What did the team build?</Tx>
              <Tx s={12.5} tone="ink3">What you shipped, and who it is for.</Tx>
              <TextInput value={note} onChangeText={setNote} maxLength={MAX} multiline placeholderTextColor={colors.faint} accessibilityLabel="What did you ship, and who is it for?" style={[box(), { minHeight: 84, paddingVertical: 9, textAlignVertical: 'top' }]} />
              <Tx s={12} tone="ink3">{note.length}/{MAX}</Tx>
            </View>
            <View style={{ gap: 6 }}>
              <Tx s={13} w={500}>The team built (optional)</Tx>
              <Tx s={12.5} tone="ink3">Shown on the showcase next to the original goal.</Tx>
              <TextInput value={built} onChangeText={setBuilt} maxLength={BUILT_MAX} multiline placeholderTextColor={colors.faint} accessibilityLabel="What the team actually built (optional)" style={[box(), { minHeight: 64, paddingVertical: 9, textAlignVertical: 'top' }]} />
            </View>
            <View style={{ gap: 9 }}>
              <Up>Before you ship</Up>
              {checks.map((c) => <Check key={c.key} ok={c.ok}>{c.label}</Check>)}
              {project.sprintStartedAt ? rows.map((r) => {
                const u = users.find((x) => x.id === r.userId); const why = badgeReason(r, false);
                return <Check key={r.userId} ok={!why}>{why ? `${u?.name ?? 'A teammate'}: ${why}. They will be credited without verification.` : `${u?.name ?? 'A teammate'} gets the Verified Builder badge`}</Check>;
              }) : null}
              {project.sprintStartedAt && unverified.length === 0 && rows.length === 0 ? <Tx s={13} tone="ink3">{preview.isLoading ? 'Checking who took part…' : 'The team will appear here.'}</Tx> : null}
            </View>
          </ScrollView>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.line }}>
            <Tx s={13} tone="ink2">This cannot be undone.</Tx>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn onPress={onClose}>Cancel</Btn>
              <Btn kind="primary" disabled={busy || !ready} onPress={ship}>{busy ? 'Shipping…' : 'Ship project'}</Btn>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
