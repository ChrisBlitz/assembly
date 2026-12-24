import { Briefcase, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';
import type { Project, Role } from '@/types';

/** A role: title and hours up front; tap for responsibilities, skills and where the work happens. */
export function RoleRow({ role, project, action }: { role: Role; project: Project; action?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const mode = role.workMode === 'onsite' ? `On-site${project.location ? ` · ${project.location}` : ''}` : role.workMode === 'hybrid' ? 'Hybrid' : 'Remote';
  const hasMore = !!role.description || role.skills.length > 0 || role.workMode !== 'remote';
  return (
    <View className="rounded-[16px] border border-line bg-surface">
      {/* The action (Apply / status) sits beside the expandable row, not inside it: a button can't contain a button. */}
      <View className="flex-row items-center">
        <PressableScale onPress={() => hasMore && setOpen(!open)} to={0.99} haptic={false} disabled={!hasMore} style={{ flex: 1 }}>
          <View className={`flex-row items-center gap-3.5 p-3.5 ${action ? 'pr-0' : ''}`}>
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-raised"><Briefcase size={18} color={colors.ink} /></View>
            <View className="flex-1">
              <Text variant="strong" className="text-[15px]" numberOfLines={1}>{role.title}</Text>
              <Text variant="caption" className="mt-0.5 text-[12.5px]">{role.hoursPerWeek} hrs/week · {mode}</Text>
            </View>
            {hasMore ? (open ? <ChevronUp size={18} color={colors.faint} /> : <ChevronDown size={18} color={colors.faint} />) : null}
          </View>
        </PressableScale>
        {action ? <View className="py-3.5 pl-3.5 pr-3.5">{action}</View> : null}
      </View>
      {open && (
        <View className="gap-3 border-t border-line px-3.5 pb-3.5 pt-3">
          {role.description ? <Text variant="soft" className="text-[14px] leading-[20px]">{role.description}</Text> : null}
          {role.skills.length > 0 ? (
            <View className="gap-1.5"><Text variant="caption">Skills</Text><View className="flex-row flex-wrap gap-1.5">{role.skills.map((s) => <Tag key={s} label={s} />)}</View></View>
          ) : null}
        </View>
      )}
    </View>
  );
}
