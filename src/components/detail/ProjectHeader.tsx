import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { CoverArt } from '@/components/ui/CoverArt';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/Text';
import { SERIF, useShell } from '@/lib/layout';
import { stageWord } from '@/lib/stageWords';
import type { Project } from '@/types';

/** The project page's cover with its top controls; `controls` are the real buttons on the page, look-alikes in the opening preview. */
export function ProjectCover({ project, top, controls, radius = 0 }: { project: Project; top: number; controls: ReactNode;
  /** Rounded when it sits in a centred column (wide browser windows); edge to edge on phones. */
  radius?: number }) {
  return (
    <View style={radius ? { borderRadius: radius, overflow: 'hidden' } : undefined}>
      <CoverArt category={project.category} name={project.name} uri={project.coverUrl} height={250} radius={radius} />
      <LinearGradient colors={['rgba(23,23,26,0.35)', 'transparent']} locations={[0, 0.45]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: 'absolute', top: top + 8, left: 20, right: 20 }} className="flex-row items-center justify-between">{controls}</View>
    </View>
  );
}

/** Name, tags and description: the first thing under the cover. */
export function ProjectIntro({ project }: { project: Project }) {
  const { wide } = useShell(); // browsers: the web design's serif title
  const dormant = project.lifecycle === 'dormant';
  const closed = !project.recruiting;
  return (
    <>
      <Text variant="hero" style={wide ? [SERIF, { fontSize: 40, lineHeight: 44 }] : undefined} className="text-[24px] leading-[29px]">{project.name}</Text>
      <View className="mt-3 flex-row flex-wrap gap-2">
        <Tag label={project.category} />
        <Tag tone="accent" label={dormant ? 'Dormant' : stageWord(project.stage)} />
        {project.isRemote ? <Tag label="Remote" /> : null}
        {project.isRemote && project.acceptsInternational ? <Tag tone="live" label="International" /> : null}
        {project.shippedAt ? <Tag tone="live" label="Shipped" /> : null}
        {closed ? <Tag label="Recruitment closed" /> : null}
      </View>
      <Text variant="soft" className="mt-3 text-[14.5px] leading-[21px]">{project.description || project.tagline}</Text>
    </>
  );
}
