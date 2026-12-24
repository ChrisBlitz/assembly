import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, createElement, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { Application, DecisionStatus, Project, ProjectInput, User } from '@/types';
import * as api from '@/lib/api/queries';
import { useSession } from '@/lib/auth';
import { friendlyMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { badgesKey } from '@/lib/badges';
import { trustKeys } from '@/lib/trust';
import { requestEmbedding } from '@/lib/recSignals';
import { sourceFor } from '@/lib/discoveryLog';

/**
 * Data facade. Screens read `useStore(selector)` and call `actions.*` exactly as
 * they did with mock data — only the source changed. Reads are cached by
 * TanStack Query; Supabase Realtime pushes invalidations.
 */
export interface State {
  me: User;
  users: User[];
  projects: Project[];
  applications: Application[];
}

export const keys = {
  profiles: ['profiles'] as const,
  projects: ['projects'] as const,
  applications: ['applications'] as const,
};

interface StoreValue {
  state: State | null;
  loading: boolean;
  /** Fatal: nothing to show. */
  error: Error | null;
  /** Non-fatal: showing cached data but the last refresh failed. */
  refreshError: Error | null;
  retry: () => void;
}
const StoreContext = createContext<StoreValue>({ state: null, loading: true, error: null, refreshError: null, retry: () => {} });

let qcRef: QueryClient | null = null;

export function StoreProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const qc = useQueryClient();
  qcRef = qc;
  const uid = session?.user.id;
  const enabled = !!uid;

  const profiles = useQuery({ queryKey: keys.profiles, queryFn: api.fetchProfiles, enabled });
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.fetchProjects, enabled });
  const applications = useQuery({ queryKey: keys.applications, queryFn: api.fetchApplications, enabled });

  // Realtime: any change to these tables refreshes the matching cache.
  useEffect(() => {
    if (!uid) return;
    const channel = supabase
      .channel('engineered-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, () => qc.invalidateQueries({ queryKey: keys.applications }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => qc.invalidateQueries({ queryKey: keys.profiles }))
      .subscribe();
    const projectChannel = supabase
      .channel('engineered-projects')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => qc.invalidateQueries({ queryKey: keys.projects }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_updates' }, () => qc.invalidateQueries({ queryKey: keys.projects }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members' }, () => qc.invalidateQueries({ queryKey: keys.projects }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_roles' }, () => qc.invalidateQueries({ queryKey: keys.projects }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'milestones' }, () => qc.invalidateQueries({ queryKey: keys.projects }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(projectChannel);
    };
  }, [uid, qc]);

  const value = useMemo<StoreValue>(() => {
    const err = (profiles.error ?? projects.error ?? applications.error) as Error | null;
    const retry = () => { profiles.refetch(); projects.refetch(); applications.refetch(); };
    if (!enabled) return { state: null, loading: false, error: null, refreshError: null, retry };
    if (profiles.data && projects.data && applications.data) {
      const me = profiles.data.find((u) => u.id === uid);
      if (me) return { state: { me, users: profiles.data, projects: projects.data, applications: applications.data }, loading: false, error: null, refreshError: err, retry };
      return { state: null, loading: false, error: new Error('Your profile is still being set up. Tap to try again.'), refreshError: null, retry };
    }
    return { state: null, loading: !err, error: err ? new Error(friendlyMessage(err)) : null, refreshError: null, retry };
  }, [enabled, uid, profiles.data, projects.data, applications.data, profiles.error, projects.error, applications.error]);

  return createElement(StoreContext.Provider, { value }, children);
}

/** Loading/error status for the root gate. */
export const useStoreStatus = () => {
  const { state, loading, error, refreshError, retry } = useContext(StoreContext);
  return { ready: !!state, loading, error, refreshError, retry, needsOnboarding: !!state && !state.me.onboarded };
};

export function useStore<T>(selector: (s: State) => T): T {
  const { state } = useContext(StoreContext);
  if (!state) throw new Error('useStore called before data loaded');
  return selector(state);
}

const refreshAll = () =>
  Promise.all([keys.profiles, keys.projects, keys.applications, ...Object.values(trustKeys)].map((k) => qcRef!.invalidateQueries({ queryKey: k })));

const refreshProjects = () => qcRef!.invalidateQueries({ queryKey: keys.projects });
const refreshTrust = () => Promise.all(Object.values(trustKeys).map((k) => qcRef!.invalidateQueries({ queryKey: k })));

