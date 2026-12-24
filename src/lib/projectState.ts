import type { Project } from '@/types';

/** Shown to other people in Discover, Home, recommendations and "similar projects": not a draft, not archived (migration 056). */
export const isListed = (p: Pick<Project, 'isDraft' | 'archivedAt'>) => !p.isDraft && !p.archivedAt;

/** Can anyone apply right now? Drafts and archived projects never take applications (the database refuses too). */
export const takesApplications = (p: Pick<Project, 'isDraft' | 'archivedAt'>) => !p.isDraft && !p.archivedAt;
