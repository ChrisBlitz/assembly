import { CopilotImprove } from '@/components/CopilotImprove';
import { Check, ChevronDown, ChevronUp, Layers, Minus, Plus, Rocket, X } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { DropdownField } from '@/components/ui/DropdownField';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { stageLabel } from '@/components/ui/StageBadge';
import { Text } from '@/components/ui/Text';
import { endLabel, LIMITS, localToday, shiftDay, SPRINT_MAX_DAYS, sprintCap, sprintStatus, wordCount } from '@/lib/blueprint';
import { select } from '@/lib/haptics';
import { colors } from '@/theme';
import type { Category, ExperienceLevel, Stage } from '@/types';
import {
  emptyMilestone, emptyRole, MAX_MILESTONES, MAX_ROLES, SUGGESTED_ROLES, type ProjectDraft, type RoleDraft,
} from './draft';
import { CATEGORIES } from '@/lib/categories';

const STAGES: { key: Stage; hint: string }[] = [
  { key: 'idea', hint: 'Validating a concept' },
  { key: 'building', hint: 'Actively in development' },
  { key: 'live', hint: 'Shipped and in use' },
];
const LEVELS: ExperienceLevel[] = ['Any', 'Beginner', 'Intermediate', 'Advanced'];

interface SectionProps {
  draft: ProjectDraft;
  patch: (p: Partial<ProjectDraft>) => void;
  /** Errors to display (already filtered by the caller). */
  errors: Record<string, string>;
}

export function Stepper({ value, onChange, min = 1, max = 40, suffix }: {
  value: number; onChange: (n: number) => void; min?: number; max?: number; suffix: string;
}) {
  const btn = (delta: number, Icon: typeof Plus, label: string) => (
    <PressableScale onPress={() => onChange(Math.min(max, Math.max(min, value + delta)))} to={0.9} hitSlop={6} accessibilityLabel={label}>
      <View className="h-10 w-10 items-center justify-center rounded-xl border border-line bg-raised"><Icon size={18} color={colors.ink} /></View>
    </PressableScale>
  );
  return (
    <View className="flex-row items-center gap-3">
      {btn(-1, Minus, 'Decrease')}
      <Text variant="strong" className="min-w-[76px] text-center text-[16px]">{value} {suffix}</Text>
      {btn(1, Plus, 'Increase')}
    </View>
  );
}

