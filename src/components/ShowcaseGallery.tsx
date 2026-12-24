import { Image } from 'expo-image';
import { ImagePlus, Play, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { pickImage, uploadCover } from '@/lib/images';
import { openUrl } from '@/lib/links';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

const MAX_SHOTS = 6;

/** Screenshots and a demo video link for a shipped project. Anyone sees them; the owner can add and remove. */
export function ShowcaseGallery({ project, isOwner }: { project: Project; isOwner: boolean }) {
  const [busy, setBusy] = useState(false);
  const shots = project.screenshots;
  const canEdit = isOwner && !!project.shippedAt;
  const video = project.demoVideoUrl;
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoDraft, setVideoDraft] = useState('');
  if (!shots.length && !video && !canEdit) return null;

  const saveVideo = async (url: string | null) => {
    const v = url?.trim() ? (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`) : null;
    if (v && !/^https:\/\/\S+\.\S+/.test(v)) { warn(); Alert.alert('That doesn’t look like a link', 'Paste the full link to your video (YouTube, Loom, Vimeo…). It must start with https://'); return; }
    setBusy(true);
    try { await actions.setProjectVideo(project.id, v); success(); setVideoOpen(false); }
    catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); } finally { setBusy(false); }
  };

  const save = async (urls: string[]) => {
    setBusy(true);
    try { await actions.setProjectScreenshots(project.id, urls); success(); }
    catch (e) { warn(); Alert.alert('Couldn’t update', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const add = async () => {
    try {
      const uri = await pickImage([9, 16], 1080);
      if (!uri) return;
      setBusy(true);
      const url = await uploadCover(uri);
      await save([...shots, url]);
    } catch (e) { warn(); Alert.alert('Couldn’t upload', friendlyMessage(e)); setBusy(false); }
  };

  return (
    <View className="gap-3">
      {shots.length || canEdit ? (
        <View className="gap-3">
        <Text variant="section">Screenshots</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
          {shots.map((u) => (
            <View key={u}>
              <Image source={{ uri: u }} style={{ width: 150, height: 266, borderRadius: 16, backgroundColor: colors.surface }} contentFit="cover" transition={150} />
              {canEdit ? (
                <PressableScale onPress={() => save(shots.filter((x) => x !== u))} hitSlop={8} style={{ position: 'absolute', top: 8, right: 8 }}>
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-black/60"><X size={14} color="#fff" /></View>
                </PressableScale>
              ) : null}
            </View>
          ))}
          {canEdit && shots.length < MAX_SHOTS ? (
            <PressableScale onPress={add} disabled={busy}>
              <View style={{ width: 150, height: 266 }} className="items-center justify-center gap-2 rounded-2xl border border-dashed border-line">
                <ImagePlus size={22} color={colors.mute} />
                <Text variant="meta" className="text-[13px]">{busy ? 'Uploading…' : 'Add screenshot'}</Text>
              </View>
            </PressableScale>
          ) : null}
        </ScrollView>
        </View>
      ) : null}

      {video || canEdit ? (
        <View className="gap-2.5">
          {video ? (
            <PressableScale onPress={() => openUrl(video)} to={0.985}>
              <View className="flex-row items-center gap-3.5 rounded-[16px] border border-line bg-surface p-3.5">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-ink"><Play size={18} color={colors.onInk} fill={colors.onInk} /></View>
                <View className="flex-1"><Text variant="strong" className="text-[15px]">Watch the demo</Text><Text variant="caption" className="mt-0.5" numberOfLines={1}>{video.replace(/^https?:\/\//, '')}</Text></View>
              </View>
            </PressableScale>
          ) : null}
          {canEdit ? (
            <PressableScale onPress={() => { setVideoDraft(video ?? ''); setVideoOpen(true); }} hitSlop={8} haptic={false} style={{ alignSelf: 'flex-start' }}>
              <Text variant="strong" className="text-[13.5px] text-ink">{video ? 'Change demo video' : 'Add a demo video link'}</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}

      <Sheet visible={videoOpen} onClose={() => setVideoOpen(false)} title="Demo video">
        <View className="gap-4">
          <Field label="Link" value={videoDraft} onChangeText={setVideoDraft} placeholder="https://youtu.be/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={300} />
          <Text variant="caption">Paste a link to a video hosted on YouTube, Loom, Vimeo or similar. Viewers open it in their browser.</Text>
          <View className="flex-row gap-3">
            {video ? <View className="w-[110px]"><Button label="Remove" variant="secondary" full disabled={busy} onPress={() => saveVideo(null)} /></View> : null}
            <View className="flex-1"><Button label={busy ? 'Saving…' : 'Save'} full disabled={busy || !videoDraft.trim()} onPress={() => saveVideo(videoDraft)} /></View>
          </View>
        </View>
      </Sheet>
    </View>
  );
}