export const actions = {
  /** Pull-to-refresh. */
  refresh: async () => { await refreshAll(); },

  async createProject(input: ProjectInput) {
    const created = await api.createProject(input);
    await refreshAll();
    requestEmbedding('project', created.id);
    return created;
  },

  async updateProject(projectId: string, input: ProjectInput) {
    await api.updateProject(projectId, input);
    await refreshAll();
    requestEmbedding('project', projectId);
  },

  async deleteProject(projectId: string) {
    await api.deleteProject(projectId);
    await refreshAll();
  },

  async setMilestoneDone(projectId: string, milestoneId: string, done: boolean) {
    qcRef!.setQueryData<Project[]>(keys.projects, (old) =>
      old?.map((p) => (p.id === projectId ? { ...p, milestones: p.milestones.map((m) => (m.id === milestoneId ? { ...m, done } : m)) } : p)),
    );
    try {
      await api.setMilestoneDone(milestoneId, done);
    } finally {
      await qcRef!.invalidateQueries({ queryKey: keys.projects });
    }
  },

  async apply(input: api.ApplyInput) {
    // Where they found it (the last list they opened it from), so recommendations can be measured.
    const src = sourceFor(input.projectId);
    await api.applyToRole({ ...input, source: input.source ?? src.source, sourceRank: input.sourceRank ?? src.rank });
    await qcRef!.invalidateQueries({ queryKey: keys.applications });
  },

  async withdraw(applicationId: string) {
    qcRef!.setQueryData<Application[]>(keys.applications, (old) => old?.filter((a) => a.id !== applicationId));
    try {
      await api.withdrawApplication(applicationId);
    } finally {
      await qcRef!.invalidateQueries({ queryKey: keys.applications });
    }
  },

  async setAvatar(localUri: string) {
    await api.uploadAvatar(localUri);
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
  },

  async clearAvatar() {
    await api.removeAvatar();
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
  },

  async decide(applicationId: string, status: DecisionStatus) {
    // Optimistic: flip the badge immediately, then reconcile with the server.
    qcRef!.setQueryData<Application[]>(keys.applications, (old) =>
      old?.map((a) => (a.id === applicationId ? { ...a, status } : a)),
    );
    try {
      await api.decideApplication(applicationId, status);
    } finally {
      await refreshAll();
    }
  },

  async setRecruiting(projectId: string, recruiting: boolean) { await api.setRecruiting(projectId, recruiting); await refreshProjects(); },
  async publishProject(projectId: string) { await api.publishProject(projectId); await refreshProjects(); },
  async setPublicShowcase(projectId: string, on: boolean) { await api.setPublicShowcase(projectId, on); await refreshProjects(); },
  async setArchived(projectId: string, archived: boolean) { await api.setArchived(projectId, archived); await refreshProjects(); },
  async setMemberRoleTitle(projectId: string, userId: string, title: string) { await api.setMemberRoleTitle(projectId, userId, title); await refreshProjects(); },
  async setProjectCover(projectId: string, coverUrl: string | null) { await api.setProjectCover(projectId, coverUrl); await refreshProjects(); },

  async postUpdate(projectId: string, content: string, kind?: import('@/types').UpdateKind, linkUrl?: string, isAnnouncement?: boolean) {
    await api.postUpdate(projectId, content, kind, linkUrl, isAnnouncement);
    await qcRef!.invalidateQueries({ queryKey: keys.projects });
  },

  async deleteUpdate(updateId: string) {
    // Optimistic removal; reconcile afterwards.
    qcRef!.setQueryData<Project[]>(keys.projects, (old) =>
      old?.map((p) => ({ ...p, updates: p.updates.filter((u) => u.id !== updateId) })),
    );
    try {
      await api.deleteUpdate(updateId);
    } finally {
      await qcRef!.invalidateQueries({ queryKey: keys.projects });
    }
  },

  async addPastProject(input: api.PastProjectInput) {
    await api.addPastProject(input);
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
  },

  async updatePastProject(id: string, input: api.PastProjectInput) {
    await api.updatePastProject(id, input);
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
  },

  async deletePastProject(id: string) {
    await api.deletePastProject(id);
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
  },

  async vouch(projectId: string, voucheeId: string, skills: string[], comment: string) {
    await api.vouchFor(projectId, voucheeId, skills, comment);
    await refreshTrust(); // a vouch changes the record, not projects or applications
  },
  async requestOwnership(projectId: string) { await api.requestOwnership(projectId); await refreshAll(); },
  async respondToClaim(claimId: string, approve: boolean) { await api.respondOwnershipClaim(claimId, approve); await refreshAll(); },
  async transferProject(projectId: string, newOwnerId: string) { await api.transferProject(projectId, newOwnerId); await refreshAll(); },
  async leaveProject(projectId: string) { await api.leaveProject(projectId); await refreshAll(); },
  async removeMember(projectId: string, userId: string) { await api.removeMember(projectId, userId); await refreshAll(); },
  async confirmContribution(contributionId: string) { await api.confirmContribution(contributionId); await qcRef!.invalidateQueries({ queryKey: ['confirmations'] }); },
  async setContributionSummary(projectId: string, summary: string) { await api.setContributionSummary(projectId, summary); await qcRef!.invalidateQueries({ queryKey: ['contributions'] }); },
  async setProjectVideo(projectId: string, url: string | null) { await api.setProjectVideo(projectId, url); await refreshProjects(); },
  async setProjectScreenshots(projectId: string, urls: string[]) { await api.setProjectScreenshots(projectId, urls); await refreshProjects(); },
  async setProjectDemoUrl(projectId: string, url: string) { await api.setProjectDemoUrl(projectId, url); await refreshProjects(); },
  async shipProject(projectId: string, note: string, built?: string) { await api.shipProject(projectId, note, built); await refreshAll(); await refreshTrust(); await qcRef!.invalidateQueries({ queryKey: badgesKey }); },
  async updateShowcase(projectId: string, note: string, built: string) { await api.updateShowcase(projectId, note, built); await refreshAll(); await qcRef!.invalidateQueries({ queryKey: ['showcase', projectId] }); },

  async updateMe(patch: Partial<User>) {
    await api.updateProfile(patch);
    await qcRef!.invalidateQueries({ queryKey: keys.profiles });
    const { data } = await supabase.auth.getSession();
    if (data.session) requestEmbedding('profile', data.session.user.id);
  },
};
