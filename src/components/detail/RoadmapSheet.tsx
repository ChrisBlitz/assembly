import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { roadmapKey, saveRoadmap, type RoadmapEdit } from '@/lib/roadmap';
import { actions } from '@/lib/store';
import { useQueryClient } from '@tanstack/react-query';
import type { Project } from '@/types';

const SUGGESTED_PHASES = ['Foundation', 'Build', 'Launch'];
const iso = (daysFromNow: number) => { const d = new Date(); d.setDate(d.getDate() + daysFromNow); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pretty = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const DATES = [{ l: 'None', v: null }, { l: '2 weeks', v: 14 }, { l: '1 month', v: 30 }, { l: '2 months', v: 60 }, { l: '3 months', v: 90 }] as const;

/**
 * Owner-only. Edits just the roadmap extras (phase, target date, what a milestone waits on).
 * Adding, renaming and removing milestones stays in Manage Project, so there is one place for each job.
 */
export function RoadmapSheet({ project, visible, onClose }: { project: Project; visible: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [edits, setEdits] = useState<RoadmapEdit[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) setEdits(project.milestones.map((m) => ({ id: m.id, phase: m.phase ?? '', targetOn: m.targetOn ?? null, dependsOn: m.dependsOn ?? null })));
  }, [visible, project.milestones]);

  const set = (id: string, patch: Partial<RoadmapEdit>) => setEdits((l) => l.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const phases = [...new Set([...SUGGESTED_PHASES, ...edits.map((e) => e.phase).filter(Boolean)])];

  const save = async () => {
    setBusy(true);
    try {
      await saveRoadmap(edits);
      await actions.refresh();
      qc.invalidateQueries({ queryKey: roadmapKey(project.id) });
      success(); onClose();
    } catch (e) { warn(); Alert.alert('Couldn’t save the roadmap', friendlyMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Edit roadmap">
      <View className="gap-5">
        <Text variant="caption">Group milestones into phases, give them target dates, and say what has to finish first. All optional.</Text>
        {project.milestones.map((m, i) => {
          const e = edits.find((x) => x.id === m.id);
          if (!e) return null;
          const custom = e.targetOn && !DATES.some((d) => d.v !== null && iso(d.v) === e.targetOn);
          return (
            <View key={m.id} className="gap-3 rounded-2xl border border-line bg-raised p-4">
              <Text variant="strong" className="text-[15px]">{i + 1}. {m.title}</Text>
              <View className="gap-1.5">
                <Text variant="caption" className="text-[12px]">Phase</Text>
                <View className="flex-row flex-wrap gap-2">
                  <Chip size="sm" tone="brand" label="None" active={!e.phase} onPress={() => { select(); set(m.id, { phase: '' }); }} />
                  {phases.map((p) => <Chip key={p} size="sm" tone="brand" label={p} active={e.phase === p} onPress={() => { select(); set(m.id, { phase: p }); }} />)}
                </View>
              </View>
              <View className="gap-1.5">
                <Text variant="caption" className="text-[12px]">Target</Text>
                <View className="flex-row flex-wrap gap-2">
                  {DATES.map((d) => <Chip key={d.l} size="sm" tone="brand" label={d.l} active={d.v === null ? !e.targetOn : e.targetOn === iso(d.v)} onPress={() => { select(); set(m.id, { targetOn: d.v === null ? null : iso(d.v) }); }} />)}
                  {custom ? <Chip size="sm" tone="brand" active label={pretty(e.targetOn!)} /> : null}
                </View>
              </View>
              {i > 0 ? (
                <View className="gap-1.5">
                  <Text variant="caption" className="text-[12px]">Can start after</Text>
                  <View className="flex-row flex-wrap gap-2">
                    <Chip size="sm" tone="brand" label="Anytime" active={!e.dependsOn} onPress={() => { select(); set(m.id, { dependsOn: null }); }} />
                    {project.milestones.slice(0, i).map((o) => <Chip key={o.id} size="sm" tone="brand" label={o.title} active={e.dependsOn === o.id} onPress={() => { select(); set(m.id, { dependsOn: o.id }); }} />)}
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
        <Button label={busy ? 'Saving…' : 'Save roadmap'} full disabled={busy} onPress={save} />
      </View>
    </Sheet>
  );
}
