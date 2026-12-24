import { Globe } from 'lucide-react-native';
import { Switch, View } from 'react-native';
import { Chip } from '@/components/ui/Chip';
import { DropdownField } from '@/components/ui/DropdownField';
import { Text } from '@/components/ui/Text';
import { COMMUNICATION, COUNTRIES, flag, LANGUAGES } from '@/lib/geo';
import { select } from '@/lib/haptics';
import { colors } from '@/theme';

export interface CollabValue { isRemote: boolean; acceptsInternational: boolean; communication: string; languages: string[]; country: string | null }

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 py-2.5">
      <View className="flex-1"><Text variant="strong" className="text-[15px]">{label}</Text>{hint ? <Text variant="caption" className="mt-0.5">{hint}</Text> : null}</View>
      <Switch value={value} onValueChange={(v) => { select(); onChange(v); }} trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} />
    </View>
  );
}

/** How people can take part: remote, international, where, how you talk, which languages. */
export function CollabFields({ value, onChange }: { value: CollabValue; onChange: (p: Partial<CollabValue>) => void }) {
  return (
    <View className="gap-4">
      <View className="rounded-[16px] border border-line bg-surface px-4">
        <Toggle label="Remote friendly" hint="Teammates can join from anywhere" value={value.isRemote} onChange={(v) => onChange({ isRemote: v })} />
        <View className="h-px bg-line" />
        <Toggle label="International applicants welcome" value={value.acceptsInternational} onChange={(v) => onChange({ acceptsInternational: v })} />
      </View>
      <DropdownField label="Based in (optional)" value={value.country} placeholder="Choose a country" icon={<Globe size={16} color={colors.ink} />}
        options={[{ value: '', label: 'Not specified' }, ...COUNTRIES.map((c) => ({ value: c.name, label: `${flag(c.name)}  ${c.name}` }))]}
        onChange={(v) => onChange({ country: v || null })} />
      <DropdownField label="How the team communicates" value={value.communication || null} placeholder="Discord, Slack, email…"
        options={COMMUNICATION.map((c) => ({ value: c, label: c }))} onChange={(v) => onChange({ communication: v })} />
      <View className="gap-2">
        <Text variant="strong" className="text-[14px] text-mute">Languages</Text>
        <View className="flex-row flex-wrap gap-2">
          {LANGUAGES.slice(0, 10).map((l) => (
            <Chip key={l} size="sm" label={l} tone="brand" active={value.languages.includes(l)}
              onPress={() => onChange({ languages: value.languages.includes(l) ? value.languages.filter((x) => x !== l) : [...value.languages, l] })} />
          ))}
        </View>
      </View>
    </View>
  );
}
