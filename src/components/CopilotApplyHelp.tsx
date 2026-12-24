import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { callCopilot } from '@/lib/copilotDraft';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

export interface ApplicationHelp { matching_skills: string[]; relevant_experience: string[]; gaps: string[]; could_contribute: string[]; answers: { note: string; contribution: string; first_week: string }; cautions: string[] }
type Field = 'note' | 'contribution' | 'first_week';
const LABEL: Record<Field, string> = { note: 'Your note to the founder', contribution: 'What you would bring', first_week: 'Your first week' };

/**
 * "Improve with Copilot" on the apply form. The server reads the real project, the role and the applicant's OWN profile, past
 * projects and acknowledged work (as the applicant, through Row Level Security) and suggests answers grounded only in those.
 * Nothing is filled in until the applicant presses "Use this", and nothing is ever sent for them.
 */
export function CopilotApplyHelp({ projectId, roleId, current, onUse }: { projectId: string; roleId?: string; current: Record<Field, string>; onUse: (field: Field, text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState<ApplicationHelp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState<Record<string, boolean>>({});
  const run = async () => {
    if (!roleId) { setError('Choose the role you are applying for first.'); return; }
    setBusy(true); setError(null);
    const r = await callCopilot<{ help: ApplicationHelp }>({ mode: 'application', projectId, roleId, current });
    setBusy(false);
    if (!r.ok || !r.data.help?.answers) { setError(r.ok ? 'The Copilot isn’t available right now. Try again in a moment.' : r.error); return; }
    setHelp(r.data.help); setUsed({});
  };
  const list = (title: string, items: string[], tone?: 'warn') => items.length ? (
    <View style={{ gap: 3 }}><Text variant="label">{title}</Text>{items.map((x, i) => <Text key={i} variant="body" className="text-[13.5px] leading-[19px]" style={tone === 'warn' ? { color: colors.mute } : undefined}>• {x}</Text>)}</View>
  ) : null;
  return (
    <View accessibilityLabel="Application help from Copilot" style={{ borderWidth: 1, borderColor: help ? colors.ink : colors.line, borderRadius: 16, backgroundColor: colors.surface, padding: 16, gap: 12, marginBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Sparkles size={17} color={colors.onInk} /></View>
        <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
          <Text variant="strong" className="text-[14.5px]">Improve with Copilot</Text>
          <Text variant="caption" className="text-[12.5px] leading-[17px]">Compares your profile with this role and suggests answers based only on what your profile shows. You choose what to use; nothing is sent for you.</Text>
        </View>
        <Button label={busy ? 'Reading your profile…' : help ? 'Suggest again' : 'Help me apply'} size="sm" variant={help ? 'secondary' : 'primary'} disabled={busy} onPress={run} />
      </View>
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
      {help ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <View style={{ flex: 1, minWidth: 220, gap: 10 }}>{list('Skills you have that the role asks for', help.matching_skills)}{list('Relevant experience on your profile', help.relevant_experience)}</View>
            <View style={{ flex: 1, minWidth: 220, gap: 10 }}>{list('Not shown on your profile', help.gaps, 'warn')}{list('What you could take on', help.could_contribute)}</View>
          </View>
          {(['note', 'contribution', 'first_week'] as Field[]).map((f) => help.answers[f] ? (
            <View key={f} style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 8 }}>
              <Text variant="label">{LABEL[f]}</Text>
              <Text variant="body" className="text-[14px] leading-[20px]">{help.answers[f]}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Button label={used[f] ? 'Used' : current[f].trim() ? 'Replace mine with this' : 'Use this'} size="sm" variant="secondary" disabled={!!used[f]} onPress={() => { onUse(f, help.answers[f]); setUsed((u) => ({ ...u, [f]: true })); }} />
                <Text variant="caption" className="text-[12px]">You can edit it after.</Text>
              </View>
            </View>
          ) : null)}
          {list('Check before you send', help.cautions, 'warn')}
          <Text variant="caption" className="text-[12px]">Written by AI from your profile. Make sure every sentence is true for you before you send it.</Text>
        </View>
      ) : null}
    </View>
  );
}
