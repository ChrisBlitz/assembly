import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';

/** Which segment the Projects tab shows. Set before navigating so deep links land in the right place. */
export type ProjectsSegment = 'teams' | 'sent' | 'received';

let segment: ProjectsSegment = 'teams';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const setProjectsSegment = (s: ProjectsSegment) => { segment = s; listeners.forEach((l) => l()); };
export const useProjectsSegment = () => useSyncExternalStore(subscribe, () => segment, () => segment);

/** Go to the Projects tab on a specific segment. */
export function openApplications(s: ProjectsSegment) {
  setProjectsSegment(s);
  if (s === 'teams') router.navigate('/applications');
  else router.push('/requests');
}
