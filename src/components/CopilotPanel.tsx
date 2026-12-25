import { Sparkles } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import type { Plan } from '@/lib/copilot';
import { askCopilotLive } from '@/lib/copilotDraft';
import { colors } from '@/theme';

/** What the Copilot plans from: the Idea step (name, pitch, category, technologies) plus anything already on the Vision page. */
export interface CopilotContext { name: string; pitch: string; category: string; description: string; tech: string[]; weeks: number; hoursPerWeek: number; skills: string[] }

/**
 * "Generate the plan" on the Shape-the-vision step. One press: Claude plans from what the founder wrote on the Idea step and
 * the page fills itself in (problem and solution, V1 scope, timeline, milestones with tasks, and roles if none were added).
 * Everything stays editable; nothing is published until launch.
 */
export function CopilotPanel({ ctx, onPlan, roomy }: { ctx: CopilotContext; onPlan: (plan: Plan) => void; roomy?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [remaining, setRemaining] = useState<number | undefined>(undefined);
  const [live, setLive] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const stop = () => { ctrl.current?.abort(); };

  const generate = async () => {
    setError(null); setBusy(true); setLive('');
    const ac = new AbortController(); ctrl.current = ac;
    const res = await askCopilotLive({
      mode: 'draft', name: ctx.name, pitch: ctx.pitch, category: ctx.category, idea: ctx.description, tech: ctx.tech,
      weeks: ctx.weeks, hoursPerWeek: ctx.hoursPerWeek, skills: ctx.skills,
    }, setLive, ac.signal);
    ctrl.current = null; setBusy(false); setLive('');
    if (ac.signal.aborted) { setError('Stopped. Nothing was changed on your page.'); return; }
    if (!res.ok) { setError(res.error); return; }
    setRemaining(res.remaining); setDone(true);
    onPlan(res.plan);
  };

  return (
    <View accessibilityLabel="Project Copilot" style={{ borderWidth: 1, borderColor: done ? colors.line : colors.ink, borderRadius: 16, backgroundColor: colors.surface, padding: roomy ? 20 : 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Sparkles size={20} color={colors.onInk} /></View>
        <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
          <Text variant="strong" className="text-[15px]">{done ? 'Plan filled in by the Copilot' : 'Let the Copilot write this page'}</Text>
          <Text variant="caption" className="text-[13px] leading-[18px]">
            {busy ? 'Writing your plan from your idea… this can take up to a minute.'
              : done ? 'Check the scope and phases below, and edit anything. Your problem and solution is unchanged. Generate again for a different take.'
              : ctx.description.trim().length >= 40 ? 'Write the problem and your solution below, then press this. Copilot keeps your words as they are and fills in what V1 includes, the timeline, phases with specific tasks, and the people you need.' : 'Write the problem and your solution below, then press this: Copilot keeps your words and fills in the rest. Or press it now to have Copilot write it all from your name and pitch.'}
          </Text>
        </View>
        {busy ? <Button label="Stop" size="sm" variant="secondary" onPress={stop} /> : <Button label={done ? 'Generate again' : 'Generate the plan'} size="sm" variant={done ? 'secondary' : 'primary'} onPress={generate} />}
      </View>
      {busy && live ? <Text variant="body" accessibilityLiveRegion="polite" className="text-[14px] leading-[20px]">{live}</Text> : null}
      {remaining !== undefined && done ? <Text variant="caption" className="text-[12px]">{remaining} more today. What you wrote on the Idea step is sent to Anthropic’s Claude to write the plan; AI can be wrong, so read it before you launch.</Text> : null}
      {!done && !busy ? <Text variant="caption" className="text-[12px]">What you wrote here is sent to Anthropic’s Claude to write the plan.</Text> : null}
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
    </View>
  );
}
