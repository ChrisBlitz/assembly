import { Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stepper } from '@/components/project-form/sections';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { FieldHelp } from '@/components/ui/Field';
import { Text } from '@/components/ui/Text';
import { LIMITS } from '@/lib/blueprint';
import { SERIF } from '@/lib/layout';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

export type RoleInfo = { hours: number; description: string; skills: string };
const skillList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const PRESETS = ['Frontend Developer', 'Backend Developer', 'Mobile Developer', 'ML Engineer', 'Product Designer'];

/**
 * Stage 3. The team as it is being assembled: one card per seat (one seat per role), a row of seats showing who is still missing,
 * and a single editor for whichever seat is selected. It works on the same role list and per-role details that publishing uses.
 */
export function TeamBoard({ roles, info, onInfo, onToggle, onAdd, selected, onSelect, error, roomy }: {
  roles: string[]; info: (r: string) => RoleInfo; onInfo: (r: string, p: Partial<RoleInfo>) => void; onToggle: (r: string) => void; onAdd: (r: string) => void;
  selected: string | null; onSelect: (r: string | null) => void; error?: string; roomy: boolean;
}) {
  const me = useStore((s) => s.me);
  const [other, setOther] = useState('');
  const [showOther, setShowOther] = useState(false);
  const total = roles.reduce((a, r) => a + info(r).hours, 0);
  const open = Math.max(0, LIMITS.roles - roles.length);
  const addOther = () => { const v = other.trim(); if (v.length >= 3) onAdd(v); setOther(''); };
  const sel = selected && roles.includes(selected) ? selected : null;

  return (
    <View style={{ gap: 20 }}>
      {/* The team so far */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, backgroundColor: WEB_EXTRA.sunken, borderRadius: 16, padding: roomy ? 22 : 16 }} accessible accessibilityLabel={`${roles.length} of ${LIMITS.roles} seats added, ${total} hours of help each week`}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: WEB_EXTRA.sunken }}><Text variant="strong" style={{ color: '#fff', fontSize: 13 }}>{(me.name[0] ?? 'Y').toUpperCase()}</Text></View>
          {roles.map((r) => <View key={r} style={{ marginLeft: -8, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: WEB_EXTRA.sunken }}><Text variant="strong" style={{ color: colors.onInk, fontSize: 12 }}>{r[0]?.toUpperCase()}</Text></View>)}
          {Array.from({ length: open }).map((_, i) => <View key={i} style={{ marginLeft: -8, width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, backgroundColor: colors.surface }} />)}
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="strong" style={[SERIF, { fontSize: roomy ? 22 : 18 }]}>{roles.length === 0 ? 'Just you so far' : `You and ${roles.length} teammate${roles.length === 1 ? '' : 's'} wanted`}</Text>
          <Text variant="caption" style={{ fontSize: 13.5 }}>{roles.length === 0 ? `Add up to ${LIMITS.roles} seats for the people you need.` : `${roles.length} of ${LIMITS.roles} seats · about ${total} hours of help each week`}</Text>
        </View>
      </View>

      {/* Seat cards: you first, then one card per open seat */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          <View accessibilityLabel={`Founder, you: ${me.name}`} style={{ flexGrow: 1, flexBasis: roomy ? 230 : '100%', minWidth: roomy ? 230 : 0, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: WEB_EXTRA.sunken, padding: 18, gap: 8, minHeight: 190 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text variant="label">Founder · you</Text>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Text variant="strong" style={{ fontSize: 12, color: colors.accentInk }}>{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</Text></View>
            </View>
            <Text variant="heading" style={[SERIF, { fontSize: 23, lineHeight: 27 }]} numberOfLines={1}>{me.name}</Text>
            <Text variant="body" style={{ fontSize: 14.5, lineHeight: 21 }} numberOfLines={3}>{me.headline || me.bio || 'Owns the roadmap and reviews applicants.'}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{me.skills.slice(0, 3).map((s) => <View key={s} style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}><Text variant="strong" style={{ fontSize: 12.5 }}>{s}</Text></View>)}</View>
            <View style={{ flex: 1 }} />
            <Text variant="label">{me.weeklyHours} h / week</Text>
          </View>
          {roles.map((r, i) => {
            const d = info(r); const on = sel === r; const skills = skillList(d.skills);
            return (
              <PressableScale key={r} onPress={() => onSelect(on ? null : r)} haptic={false} to={0.985} accessibilityLabel={`Seat ${i + 1}: ${r}, ${d.hours} hours a week. ${on ? 'Editing' : 'Tap to edit'}`} style={{ flexGrow: 1, flexBasis: roomy ? 230 : '100%', minWidth: roomy ? 230 : 0 }}>
                <View style={{ borderWidth: 1, borderColor: on ? colors.ink : colors.line, borderRadius: 16, backgroundColor: on ? colors.ink : colors.surface, padding: 18, gap: 8, minHeight: 190 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><View style={{ width: 11, height: 11, borderRadius: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: on ? colors.onInk : colors.faint }} /><Text variant="caption" style={{ fontSize: 13, color: on ? colors.onInk : undefined, opacity: on ? 0.8 : 1 }}>{on ? 'Open seat · editing' : 'Open seat'}</Text></View>
                    <View style={{ flexDirection: 'row', gap: 14 }}>
                      <Pencil size={16} color={on ? colors.onInk : colors.mute} />
                      <PressableScale onPress={() => { onToggle(r); if (selected === r) onSelect(null); }} hitSlop={8} haptic={false} accessibilityLabel={`Delete ${r}`}><Trash2 size={16} color={on ? colors.onInk : colors.mute} /></PressableScale>
                    </View>
                  </View>
                  <Text variant="heading" style={[SERIF, { fontSize: 23, lineHeight: 27, color: on ? colors.onInk : colors.ink }]} numberOfLines={2}>{r}</Text>
                  <Text variant="body" style={{ fontSize: 14.5, lineHeight: 21, color: on ? colors.onInk : d.description.trim() ? colors.mute : colors.faint, opacity: on ? 0.85 : 1 }} numberOfLines={3}>{d.description.trim() || 'Add what this person will do.'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {skills.slice(0, 4).map((s) => <View key={s} style={{ borderWidth: 1, borderColor: on ? 'rgba(255,255,255,0.35)' : colors.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}><Text variant="strong" style={{ fontSize: 12.5, color: on ? colors.onInk : colors.ink }}>{s}</Text></View>)}
                    {skills.length > 4 ? <Text variant="caption" style={{ alignSelf: 'center', color: on ? colors.onInk : undefined }}>+{skills.length - 4}</Text> : null}
                    {skills.length === 0 ? <Text variant="caption" style={{ fontSize: 12.5, color: on ? '#FCA5A5' : colors.danger }}>Needs at least one skill</Text> : null}
                    {d.description.trim().length < 20 ? <Text variant="caption" style={{ fontSize: 12.5, color: on ? '#FCA5A5' : colors.danger }}>Needs a description</Text> : null}
                  </View>
                  <View style={{ flex: 1 }} />
                  <Text variant="label" style={on ? { color: colors.onInk } : undefined}>{d.hours} h / week</Text>
                </View>
              </PressableScale>
            );
          })}
      </View>

      {/* One editor, for the selected seat */}
      {sel ? (
        <View style={{ backgroundColor: colors.accentSoft, borderRadius: 16, padding: roomy ? 24 : 18, gap: 14 }} accessibilityLabel={`Editing ${sel}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="heading" style={[SERIF, { fontSize: 22 }]}>Editing {sel}</Text>
            <PressableScale onPress={() => onSelect(null)} hitSlop={8} haptic={false} accessibilityLabel="Close editor"><X size={20} color={colors.ink} /></PressableScale>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text variant="strong" style={{ fontSize: 14.5 }}>Hours per week</Text>
            <Stepper value={info(sel).hours} suffix="h" onChange={(n) => onInfo(sel, { hours: n })} />
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="strong" style={{ fontSize: 14.5 }}>What will this person do? *</Text>
            <FieldHelp text="Their main responsibilities in the project." />
            <TextInput value={info(sel).description} onChangeText={(v) => onInfo(sel, { description: v })} placeholderTextColor={colors.faint} selectionColor={colors.ink} multiline maxLength={240} textAlignVertical="top" maxFontSizeMultiplier={1.25}
              accessibilityLabel="Responsibilities" style={{ minHeight: 84, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, fontSize: 15.5, color: colors.ink, backgroundColor: colors.surface, fontFamily: 'Geist_400Regular' }} />
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="strong" style={{ fontSize: 14.5 }}>Skills needed *</Text>
            <FieldHelp text="Separate skills with commas." />
            <TextInput value={info(sel).skills} onChangeText={(v) => onInfo(sel, { skills: v })} placeholder="e.g. React, Figma" placeholderTextColor={colors.faint} selectionColor={colors.ink} autoCapitalize="none" maxFontSizeMultiplier={1.25}
              accessibilityLabel="Skills needed" style={{ height: 50, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, fontSize: 15.5, color: colors.ink, backgroundColor: colors.surface, fontFamily: 'Geist_400Regular' }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <PressableScale onPress={() => { onToggle(sel); onSelect(null); }} hitSlop={8} haptic={false} accessibilityLabel={`Remove seat ${sel}`}><Text variant="strong" style={{ color: colors.danger, fontSize: 14 }}>Remove this seat</Text></PressableScale>
            <Button label="Done" size="sm" onPress={() => onSelect(null)} />
          </View>
        </View>
      ) : null}

      {/* Add a seat */}
      <View style={{ gap: 10 }}>
        <Text variant="heading" style={[SERIF, { fontSize: roomy ? 22 : 19 }]}>{roles.length ? 'Add another seat' : 'Add a seat'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {PRESETS.filter((p) => !roles.includes(p)).map((p) => (
            <PressableScale key={p} onPress={() => onAdd(p)} haptic={false} accessibilityLabel={`Add ${p}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 42, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, backgroundColor: colors.surface }}><Plus size={15} color={colors.mute} /><Text variant="strong" style={{ fontSize: 14.5 }}>{p}</Text></View>
            </PressableScale>
          ))}
          <PressableScale onPress={() => setShowOther(!showOther)} haptic={false} accessibilityLabel="Add another kind of role">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 42, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}><Plus size={15} color={colors.mute} /><Text variant="strong" style={{ fontSize: 14.5 }}>Other</Text></View>
          </PressableScale>
        </View>
        {showOther ? (
          <View style={{ height: 54, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.surface, paddingLeft: 16, paddingRight: 8 }}>
            <TextInput value={other} onChangeText={setOther} onSubmitEditing={addOther} blurOnSubmit={false} returnKeyType="done" autoFocus maxLength={40} accessibilityLabel="Other role"
              placeholder="Type a role, press return" placeholderTextColor={colors.faint} selectionColor={colors.ink} maxFontSizeMultiplier={1.25} style={{ flex: 1, fontSize: 15.5, color: colors.ink, fontFamily: 'Geist_400Regular' }} />
            <PressableScale onPress={addOther} hitSlop={6} accessibilityLabel="Add role"><View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Check size={18} color={colors.onInk} /></View></PressableScale>
          </View>
        ) : null}
        {error ? <Text variant="caption" style={{ color: colors.danger, fontSize: 13.5 }}>{error}</Text> : null}
      </View>
    </View>
  );
}
