import { Check, Circle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { BADGES } from '@/lib/badges';
import { httpsLink } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { badgeReason, canShip, rosterLine, shipChecks, useShipPreview } from '@/lib/ship';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import type { Project, User } from '@/types';

const MAX = 280;
export const BUILT_MAX = 1500;

/**
 * Ship a project: it gets a public showcase (goal, what was built, links, team and each person's verified work), and everyone with
 * acknowledged work gets the Verified Builder badge. The founder sees exactly who that is, and why anyone is left out, before shipping.
 */
export function ShipSheet({ project, users, visible, onClose, onShipped }: { project: Project; users: User[]; visible: boolean; onClose: () => void; onShipped?: () => void }) {
  const [note, setNote] = useState(''); const [built, setBuilt] = useState(''); const [live, setLive] = useState(project.demoUrl ?? ''); const [liveError, setLiveError] = useState<string | undefined>(); const [busy, setBusy] = useState(false);
  const preview = useShipPreview(project.id, visible && !!project.sprintStartedAt);
  useEffect(() => { if (visible) { setLive(project.demoUrl ?? ''); setLiveError(undefined); } }, [visible, project.demoUrl]);

  const liveLink = live.trim() ? httpsLink(live) : null;
  const checks = shipChecks(project, liveLink ?? undefined);
  const ready = canShip(project, liveLink ?? undefined) && !!note.trim();
  const rows = preview.data ?? [];

  const ship = async () => {
    if (busy || !ready) return;
    if (live.trim() && !liveLink) { warn(); setLiveError('That doesn’t look like a valid link.'); return; }
    setBusy(true);
    try {
      if (liveLink && liveLink !== project.demoUrl) await actions.setProjectDemoUrl(project.id, liveLink);
      await actions.shipProject(project.id, note.trim(), built.trim());
      success();
      toast.show({ title: `${project.name} shipped 🚀`, message: 'Its showcase is live, and everyone who took part has their credit.' });
      onClose(); onShipped?.();
    } catch (e) { warn(); Alert.alert('Couldn’t ship', friendlyMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Ship this project">
      <View className="gap-4">
        <Text variant="soft" className="-mt-2 text-[14.5px] leading-[21px]">The project gets a public showcase everyone on the team can share. Everyone gets a permanent “Shipped” credit{project.sprintStartedAt ? `, and those with acknowledged work get the ${BADGES.builder_30.label} badge` : ''}.</Text>

        <View className="gap-2.5">
          {checks.map((c) => (
            <View key={c.key} className="flex-row items-center gap-3">
              <View className={`h-6 w-6 items-center justify-center rounded-full ${c.ok ? 'bg-live' : 'border border-line'}`}>{c.ok ? <Check size={14} color={colors.onInk} strokeWidth={3} /> : <Circle size={10} color={colors.faint} />}</View>
              <Text variant="soft" className={`flex-1 text-[14.5px] ${c.ok ? '' : 'text-mute'}`}>{c.label}</Text>
            </View>
          ))}
        </View>
        <Field label="Live product link" value={live} onChangeText={(v) => { setLive(v); setLiveError(undefined); }} placeholder="e.g. yourproject.app" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={liveError} hint={project.githubUrl ? undefined : 'A live link or a code repository is enough.'} />

        {project.sprintStartedAt ? (
          <View className="gap-1">
            <Text variant="strong" className="text-[14px] text-mute">The team</Text>
            <View className="rounded-[16px] border border-line bg-surface px-3.5">
              {rows.length === 0 ? <Text variant="meta" className="py-3.5 text-[13px]">{preview.isLoading ? 'Checking who took part…' : 'The team will appear here.'}</Text> : null}
              {rows.map((r, i) => {
                const u = users.find((x) => x.id === r.userId); const line = rosterLine({ summary: r.summary, built: r.built, role: r.isOwner ? 'Founder' : r.roleTitle }); const why = badgeReason(r, false);
                return (
                  <View key={r.userId} className={`flex-row items-start gap-3 py-3 ${i > 0 ? 'border-t border-line' : ''}`}>
                    {u ? <Avatar user={u} size={34} /> : null}
                    <View className="flex-1">
                      <Text variant="strong" className="text-[14.5px]" numberOfLines={1}>{u?.name ?? 'Teammate'}{r.isOwner ? ' · Founder' : ''}</Text>
                      <Text variant="soft" className="mt-0.5 text-[13px] leading-[18px]" numberOfLines={2}>{line.text || 'Nothing written yet'}</Text>
                      {line.source !== 'own' && !r.isOwner ? <Text variant="caption" className="mt-0.5 text-[12px]">They can add their own words from the workspace.</Text> : null}
                    </View>
                    <View style={{ borderColor: why ? '#B4530966' : '#2E7D4F66', backgroundColor: why ? '#B4530918' : '#2E7D4F18' }} className="max-w-[120px] rounded-lg border px-2 py-1">
                      <Text variant="caption" style={{ color: why ? colors.idea : colors.live }} className="text-[12px] font-semibold">{why ?? 'Gets the badge'}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        <Field label="What did you ship, and who is it for?" help="A sentence or two: what it does and who uses it." multiline value={note} onChangeText={setNote} maxLength={MAX} counter={MAX} />
        <Field label="What the team actually built (optional)" multiline value={built} onChangeText={setBuilt} maxLength={BUILT_MAX} counter={BUILT_MAX} help="Shown on the showcase next to the original goal. You can edit it later." />
        <Button label={busy ? 'Shipping…' : 'Ship it'} full disabled={busy || !ready} onPress={ship} />
      </View>
    </Sheet>
  );
}
