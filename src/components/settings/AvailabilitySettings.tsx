import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { absenceLabel, isoDate, useAbsenceActions, useCollabHours, usePlannedAbsences } from '@/lib/availability';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { PUSH_GROUPS, useEmailPref, useNotifPrefs } from '@/lib/notifPrefs';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';

import { WEB_EXTRA } from '@/theme/webTokens';
const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const fmt = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

/** Push notifications by kind. In-app notifications always arrive; this only decides which ones also buzz your phone. */
export function NotificationSettings() {
  const { muted, setMuted, error } = useNotifPrefs();
  const email = useEmailPref();
  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-2xl border border-line bg-surface">
        {PUSH_GROUPS.map((g, i) => (
          <View key={g.key} className={`flex-row items-center gap-3 px-4 py-3 ${i ? 'border-t border-hairline' : ''}`}>
            <View className="flex-1"><Text variant="strong" className="text-[14.5px]">{g.label}</Text><Text variant="caption" className="text-[12.5px]">{g.hint}</Text></View>
            <Switch accessibilityLabel={`Push for ${g.label}`} value={!muted.includes(g.key)} onValueChange={(on) => setMuted(g.key, !on).catch((e) => { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); })}
              trackColor={{ true: colors.ink, false: WEB_EXTRA.borderStrong }} thumbColor={colors.surface} />
          </View>
        ))}
        {email.available ? (
          <View className="flex-row items-center gap-3 border-t border-hairline px-4 py-3">
            <View className="flex-1"><Text variant="strong" className="text-[14.5px]">Email me when something needs me</Text><Text variant="caption" className="text-[12.5px]">Applications, invitations, task reviews and decisions about your account. Never your messages. Off until you switch it on.</Text></View>
            <Switch accessibilityLabel="Email me when something needs me" value={email.on} onValueChange={(on) => email.set(on).catch((e) => { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); })}
              trackColor={{ true: colors.ink, false: WEB_EXTRA.borderStrong }} thumbColor={colors.surface} />
          </View>
        ) : null}
      </View>
      <Text variant="caption" className="text-[12px]">{error ? 'Notification preferences aren’t switched on yet.' : 'Everything still shows in your Inbox. Push needs the phone app.'}</Text>
    </View>
  );
}

/** The hours of your day you like to collaborate, and time you'll be away. Teammates see the absences (and only teammates). */
export function AvailabilitySettings({ userId }: { userId: string }) {
  const { hours, save, error } = useCollabHours(userId);
  const { data: all = [] } = usePlannedAbsences();
  const { add, remove } = useAbsenceActions();
  const mine = all.filter((a) => a.userId === userId);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  if (!loaded && (hours.from !== null || hours.to !== null)) { setLoaded(true); setFrom(hours.from); setTo(hours.to); }
  const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [note, setNote] = useState('');
  const [errs, setErrs] = useState<{ range?: string }>({});

  const saveHours = async () => {
    if ((from === null) !== (to === null) || (from !== null && to !== null && to <= from)) { warn(); Alert.alert('Check your hours', 'Pick a start and an end, with the end later than the start.'); return; }
    try { await save(from, to); success(); toast.show({ title: 'Collaboration hours saved' }); } catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); }
  };
  const addAbsence = async () => {
    const e: { range?: string } = {};
    if (!isoDate(start) || !isoDate(end)) e.range = 'Use dates like 2027-01-05.';
    else if (end < start) e.range = 'The end can’t be before the start.';
    else if ((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000 > 90) e.range = 'Up to 90 days at a time.';
    setErrs(e); if (e.range) { warn(); return; }
    try { await add(userId, start, end, note); success(); setStart(''); setEnd(''); setNote(''); toast.show({ title: 'Absence added. Your teammates can see it.' }); } catch (err) { warn(); Alert.alert('Couldn’t add it', friendlyMessage(err)); }
  };

  return (
    <View className="gap-5">
      <View className="gap-2.5">
        <Text variant="strong" className="text-[13px]">Preferred collaboration hours (your local time)</Text>
        <Text variant="caption" className="text-[12.5px]">Used to work out how much of your day overlaps with teammates.</Text>
        <Text variant="caption" className="text-[12px]">From</Text>
        <View className="flex-row flex-wrap gap-1.5">{HOURS.slice(0, -1).map((h) => <Chip key={h} size="sm" label={fmt(h)} active={from === h} onPress={() => setFrom(from === h ? null : h)} />)}</View>
        <Text variant="caption" className="text-[12px]">To</Text>
        <View className="flex-row flex-wrap gap-1.5">{HOURS.slice(1).map((h) => <Chip key={h} size="sm" label={fmt(h)} active={to === h} onPress={() => setTo(to === h ? null : h)} />)}</View>
        <View className="items-start"><Button label="Save hours" size="sm" variant="secondary" onPress={saveHours} /></View>
        {error ? <Text variant="caption" className="text-[12px]">Collaboration hours aren’t switched on yet.</Text> : null}
      </View>

      <View className="gap-2.5">
        <Text variant="strong" className="text-[13px]">Planned absences</Text>
        <Text variant="caption" className="text-[12.5px]">Exams, travel, a break. Tell the team ahead of time so nobody is surprised.</Text>
        {mine.length ? (
          <View className="overflow-hidden rounded-2xl border border-line bg-surface">
            {mine.map((a, i) => (
              <View key={a.id} className={`flex-row items-center gap-3 px-4 py-3 ${i ? 'border-t border-hairline' : ''}`}>
                <View className="flex-1"><Text variant="strong" className="text-[14px]">{absenceLabel(a)}</Text>{a.note ? <Text variant="caption" className="text-[12.5px]">{a.note}</Text> : null}</View>
                <PressableScale onPress={() => remove(a.id).catch((e) => Alert.alert('Couldn’t remove it', friendlyMessage(e)))} hitSlop={8} haptic={false} accessibilityLabel={`Remove absence ${absenceLabel(a)}`}><Trash2 size={16} color={colors.faint} /></PressableScale>
              </View>
            ))}
          </View>
        ) : null}
        <Field label="From" help="Use the format YYYY-MM-DD." value={start} onChangeText={setStart} placeholder="2027-01-05" autoCapitalize="none" />
        <Field label="To" value={end} onChangeText={setEnd} placeholder="2027-01-12" autoCapitalize="none" error={errs.range} />
        <Field label="Note (optional)" help="Why you are away, so teammates know." value={note} onChangeText={setNote} maxLength={200} />
        <View className="items-start"><Button label="Add absence" size="sm" variant="secondary" disabled={!start || !end} onPress={addAbsence} /></View>
      </View>
    </View>
  );
}
