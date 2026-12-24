import { CalendarClock, Lock } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { router } from 'expo-router';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { skillMatch } from '@/lib/match';
import { OPEN_STAGES, introSlots, saveNote, scheduleIntro, setStage, useApplicationNote, whenLabel, noteKey } from '@/lib/pipeline';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { useQueryClient } from '@tanstack/react-query';
import type { Application, ApplicationStage, Project, User } from '@/types';

/**
 * Owner-only tools for one open application: where it is in the process, an intro chat, a private note,
 * and how this person compares with others who applied for the same role. Acceptance and decline stay
 * exactly where they were (the buttons at the bottom of the screen).
 */
export function ApplicantPipeline({ app, applicant, project }: { app: Application; applicant: User; project: Project }) {
  const qc = useQueryClient();
  const apps = useStore((s) => s.applications);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const role = project.roles.find((r) => r.id === app.roleId);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);

  // ── stage ──
  const change = async (stage: ApplicationStage) => {
    if (stage === app.stage || busy) return;
    select(); setBusy(true);
    try { await setStage(app.id, stage); await actions.refresh(); }
    catch (e) { warn(); Alert.alert('Couldn’t update', friendlyMessage(e)); } finally { setBusy(false); }
  };

  // ── private note: saved a moment after you stop typing, and when you leave the box ──
  const noteQ = useApplicationNote(app.id, true);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (noteQ.data !== undefined && !loaded.current) { loaded.current = true; setNote(noteQ.data); } }, [noteQ.data]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const persist = (text: string) => {
    setSaved('saving');
    saveNote(app.id, text).then(() => { qc.setQueryData(noteKey(app.id), text.trim()); setSaved('saved'); }).catch(() => setSaved('error'));
  };
  const onNote = (t: string) => { setNote(t); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => persist(t), 900); };

  // ── history and comparison ──
  const myProjectIds = new Set(projects.filter((p) => p.ownerId === project.ownerId).map((p) => p.id));
  const history = apps.filter((a) => a.applicantId === applicant.id && a.id !== app.id && myProjectIds.has(a.projectId));
  const accepted = history.filter((a) => a.status === 'accepted').length, declined = history.filter((a) => a.status === 'declined').length;
  const rivals = apps.filter((a) => a.roleId === app.roleId && a.status === 'pending');

  return (
    <View className="mt-5 gap-4">
      <View className="gap-3.5 rounded-[16px] border border-line bg-surface p-4">
        <Text variant="strong" className="text-[15px]">Where they are</Text>
        <View className="flex-row flex-wrap gap-2">
          {OPEN_STAGES.map((s) => <Chip key={s.key} size="sm" tone="brand" label={s.label} active={app.stage === s.key} onPress={() => change(s.key)} />)}
        </View>

        {app.interviewAt ? (
          <View className="flex-row items-center gap-3 rounded-xl bg-bg/60 px-3.5 py-3">
            <CalendarClock size={16} color={colors.ink} />
            <View className="flex-1"><Text variant="strong" className="text-[14px]">Intro chat · {whenLabel(app.interviewAt)}</Text>{app.interviewNote ? <Text variant="caption" className="mt-0.5" numberOfLines={2}>{app.interviewNote}</Text> : null}</View>
            <PressableScale onPress={() => setSheet(true)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[13px] text-ink">Change</Text></PressableScale>
          </View>
        ) : (
          <Button label="Schedule an intro chat" variant="secondary" size="sm" icon={<CalendarClock size={14} color={colors.ink} />} onPress={() => setSheet(true)} />
        )}

        <View className="gap-1.5">
          <View className="flex-row items-center gap-1.5"><Lock size={12} color={colors.faint} /><Text variant="caption" className="text-[12px]">Private note · only you can see this. Strengths, questions to ask, how the call went.</Text>
            <Text variant="caption" className="ml-auto text-[12px]">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : saved === 'error' ? 'Couldn’t save' : ''}</Text></View>
          <TextInput value={note} onChangeText={onNote} onBlur={() => { if (timer.current) clearTimeout(timer.current); if (note !== (noteQ.data ?? '')) persist(note); }}
            multiline maxLength={1000} placeholderTextColor={colors.faint} selectionColor={colors.ink} textAlignVertical="top"
            className="min-h-[84px] rounded-xl border border-line bg-bg p-3 text-[14.5px] leading-[20px] text-ink" />
        </View>

        {history.length > 0 ? (
          <Text variant="caption" className="text-[12.5px]">Applied to your projects {history.length} other time{history.length === 1 ? '' : 's'}{accepted ? ` · ${accepted} accepted` : ''}{declined ? ` · ${declined} declined` : ''}</Text>
        ) : null}
      </View>

      {rivals.length > 1 ? (
        <View className="gap-1 rounded-[16px] border border-line bg-surface p-4">
          <Text variant="strong" className="text-[15px]">Others for {role?.title ?? 'this role'}</Text>
          <Text variant="caption" className="mb-1.5 text-[12px]">Side by side, from profile details.</Text>
          {rivals.map((r) => {
            const u = users.find((x) => x.id === r.applicantId);
            if (!u) return null;
            const m = skillMatch(u, role, project);
            const here = r.id === app.id;
            return (
              <PressableScale key={r.id} disabled={here} onPress={() => router.replace(`/applicant/${r.id}`)} to={0.985} haptic={false}>
                <View className={`flex-row items-center gap-3 rounded-xl px-2 py-2.5 ${here ? 'bg-ink/5' : ''}`}>
                  <Avatar user={u} size={32} />
                  <View className="flex-1">
                    <Text variant="strong" className="text-[14px]" numberOfLines={1}>{u.name}{here ? ' (viewing)' : ''}</Text>
                    <Text variant="caption" className="text-[12px]" numberOfLines={1}>{[m ? m.label : null, u.experience === 'Any' ? null : u.experience, `${u.weeklyHours}h/wk`].filter(Boolean).join(' · ')}</Text>
                  </View>
                </View>
              </PressableScale>
            );
          })}
        </View>
      ) : null}

      <IntroSheet visible={sheet} onClose={() => setSheet(false)} app={app} applicant={applicant} project={project} roleTitle={role?.title ?? 'the role'} />
    </View>
  );
}

