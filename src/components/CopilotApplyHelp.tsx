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
const LABEL: Record<Field, string> = { note: 'Note to the founder', contribution: 'What you’d bring', first_week: 'First week' };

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
  const heads = help ? [...help.cautions, ...help.gaps][0] : undefined;
  return (
    <View accessibilityLabel="Application help from Copilot" style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, padding: 14, gap: 12, marginBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Sparkles size={16} color={colors.ink} />
        <Text variant="strong" className="flex-1 text-[14.5px]">Write with Copilot</Text>
        <Button label={busy ? 'Reading…' : help ? 'Try again' : 'Help me apply'} size="sm" variant={help ? 'secondary' : 'primary'} disabled={busy} onPress={run} />
      </View>
      {!help && !busy && !error ? <Text variant="caption" className="text-[12.5px]">Short answers drawn from your profile. You pick what to use.</Text> : null}
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
      {help ? (
        <View style={{ gap: 10 }}>
          {heads ? <Text variant="caption" className="text-[13px] leading-[18px]" style={{ color: colors.mute }}>Heads up: {heads}</Text> : null}
          {(['note', 'contribution', 'first_week'] as Field[]).map((f) => help.answers[f] ? (
            <View key={f} style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text variant="label">{LABEL[f]}</Text>
                <Button label={used[f] ? 'Used ✓' : current[f].trim() ? 'Replace mine' : 'Use'} size="sm" variant="secondary" disabled={!!used[f]} onPress={() => { onUse(f, help.answers[f]); setUsed((u) => ({ ...u, [f]: true })); }} />
              </View>
              <Text variant="body" className="text-[14px] leading-[20px]">{help.answers[f]}</Text>
            </View>
          ) : null)}
          <Text variant="caption" className="text-[11.5px]">AI-written from your profile. Check it’s true before you send.</Text>
        </View>
      ) : null}
    </View>
  );
}