export function BasicsSection({ draft, patch, errors, projectId }: SectionProps & { projectId?: string }) {
  const cap = sprintCap(draft.createdAt), today = localToday();
  return (
    <View className="gap-6">
      <Field label="Project name" value={draft.name} onChangeText={(v) => patch({ name: v })} placeholder="e.g. Patchwork" error={errors.name} maxLength={LIMITS.title} counter={LIMITS.title} returnKeyType="next" />
      <Field label="One-line pitch" help="What it does and who it is for, in one sentence." value={draft.tagline} onChangeText={(v) => patch({ tagline: v })} error={errors.tagline} maxLength={LIMITS.pitch} counter={LIMITS.pitch} />
      {projectId ? <CopilotImprove projectId={projectId} field="tagline" text={draft.tagline} onUse={(t) => patch({ tagline: t.slice(0, LIMITS.pitch) })} /> : null}
      <Field label="Problem & solution" help="The problem, your approach, and where you are today." multiline value={draft.description} onChangeText={(v) => patch({ description: v })} error={errors.description} maxLength={2400} hint={`${wordCount(draft.description)} of ${LIMITS.problemWords} words`} />
      {projectId ? <CopilotImprove projectId={projectId} field="description" text={draft.description} onUse={(t) => patch({ description: t })} /> : null}
      <Field label="In V1" help="The features the first version must have." multiline value={draft.mvpIn} onChangeText={(v) => patch({ mvpIn: v })} maxLength={LIMITS.scope} />
      {projectId ? <CopilotImprove projectId={projectId} field="mvp_in" text={draft.mvpIn} onUse={(t) => patch({ mvpIn: t.slice(0, LIMITS.scope) })} /> : null}
      <Field label="Out of scope" help="What you will not build in V1." multiline value={draft.mvpOut} onChangeText={(v) => patch({ mvpOut: v })} maxLength={LIMITS.scope} />
      {projectId ? <CopilotImprove projectId={projectId} field="mvp_out" text={draft.mvpOut} onUse={(t) => patch({ mvpOut: t.slice(0, LIMITS.scope) })} /> : null}
      <DropdownField label="Project category" value={draft.category} placeholder="Choose a category" error={errors.category}
        icon={<Layers size={16} color={colors.ink} />}
        options={CATEGORIES.map((c) => ({ value: c, label: c }))}
        onChange={(c) => patch({ category: c })} />
      {draft.sprintEndsOn ? (
        <View className="gap-2">
          <Text variant="strong" className="text-[14px] text-mute">Proposed sprint end</Text>
          <View className="flex-row items-center justify-between">
            <Text variant="caption">A proposal: the clock starts when you start the sprint · at most {SPRINT_MAX_DAYS} days</Text>
            <View className="flex-row items-center gap-3">
              <PressableScale onPress={() => patch({ sprintEndsOn: shiftDay(draft.sprintEndsOn, -1, today, cap) })} to={0.9} hitSlop={6} accessibilityLabel="Earlier"><View className="h-10 w-10 items-center justify-center rounded-xl border border-line bg-raised"><Minus size={18} color={colors.ink} /></View></PressableScale>
              <Text variant="strong" className="min-w-[76px] text-center text-[16px]">{endLabel(draft.sprintEndsOn)}</Text>
              <PressableScale onPress={() => patch({ sprintEndsOn: shiftDay(draft.sprintEndsOn, 1, today, cap) })} to={0.9} hitSlop={6} accessibilityLabel="Later"><View className="h-10 w-10 items-center justify-center rounded-xl border border-line bg-raised"><Plus size={18} color={colors.ink} /></View></PressableScale>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function StackSection({ draft, patch, errors }: SectionProps) {
  const [input, setInput] = useState('');
  const add = () => {
    const v = input.trim().replace(/,$/, '');
    if (v && v.length <= 30 && !draft.stack.some((s) => s.toLowerCase() === v.toLowerCase())) patch({ stack: [...draft.stack, v] });
    setInput('');
  };
  return (
    <View className="gap-6">
      <DropdownField label="Project stage" value={draft.stage} icon={<Rocket size={16} color={colors.ink} />}
        options={STAGES.map((st) => ({ value: st.key, label: stageLabel(st.key), hint: st.hint }))} onChange={(v) => patch({ stage: v })} />
      <View className="gap-2.5">
        <Text variant="strong" className="text-[14px] text-mute">Tech stack</Text>
        <View className={`h-[52px] flex-row items-center rounded-2xl border bg-surface pl-4 pr-2 ${errors.stack ? 'border-danger/60' : 'border-line'}`}>
          <TextInput
            value={input}
            onChangeText={(v) => (v.endsWith(',') ? (setInput(v), add()) : setInput(v))}
            onSubmitEditing={add}
            blurOnSubmit={false}
            returnKeyType="done"
            autoCapitalize="none"
            placeholder="Add a technology"
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            className="flex-1 text-[16px] text-ink"
          />
          <PressableScale to={0.92} onPress={add} hitSlop={6}>
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-raised"><Plus size={18} color={colors.ink} /></View>
          </PressableScale>
        </View>
        {draft.stack.length > 0 && (
          <View className="mt-1 flex-row flex-wrap gap-2">
            {draft.stack.map((t) => <Chip key={t} label={t} active tone="accent" icon={<X size={13} color={colors.ink} />} onPress={() => patch({ stack: draft.stack.filter((x) => x !== t) })} />)}
          </View>
        )}
        {errors.stack ? <Text variant="caption" className="text-danger">{errors.stack}</Text> : null}
      </View>
    </View>
  );
}

function RoleCard({ role, index, error, canRemove, onChange, onRemove }: {
  role: RoleDraft; index: number; error?: string; canRemove: boolean;
  onChange: (p: Partial<RoleDraft>) => void; onRemove: () => void;
}) {
  const [open, setOpen] = useState(!!role.description || !!role.skills);
  const locked = role.filled;
  const lockNote = locked ? 'Filled' : role.applicants ? `${role.applicants} applicant${role.applicants === 1 ? '' : 's'}` : null;
  return (
    <Animated.View entering={FadeInDown.duration(250)} className={`rounded-[16px] border bg-surface p-4 ${error ? 'border-danger/60' : 'border-line'}`}>
      <View className="flex-row items-center gap-2">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-raised"><Text variant="meta" className="font-semibold text-ink">{index + 1}</Text></View>
        <TextInput
          value={role.title}
          editable={!locked}
          onChangeText={(v) => onChange({ title: v })}
          placeholder="e.g. Frontend engineer"
          placeholderTextColor={colors.faint}
          selectionColor={colors.ink}
          maxLength={50}
          className="h-11 flex-1 rounded-xl bg-raised px-3 text-[16px] text-ink"
        />
        {canRemove && !lockNote && (
          <PressableScale to={0.92} onPress={onRemove} hitSlop={8} accessibilityLabel="Remove role">
            <View className="h-11 w-9 items-center justify-center"><X size={18} color={colors.faint} /></View>
          </PressableScale>
        )}
      </View>
      {error ? <Text variant="caption" className="mt-2 text-danger">{error}</Text> : null}
      {lockNote ? <Text variant="caption" className="mt-2 text-idea">{lockNote} — can’t be removed</Text> : null}

      <View className="mt-3 flex-row gap-1.5">
        {(['remote', 'hybrid', 'onsite'] as const).map((m) => (
          <Chip key={m} size="sm" label={m === 'onsite' ? 'On-site' : m === 'hybrid' ? 'Hybrid' : 'Remote'} active={role.workMode === m} onPress={() => onChange({ workMode: m })} />
        ))}
      </View>

      <View className="mt-3 flex-row items-center justify-between">
        <Text variant="caption">Hours per week</Text>
        <Stepper value={role.hours} suffix="h" onChange={(n) => onChange({ hours: n })} />
      </View>

      <PressableScale onPress={() => setOpen(!open)} haptic={false} to={0.985}>
        <View className="mt-3 flex-row items-center gap-1.5">
          {open ? <ChevronUp size={16} color={colors.ink} /> : <ChevronDown size={16} color={colors.ink} />}
          <Text variant="strong" className="text-[13px] text-ink">{open ? 'Hide details' : 'Add details & skills'}</Text>
        </View>
      </PressableScale>
      {open && (
        <View className="mt-3 gap-3">
          <Text variant="caption" className="-mb-1">What will this person own?</Text>
          <TextInput
            value={role.description}
            onChangeText={(v) => onChange({ description: v })}
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            multiline
            maxLength={240}
            textAlignVertical="top"
            className="min-h-[72px] rounded-xl bg-raised p-3 text-[15px] text-ink"
          />
          <Text variant="caption" className="-mb-1">Skills needed, separated by commas.</Text>
          <TextInput
            value={role.skills}
            onChangeText={(v) => onChange({ skills: v })}
            placeholder="e.g. React, Figma"
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            autoCapitalize="none"
            className="h-11 rounded-xl bg-raised px-3 text-[15px] text-ink"
          />
        </View>
      )}
    </Animated.View>
  );
}

export function TeamSection({ draft, patch, errors, allowDone }: SectionProps & { allowDone?: boolean }) {
  const setRole = (key: string, p: Partial<RoleDraft>) => patch({ roles: draft.roles.map((r) => (r.key === key ? { ...r, ...p } : r)) });
  const hasTitle = (t: string) => draft.roles.some((r) => r.title.trim().toLowerCase() === t.toLowerCase());

  const addSuggested = (title: string) => {
    select();
    const blank = draft.roles.find((r) => !r.title.trim() && !r.filled);
    if (blank) setRole(blank.key, { title });
    else if (draft.roles.length < MAX_ROLES) patch({ roles: [...draft.roles, emptyRole(title)] });
  };

  return (
    <View className="gap-7">
      <View className="gap-3">
        <View className="flex-row items-baseline justify-between">
          <Text variant="strong" className="text-[14px] text-mute">Roles needed</Text>
          <Text variant="caption">{draft.roles.length}/{MAX_ROLES}</Text>
        </View>

        <View className="flex-row flex-wrap gap-2">
          {SUGGESTED_ROLES.filter((t) => !hasTitle(t)).slice(0, 4).map((t) => (
            <Chip key={t} label={`+ ${t}`} size="sm" onPress={() => addSuggested(t)} />
          ))}
        </View>

        {draft.roles.map((r, i) => (
          <RoleCard key={r.key} role={r} index={i} error={errors[`role:${r.key}`]} canRemove={draft.roles.length > 1}
            onChange={(p) => setRole(r.key, p)} onRemove={() => patch({ roles: draft.roles.filter((x) => x.key !== r.key) })} />
        ))}
        {errors.roles ? <Text variant="caption" className="text-danger">{errors.roles}</Text> : null}
        {draft.roles.length < MAX_ROLES && (
          <Button label="Add another role" variant="secondary" size="sm" icon={<Plus size={14} color={colors.ink} />}
            onPress={() => patch({ roles: [...draft.roles, emptyRole()] })} />
        )}
      </View>

      <View className="gap-3">
        <View>
          <Text variant="label">Milestones · optional</Text>
          <Text variant="caption" className="mt-1">Show where the project is headed. You can tick them off later.</Text>
        </View>
        {draft.milestones.map((m, i) => (
          <Animated.View key={m.key} entering={FadeInDown.duration(220)}>
            <View className="flex-row items-center gap-2">
              {allowDone && (
                <PressableScale onPress={() => patch({ milestones: draft.milestones.map((x) => (x.key === m.key ? { ...x, done: !x.done } : x)) })} hitSlop={6}>
                  <View className={`h-7 w-7 items-center justify-center rounded-full border ${m.done ? 'border-live bg-live' : 'border-line bg-bg'}`}>
                    {m.done ? <Check size={16} color={colors.onInk} strokeWidth={3} /> : null}
                  </View>
                </PressableScale>
              )}
              <TextInput
                value={m.title}
                onChangeText={(v) => patch({ milestones: draft.milestones.map((x) => (x.key === m.key ? { ...x, title: v } : x)) })}
                placeholder={`Milestone ${i + 1}`}
                placeholderTextColor={colors.faint}
                selectionColor={colors.ink}
                maxLength={60}
                className={`h-11 flex-1 rounded-xl border bg-surface px-3 text-[15px] text-ink ${errors[`milestone:${m.key}`] ? 'border-danger/60' : 'border-line'}`}
              />
              <TextInput
                value={m.target}
                onChangeText={(v) => patch({ milestones: draft.milestones.map((x) => (x.key === m.key ? { ...x, target: v } : x)) })}
                placeholder="Mar 2027"
                placeholderTextColor={colors.faint}
                selectionColor={colors.ink}
                maxLength={20}
                className="h-11 w-[96px] rounded-xl border border-line bg-surface px-3 text-[15px] text-ink"
              />
              <PressableScale onPress={() => patch({ milestones: draft.milestones.filter((x) => x.key !== m.key) })} hitSlop={8} accessibilityLabel="Remove milestone">
                <View className="h-11 w-8 items-center justify-center"><X size={17} color={colors.faint} /></View>
              </PressableScale>
            </View>
            {errors[`milestone:${m.key}`] ? <Text variant="caption" className="mt-1 text-danger">{errors[`milestone:${m.key}`]}</Text> : null}
          </Animated.View>
        ))}
        {draft.milestones.length < MAX_MILESTONES && (
          <Button label="Add milestone" variant="ghost" size="sm" icon={<Plus size={14} color={colors.mute} />}
            onPress={() => patch({ milestones: [...draft.milestones, emptyMilestone()] })} />
        )}
      </View>

      {draft.roles.some((r) => r.workMode !== 'remote') && (
        <View className="gap-2">
          <Field label="Lab / location" value={draft.location} onChangeText={(v) => patch({ location: v })}
            placeholder="e.g. Boston" maxLength={80} error={errors.location}
            hint="Where on-site roles meet." />
        </View>
      )}

      <View className="gap-3">
        <Text variant="label">Team commitment</Text>
        <Stepper value={draft.weeklyHours} max={40} suffix="h / wk" onChange={(n) => patch({ weeklyHours: n })} />
        <Text variant="label" className="mt-2">Experience level</Text>
        <View className="flex-row flex-wrap gap-2">
          {LEVELS.map((l) => <Chip key={l} label={l} active={draft.experience === l} onPress={() => patch({ experience: l })} />)}
        </View>
      </View>
    </View>
  );
}

export function LinksSection({ draft, patch, errors }: SectionProps) {
  return (
    <View className="gap-6">
      <Field label="GitHub · optional" value={draft.github} onChangeText={(v) => patch({ github: v })} placeholder="github.com/you/repo" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.github} />
      <Field label="Demo link · optional" value={draft.demo} onChangeText={(v) => patch({ demo: v })} placeholder="yourapp.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.demo} />
      <Field label="Figma canvas · optional" value={draft.figma} onChangeText={(v) => patch({ figma: v })} placeholder="figma.com/file/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.figma} />
      <Field label="Discord or Slack invite · optional" value={draft.discord} onChangeText={(v) => patch({ discord: v })} placeholder="discord.gg/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.discord} />
    </View>
  );
}
