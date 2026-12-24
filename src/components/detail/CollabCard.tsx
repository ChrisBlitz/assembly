import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { flag, overlapHours, tzLabel } from '@/lib/geo';
import type { Project, User } from '@/types';

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View className={`flex-row items-start justify-between gap-4 py-3 ${last ? '' : 'border-b border-line'}`}>
      <Text variant="meta" className="text-[13.5px]">{label}</Text>
      <Text variant="strong" className="flex-1 text-right text-[14px]" numberOfLines={2}>{value}</Text>
    </View>
  );
}

/** The "can I actually take part?" card: remote, international, time zone, overlap, language, how the team talks. */
export function CollabCard({ project, owner, me }: { project: Project; owner?: User; me: User }) {
  const overlap = overlapHours(me.timezone, owner?.timezone);
  const skills = [...new Set([...project.techStack, ...project.roles.flatMap((r) => r.skills)])].slice(0, 6);
  const intl = project.acceptsInternational ? 'Accepted' : `${project.country ?? 'Local'} only`;
  return (
    <View className="rounded-[16px] border border-line bg-surface px-4">
      <Row label="Remote" value={project.isRemote ? 'Yes' : project.location ? `On-site · ${project.location}` : 'On-site'} />
      <Row label="International applicants" value={intl} />
      {project.country ? <Row label="Based in" value={`${flag(project.country)} ${project.country}`} /> : null}
      <Row label="Commitment" value={`${project.weeklyHours} hrs/week`} />
      <Row label="Time zone" value={owner?.timezone ? tzLabel(owner.timezone) : 'Flexible'} />
      {overlap !== null ? <Row label="Overlap with you" value={overlap > 0 ? `~${overlap}h of a 9–6 day` : 'None — works async'} /> : null}
      <Row label="Communication" value={project.communication || 'To be decided'} />
      <Row label="Languages" value={project.languages.join(', ') || 'English'} />
      <Row label="Experience" value={project.experience === 'Any' ? 'All levels' : project.experience} />
      <Row label="Skills" value={skills.length ? skills.join(', ') : 'Not specified'} last />
    </View>
  );
}
