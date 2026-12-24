import { router, useLocalSearchParams } from 'expo-router';
import { ImagePlus, Rocket, Trash2 } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromProject, SECTIONS, toInput, validate, validateAll, type ProjectDraft } from '@/components/project-form/draft';
import { BasicsSection, LinksSection, StackSection, TeamSection } from '@/components/project-form/sections';
import { CollabFields } from '@/components/CollabFields';
import { ShipSheet } from '@/components/ShipSheet';
import { CoverArt } from '@/components/ui/CoverArt';
import { pickImage, uploadCover } from '@/lib/images';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { Section } from '@/components/ui/Section';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { FileQuestion } from 'lucide-react-native';
import { colors } from '@/theme';
import { usePage, usePageTitle, useBarInset } from '@/lib/layout';

export default function EditProject() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const body = usePage('reading', false);
  const bar = useBarInset('reading');
  const me = useStore((s) => s.me);
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  usePageTitle(project ? `Edit · ${project.name}` : 'Edit project');
  const apps = useStore((s) => s.applications);
  const users = useStore((s) => s.users);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Snapshot once: later realtime refreshes must not clobber what the owner is typing.
  const initial = useMemo(() => (project ? fromProject(project, apps) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<ProjectDraft | null>(initial);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);

  if (!project || !draft || !initial) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton />
        <EmptyState icon={FileQuestion} title="Project not found" body="It may have been removed." actionLabel="Back" onAction={() => router.back()} />
      </View>
    );
  }
  if (project.ownerId !== me.id) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton />
        <EmptyState icon={FileQuestion} title="Only the owner can edit" body="Ask the project owner to make changes." actionLabel="Back" onAction={() => router.back()} />
      </View>
    );
  }

  const patch = (p: Partial<ProjectDraft>) => setDraft((d) => ({ ...d!, ...p }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const errors = attempted ? validateAll(draft) : {};
  const errorCount = Object.keys(errors).length;

  const leave = () => {
    if (!dirty) return router.back();
    Alert.alert('Discard changes?', 'Your edits haven’t been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  };

  const save = async () => {
    if (busy) return;
    const bad = validateAll(draft);
    if (Object.keys(bad).length) { warn(); setAttempted(true); scroll.current?.scrollTo({ y: 0, animated: true }); return; }
    setBusy(true);
    try {
      await actions.updateProject(project.id, toInput(draft));
      success();
      toast.show({ title: 'Project updated', message: project.name });
      router.back();
    } catch (e) {
      warn();
      Alert.alert('Couldn’t save', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert(`Delete “${project.name}”?`, 'This permanently removes the project, its roles, updates and all applications. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete project', style: 'destructive',
        onPress: async () => {
          try {
            await actions.deleteProject(project.id);
            toast.show({ title: 'Project deleted', tone: 'info' });
            router.dismissAll();
            router.navigate('/');
          } catch (e) { Alert.alert('Couldn’t delete', friendlyMessage(e)); }
        },
      },
    ]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="flex-row items-center justify-between px-5 pb-3">
        <BackButton onPress={leave} />
        <Text variant="heading">Edit project</Text>
        <View className="w-10" />
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: 120 }, body]}>
        {errorCount > 0 && <View className="mb-2"><InlineBanner message={`Fix ${errorCount} thing${errorCount === 1 ? '' : 's'} before saving.`} /></View>}

        <Section title="Basics"><BasicsSection draft={draft} patch={patch} errors={errors} projectId={project.id} /></Section>
        <Section title="Stack & stage"><StackSection draft={draft} patch={patch} errors={errors} /></Section>
        <Section title="Team & milestones"><TeamSection draft={draft} patch={patch} errors={errors} allowDone /></Section>
        <Section title="Links"><LinksSection draft={draft} patch={patch} errors={errors} /></Section>

        <Section title="Cover image">
          <View className="gap-3">
            <CoverArt category={draft.category ?? 'Developer Tools'} name={draft.name || 'Project'} uri={draft.coverUrl ?? undefined} height={150} radius={16} />
            <View className="flex-row gap-3">
              <View className="flex-1"><Button label={coverBusy ? 'Uploading…' : draft.coverUrl ? 'Change image' : 'Add image'} variant="secondary" size="sm" disabled={coverBusy} icon={<ImagePlus size={16} color={colors.ink} />}
                onPress={async () => { try { const u = await pickImage([16, 9], 1080); if (!u) return; setCoverBusy(true); patch({ coverUrl: await uploadCover(u) }); } catch (e) { warn(); Alert.alert('Couldn’t upload', friendlyMessage(e)); } finally { setCoverBusy(false); } }} /></View>
              {draft.coverUrl ? <View className="flex-1"><Button label="Remove" variant="ghost" size="sm" onPress={() => patch({ coverUrl: null })} /></View> : null}
            </View>
          </View>
        </Section>

        <Section title="Collaboration">
          <View className="gap-4">
            <View className="flex-row items-center gap-3 rounded-[16px] border border-line bg-surface px-4 py-3">
              <View className="flex-1"><Text variant="strong" className="text-[15px]">Accepting applications</Text><Text variant="caption" className="mt-0.5">Turn off to close recruitment</Text></View>
              <Switch value={draft.recruiting} onValueChange={(v) => patch({ recruiting: v })} trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} />
            </View>
            <CollabFields value={draft} onChange={(p) => patch(p)} />
          </View>
        </Section>

        {!project.shippedAt ? (
          <View className="mt-10 rounded-[16px] border border-live/25 bg-live/5 p-5">
            <View className="flex-row items-center gap-2"><Rocket size={18} color={colors.live} /><Text variant="heading" className="text-live">Ready to ship?</Text></View>
            <Text variant="soft" className="mb-4 mt-1 text-[14.5px] leading-[21px]">Add it to the public showcase and give your whole team a permanent “Shipped” credit.</Text>
            <Button label="Ship project" variant="secondary" onPress={() => setShipOpen(true)} />
          </View>
        ) : (
          <View className="mt-10 rounded-[16px] border border-live/25 bg-live/5 p-5">
            <View className="flex-row items-center gap-2"><Rocket size={18} color={colors.live} /><Text variant="heading" className="text-live">Shipped</Text></View>
            <Text variant="soft" className="mt-1 text-[14.5px]">{project.shippedNote || 'This project is in the showcase.'}</Text>
          </View>
        )}

        <View className="mt-6 rounded-[16px] border border-danger/25 p-5">
          <Text variant="heading" className="text-danger">Danger zone</Text>
          <Text variant="soft" className="mb-4 mt-1">Deleting removes the project for everyone.</Text>
          <Button label="Delete project" variant="danger" icon={<Trash2 size={16} color={colors.danger} />} onPress={remove} />
        </View>
      </ScrollView>

      <ShipSheet project={project} users={users} visible={shipOpen} onClose={() => setShipOpen(false)} />
      <View style={[{ paddingBottom: Math.max(insets.bottom, 16) }, bar]} className="absolute bottom-0 left-0 right-0 flex-row gap-3 border-t border-line bg-bg px-5 pt-3">
        <View className="w-[110px]"><Button label="Cancel" variant="secondary" full onPress={leave} /></View>
        <View className="flex-1"><Button label={busy ? 'Saving…' : dirty ? 'Save changes' : 'No changes'} full disabled={busy || !dirty} onPress={save} /></View>
      </View>
    </KeyboardAvoidingView>
  );
}