function IntroSheet({ visible, onClose, app, applicant, project, roleTitle }: { visible: boolean; onClose: () => void; app: Application; applicant: User; project: Project; roleTitle: string }) {
  const [pick, setPick] = useState<Date | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const slots = introSlots();
  useEffect(() => { if (visible) { setPick(app.interviewAt ? new Date(app.interviewAt) : null); setNote(app.interviewNote ?? ''); } }, [visible, app.interviewAt, app.interviewNote]);

  const save = async () => {
    if (!pick || busy) return;
    setBusy(true);
    try {
      await scheduleIntro(app.id, pick, note.trim());
      // The database notifies the applicant of the time.
      await actions.refresh();
      success(); onClose();
    } catch (e) { warn(); Alert.alert('Couldn’t schedule', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try { await scheduleIntro(app.id, null, ''); await actions.refresh(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t clear', friendlyMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Intro chat">
      <View className="gap-4">
        <Text variant="caption">Pick a time. {applicant.name.split(' ')[0]} is notified of the time. Put a meeting link in the note, for example a Discord or Meet link.</Text>
        <View className="flex-row flex-wrap gap-2">
          {slots.map((s) => <Chip key={s.label} size="sm" tone="brand" label={s.label} active={pick?.getTime() === s.at.getTime()} onPress={() => { select(); setPick(s.at); }} />)}
        </View>
        <Field label="Where? · optional" help="A meeting link or where to meet, for example a Discord or Meet link." value={note} onChangeText={setNote} maxLength={200} />
        <View className="flex-row gap-3">
          {app.interviewAt ? <View className="w-[110px]"><Button label="Remove" variant="secondary" full disabled={busy} onPress={clear} /></View> : null}
          <View className="flex-1"><Button label={busy ? 'Sending…' : 'Propose this time'} full disabled={!pick || busy} onPress={save} /></View>
        </View>
      </View>
    </Sheet>
  );
}
