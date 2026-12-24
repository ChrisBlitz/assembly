import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import type { PastProject } from '@/types';

/** Add or edit one piece of past work. Saves immediately. */
export function PastProjectSheet({ visible, initial, onClose }: { visible: boolean; initial?: PastProject; onClose: () => void }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [year, setYear] = useState('');
  const [summary, setSummary] = useState('');
  const [tech, setTech] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(initial?.name ?? ''); setRole(initial?.role ?? ''); setYear(initial?.year ?? '');
    setSummary(initial?.summary ?? ''); setTech(initial?.tech.join(', ') ?? ''); setErrors({});
  }, [visible, initial]);

  const save = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Give it a name.';
    if (year && !/^(19|20)\d{2}$/.test(year.trim())) e.year = 'Use a 4-digit year.';
    setErrors(e);
    if (Object.keys(e).length) { warn(); return; }
    const input = {
      name: name.trim(), role: role.trim(), year: year.trim(), summary: summary.trim(),
      tech: tech.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10),
    };
    setBusy(true);
    try {
      if (initial) await actions.updatePastProject(initial.id, input);
      else await actions.addPastProject(input);
      success();
      onClose();
    } catch (err) {
      warn();
      Alert.alert('Couldn’t save', friendlyMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={initial ? 'Edit project' : 'Add past project'}>
      <>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
          <View className="gap-4 pb-2">
            <Field label="Project" help="What you built." value={name} onChangeText={setName} error={errors.name} maxLength={60} />
            <View className="flex-row gap-3">
              <View className="flex-1"><Field label="Your role" value={role} onChangeText={setRole} placeholder="e.g. Creator" maxLength={40} /></View>
              <View className="w-[110px]"><Field label="Year" value={year} onChangeText={setYear} placeholder="2025" keyboardType="number-pad" maxLength={4} error={errors.year} /></View>
            </View>
            <Field label="What did you ship?" help="Results, users and impact: the proof." multiline value={summary} onChangeText={setSummary} maxLength={220} counter={220} />
            <Field label="Tech" help="Separate with commas." value={tech} onChangeText={setTech} placeholder="e.g. TypeScript, Postgres" autoCapitalize="none" />
          </View>
        </ScrollView>
        <View className="mt-3"><Button label={busy ? 'Saving…' : 'Save'} full disabled={busy} onPress={save} /></View>
      </>
    </Sheet>
  );
}
