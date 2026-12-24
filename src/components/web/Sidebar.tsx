import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { Bell, BookOpen, Bookmark, Flag, Compass, Eye, FileText, Home, Inbox, Layers, LayoutGrid, MapPin, MessageSquare, Pencil, Plus, Rocket, Search, ShieldCheck, SlidersHorizontal, Target, Users } from 'lucide-react-native';
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { Avatar } from '@/components/ui/Avatar';
import { FeedbackSheet } from '@/components/FeedbackSheet';
import { Tip } from '@/components/web/Tip';
import { Tx } from '@/components/web/ui';
import { projectHealth } from '@/lib/health';
import { RAIL, SUBNAV, sectionOf } from '@/lib/layout';
import { openPalette } from '@/lib/commandPalette';
import { useNotifications } from '@/lib/notifications';
import { useSaved } from '@/lib/saved';
import { sprintClock } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project } from '@/types';

const hov = (s: unknown) => !!(s as { hovered?: boolean }).hovered;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
type IconC = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** The id in /project/<id>, /workspace/<id> … (the project the page is about). */
const projectIdOf = (pathname: string) => pathname.match(/^\/(?:project|workspace|apply|edit-project|showcase)\/([^/?]+)/)?.[1];

/** Pages can put buttons at the right end of the top bar (the design's per-page actions). */
const ActionsCtx = createContext<{ actions: ReactNode; set: (n: ReactNode) => void }>({ actions: null, set: () => {} });
export function TopBarProvider({ children }: { children: ReactNode }) {
  const [actions, set] = useState<ReactNode>(null);
  return <ActionsCtx.Provider value={{ actions, set }}>{children}</ActionsCtx.Provider>;
}
/** Call from a page: `useTopBarActions(<Button/>)`. Cleared when the page unmounts. */
export function useTopBarActions(node: ReactNode) {
  const { set } = useContext(ActionsCtx);
  useEffect(() => { set(node); return () => set(null); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Badge({ n }: { n: number }) {
  return (
    <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, borderWidth: 2, borderColor: WEB_EXTRA.sunken }}>
      <Tx s={10} w={600} tone="white" lh={1.2}>{n > 99 ? '99+' : n}</Tx>
    </View>
  );
}

/** One 40×40 rail button (radius 12). Active = ink with a white icon. */
function RailButton({ label, Icon, active, onPress, count, dashed, size = 19, inScroll }: { label: string; Icon: IconC; active?: boolean; onPress: () => void; count?: number; dashed?: boolean; size?: number; inScroll?: boolean }) {
  return (
    <Tip label={label} native={inScroll}>
    <Pressable {...({ dataSet: { asm: 'rail' }, 'aria-current': active ? 'page' : undefined } as object)} onPress={onPress} accessibilityRole="link" accessibilityLabel={count ? `${label}, ${count} unread` : label} {...(active ? ({ 'aria-current': 'page' } as object) : {})}
      style={(s) => ({ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? colors.ink : hov(s) ? colors.raised : 'transparent', borderWidth: dashed ? 1.5 : 0, borderStyle: dashed ? 'dashed' : 'solid', borderColor: WEB_EXTRA.borderStrong })}>
      <Icon size={size} color={active ? colors.onInk : colors.mute} strokeWidth={1.7} />
      {count ? <Badge n={count} /> : null}
    </Pressable>
    </Tip>
  );
}

/** A team (a project I'm on, or one I applied to: dashed) with its health dot. */
function TeamTile({ project, active, pending }: { project: Project; active: boolean; pending?: boolean }) {
  const h = projectHealth(project);
  const dot = project.shippedAt ? WEB_EXTRA.dotShipped : h.status === 'active' ? WEB_EXTRA.dotShipped : h.status === 'at_risk' ? WEB_EXTRA.dotBuilding : WEB_EXTRA.dotIdea;
  return (
    <Tip native label={`${project.name}${pending ? ' (application pending)' : ` · ${h.label}`}`}>
    <Pressable {...({ dataSet: { asm: 'rail' } } as object)} onPress={() => router.navigate((pending ? `/project/${project.id}` : `/workspace/${project.id}`) as Href)} accessibilityRole="link" accessibilityLabel={`${project.name}${pending ? ', application pending' : `, ${h.label}`}`}
      style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: active ? 2 : pending ? 1.5 : 1, borderStyle: pending ? 'dashed' : 'solid', borderColor: active ? colors.ink : pending ? WEB_EXTRA.borderStrong : colors.line }}>
      <Tx s={15} w={600}>{(project.name.trim()[0] ?? '?').toUpperCase()}</Tx>
      <View style={{ position: 'absolute', right: -3, bottom: -3, width: 12, height: 12, borderRadius: 6, backgroundColor: dot, borderWidth: 2, borderColor: colors.bg }} />
    </Pressable>
    </Tip>
  );
}

/** The 68px icon rail: logo, search, Home, Discover, Inbox, Notifications, then your Teams, Settings and you. */
export function IconRail() {
  const pathname = usePathname();
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  const { items } = useNotifications();
  const unread = items.filter((n) => !n.readAt);
  const unreadMessages = unread.filter((n) => n.type === 'direct_message' || n.type === 'mention').length;
  const mine = projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id)).filter((p) => !p.shippedAt && p.lifecycle !== 'dormant').slice(0, 5);
  const appliedIds = new Set(applications.filter((a) => a.applicantId === me.id && a.status === 'pending').map((a) => a.projectId));
  const pendingProjects = projects.filter((p) => appliedIds.has(p.id) && !mine.some((m) => m.id === p.id)).slice(0, 3);
  const here = projectIdOf(pathname);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    if (document.getElementById('asm-rail-css')) return;
    const el = document.createElement('style'); el.id = 'asm-rail-css';
    el.textContent = `[data-asm="rail"]:focus-visible{outline:2px solid ${colors.ink};outline-offset:2px}`;
    document.head.appendChild(el);
  }, []);
  const go = (href: Href) => router.navigate(href);
  const section = sectionOf(pathname);
  const onTeam = !!here && mine.some((p) => p.id === here);

  return (
    <View accessibilityRole={'navigation' as never} accessibilityLabel="Workspaces" style={{ width: RAIL, backgroundColor: WEB_EXTRA.sunken, borderRightWidth: 1, borderRightColor: colors.line, alignItems: 'center', paddingVertical: 14, gap: 10 }} className="h-full">
      <Pressable accessibilityRole="link" accessibilityLabel="Assembly home" onPress={() => go('/')} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><BrandMark size={40} /></Pressable>
      <RailButton label={`Search, command ${isMac ? '⌘' : 'Ctrl '}K`} Icon={Search} onPress={() => openPalette()} />
      <RailButton label="Home" Icon={Home} active={pathname === '/' || pathname === '/create'} onPress={() => go('/')} />
      <RailButton label="Discover" Icon={Compass} active={section === 'discover' || (/^\/(project|apply)\//.test(pathname) && !onTeam)} onPress={() => go('/discover')} />
      <RailButton label="Inbox" Icon={Inbox} active={pathname === '/inbox' || pathname.startsWith('/chat')} count={unreadMessages} onPress={() => go('/inbox')} />
      <RailButton label="Notifications" Icon={Bell} active={pathname === '/notifications'} count={unread.length} onPress={() => go('/notifications')} />

      {/* Teams scroll on short windows, so the settings and profile buttons below always stay reachable. */}
      <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={{ alignItems: 'center', gap: 10, paddingBottom: 6 }} showsVerticalScrollIndicator={false}>
        <View style={{ width: 28, height: 1, backgroundColor: colors.line }} />
      <Tx mono s={10} tone="ink3" lh={1.5} style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>Teams</Tx>
      {mine.map((p) => <TeamTile key={p.id} project={p} active={here === p.id} />)}
      {pendingProjects.map((p) => <TeamTile key={p.id} project={p} active={here === p.id} pending />)}
      <RailButton label="Create project" Icon={Plus} dashed size={17} inScroll onPress={() => go('/create')} />

      </ScrollView>
      <View style={{ gap: 10, alignItems: 'center' }}>
        <RailButton label="Report a problem" Icon={Flag} onPress={() => setReporting(true)} />
        <FeedbackSheet visible={reporting} onClose={() => setReporting(false)} />
        <RailButton label="Settings" Icon={SlidersHorizontal} active={pathname === '/edit-profile' || pathname === '/github-sync'} onPress={() => go('/edit-profile')} />
        <Tip label="Your profile"><Pressable {...({ dataSet: { asm: 'rail' }, 'aria-current': pathname === '/profile' ? 'page' : undefined } as object)} onPress={() => go('/profile')} accessibilityRole="link" accessibilityLabel={`Your profile, ${me.name}`}
          style={{ padding: 2, borderWidth: 2, borderColor: pathname === '/profile' ? colors.ink : 'transparent', borderRadius: 22 }}>
          <Avatar user={me} size={32} />
        </Pressable></Tip>
      </View>
    </View>
  );
}

/** A sub-navigation row: 32px, 13.5px, active = pressed fill. */
export function SubItem({ label, Icon, active, onPress, count }: { label: string; Icon: IconC; active?: boolean; onPress: () => void; count?: number | string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityState={{ selected: !!active }} accessibilityLabel={label}
      style={(s) => ({ height: 32, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, backgroundColor: active ? colors.raised : hov(s) ? WEB_EXTRA.sunken : 'transparent' })}>
      <Icon size={16} color={active ? colors.ink : colors.mute} strokeWidth={1.7} />
      <Tx s={13.5} w={active ? 500 : 400} tone={active ? 'ink' : 'ink2'} style={{ flex: 1 }}>{label}</Tx>
      {count !== undefined && count !== '' && count !== 0 ? <Tx mono s={12} w={500} tone="ink3">{count}</Tx> : null}
    </Pressable>
  );
}

/** Discover's section (the design): ranked seats, every project, your lists. */
function DiscoverNav() {
  const pathname = usePathname();
  const { tab, scope } = useGlobalSearchParams<{ tab?: string; scope?: string }>();
  const { ids: saved } = useSaved();
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const seats = projects.filter((p) => p.ownerId !== me.id && !p.team.some((t) => t.userId === me.id) && p.recruiting && !p.shippedAt && p.lifecycle === 'active' && p.roles.some((r) => !r.filled)).length;
  const myProject = projects.find((p) => p.ownerId === me.id && !p.shippedAt);
  return (
    <>
      <View style={{ paddingTop: 4, paddingHorizontal: 10, paddingBottom: 8 }}><Tx s={15} w={600}>Discover</Tx></View>
      <SubItem label="Seats for you" Icon={Target} count={seats} active={(pathname === '/discover' && scope !== 'all') || /^\/(project|apply)\//.test(pathname)} onPress={() => router.navigate('/discover')} />
      <SubItem label="All projects" Icon={Layers} count={projects.length} active={pathname === '/discover' && scope === 'all'} onPress={() => router.navigate('/discover?scope=all' as Href)} />
      <SubItem label="Saved" Icon={Bookmark} count={saved.length} active={pathname === '/library' && tab !== 'recent'} onPress={() => router.navigate('/library?tab=saved' as Href)} />
      <SubItem label="Recently viewed" Icon={Eye} active={pathname === '/library' && tab === 'recent'} onPress={() => router.navigate('/library?tab=recent' as Href)} />
      <SubItem label="Saved builders" Icon={Users} active={pathname === '/shortlists'} onPress={() => router.navigate('/shortlists' as Href)} />
      <SubItem label="Demo Day" Icon={Rocket} active={pathname === '/shipped'} onPress={() => router.navigate('/shipped')} />
      {myProject ? <SubItem label="Builders for my project" Icon={Users} onPress={() => router.navigate(`/project/${myProject.id}` as Href)} /> : null}
    </>
  );
}

/** A project's section: name, status, sprint bar, then Overview / Board / Roadmap / Team / Discussion / Contributions. */
function ProjectNav({ id }: { id: string }) {
  const pathname = usePathname();
  const { tab, view } = useGlobalSearchParams<{ tab?: string; view?: string }>();
  const me = useStore((s) => s.me);
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  const applications = useStore((s) => s.applications);
  if (!project) return <View style={{ paddingHorizontal: 10 }}><Tx s={15} w={600}>Project</Tx></View>;
  const member = project.team.some((t) => t.userId === me.id);
  const owner = project.ownerId === me.id;
  const clock = sprintClock(project);
  const pending = applications.filter((a) => a.projectId === id && a.status === 'pending').length;
  const inWorkspace = pathname.startsWith('/workspace/');
  const dormant = project.lifecycle === 'dormant';
  const chip = project.shippedAt ? { bg: colors.liveSoft, bd: WEB_EXTRA.chipShipped, fg: colors.liveInk, dot: WEB_EXTRA.dotShipped, t: 'Shipped' } : project.stage === 'idea' ? { bg: colors.neutralSoft, bd: '#DDD9CF', fg: colors.neutralInk, dot: WEB_EXTRA.dotIdea, t: 'Idea' } : { bg: colors.warnSoft, bd: '#EBD79C', fg: colors.warnInk, dot: WEB_EXTRA.dotBuilding, t: 'Building' };
  return (
    <>
      <View style={{ paddingTop: 4, paddingHorizontal: 10, paddingBottom: 8, gap: 5 }}>
        <View className="flex-row flex-wrap items-center gap-2">
          <Tx s={16} w={600} numberOfLines={1}>{project.name}</Tx>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 22, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: chip.bd, backgroundColor: chip.bg }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: chip.dot }} /><Tx s={12} lh={1} style={{ color: chip.fg }}>{dormant ? 'Paused' : chip.t}</Tx>
          </View>
        </View>
        <Tx s={12.5} tone="ink3">{project.shippedAt ? 'Shipped' : clock ? `Sprint ${project.sprintNumber ?? 1} · day ${clock.day} of ${clock.total}` : 'Sprint not started'}</Tx>
        {clock && !project.shippedAt ? (
          <View accessibilityRole="image" style={{ flexDirection: 'row', gap: 2, marginTop: 2 }} accessibilityLabel={`Sprint day ${clock.day} of ${clock.total}`}>
            {Array.from({ length: Math.min(clock.total, 30) }, (_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < clock.day ? colors.ink : colors.raised }} />)}
          </View>
        ) : null}
      </View>
      {member ? (
        <>
          <SubItem label="Overview" Icon={FileText} active={(inWorkspace && !view && tab !== 'discussion') || pathname.startsWith('/project/')} onPress={() => router.navigate(`/workspace/${id}` as Href)} />
          <SubItem label="Board" Icon={LayoutGrid} active={inWorkspace && view === 'board'} onPress={() => router.navigate(`/workspace/${id}?view=board` as Href)} />
          <SubItem label="Roadmap" Icon={MapPin} active={inWorkspace && view === 'roadmap'} onPress={() => router.navigate(`/workspace/${id}?view=roadmap` as Href)} />
          <SubItem label="Team" Icon={Users} count={project.team.length} active={inWorkspace && view === 'team'} onPress={() => router.navigate(`/workspace/${id}?view=team` as Href)} />
          <SubItem label="Notes" Icon={BookOpen} active={inWorkspace && view === 'notes'} onPress={() => router.navigate(`/workspace/${id}?view=notes` as Href)} />
          <SubItem label="Discussion" Icon={MessageSquare} active={inWorkspace && tab === 'discussion'} onPress={() => router.navigate(`/workspace/${id}?tab=discussion` as Href)} />
          <SubItem label="Contributions" Icon={ShieldCheck} active={inWorkspace && view === 'contributions'} onPress={() => router.navigate(`/workspace/${id}?view=contributions` as Href)} />
        </>
      ) : <SubItem label="Overview" Icon={FileText} active={pathname.startsWith('/project/')} onPress={() => router.navigate(`/project/${id}` as Href)} />}
      {member || owner ? <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 4 }} /> : null}
      {member ? <SubItem label="Project page" Icon={Compass} active={pathname.startsWith('/project/')} onPress={() => router.navigate(`/project/${id}` as Href)} /> : null}
      {owner ? <SubItem label="Applications" Icon={Users} count={pending || undefined} active={pathname === '/requests' || pathname.startsWith('/applicant/')} onPress={() => router.navigate('/requests')} /> : null}
      {owner ? <SubItem label="Edit project" Icon={Pencil} active={pathname.startsWith('/edit-project/')} onPress={() => router.navigate(`/edit-project/${id}` as Href)} /> : null}
    </>
  );
}

/** The contextual sidebar (desktop, 232px): changes with the section. Nothing on pages that have no section. */
export function SubNav() {
  const pathname = usePathname();
  const projects = useStore((s) => s.projects);
  const me = useStore((s) => s.me);
  let section = sectionOf(pathname);
  if (!section) return null;
  const id = projectIdOf(pathname) ?? projects.find((p) => p.ownerId === me.id)?.id;
  // Looking at a project you're not on (you came from Discover): the sidebar stays Discover's, as in the design.
  const theirs = projects.find((p) => p.id === projectIdOf(pathname));
  if (section === 'project' && theirs && /^\/(project|apply)\//.test(pathname) && !(theirs.ownerId === me.id || theirs.team.some((t) => t.userId === me.id))) section = 'discover';
  return (
    <View accessibilityRole={'navigation' as never} accessibilityLabel={section === 'discover' ? 'Discover' : 'Project'} style={{ width: SUBNAV, borderRightWidth: 1, borderRightColor: colors.line, paddingVertical: 16, paddingHorizontal: 12, gap: 8 }} className="h-full bg-bg">
      {section === 'discover' ? <DiscoverNav /> : id ? <ProjectNav id={id} /> : null}
    </View>
  );
}

/** The 48px bar above every page: breadcrumb on the left, the page's actions on the right. */
export function TopBar() {
  const pathname = usePathname();
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const { actions } = useContext(ActionsCtx);
  const { view, tab } = useGlobalSearchParams<{ view?: string; tab?: string }>();
  const id = projectIdOf(pathname);
  const proj = projects.find((p) => p.id === id);
  const name = proj?.name;
  const meId = useStore((s) => s.me.id);
  const theirs = !!proj && proj.ownerId !== meId && !proj.team.some((t) => t.userId === meId);
  const p = pathname;
  const parts: string[] = [];
  if (p === '/') parts.push('Home');
  else if (p === '/discover') parts.push('Discover');
  else if (p === '/library') parts.push('Discover', tab === 'recent' ? 'Recently viewed' : 'Saved');
  else if (p === '/shipped') parts.push('Discover', 'Demo Day');
  else if (p.startsWith('/project/')) parts.push(...(theirs ? ['Discover'] : []), name ?? 'Project');
  else if (p.startsWith('/apply/')) parts.push(...(theirs ? ['Discover'] : []), name ?? 'Project', 'Apply');
  else if (p.startsWith('/workspace/')) parts.push(name ?? 'Project', view === 'board' ? 'Board' : view === 'roadmap' ? 'Roadmap' : view === 'team' ? 'Team' : view === 'notes' ? 'Notes' : view === 'contributions' ? 'Contributions' : tab === 'discussion' ? 'Discussion' : 'Overview');
  else if (p.startsWith('/edit-project/')) parts.push(name ?? 'Project', 'Edit');
  else if (p.startsWith('/showcase/')) parts.push(name ?? 'Project', 'Showcase');
  else if (p === '/requests') parts.push('Applications');
  else if (p.startsWith('/applicant/')) parts.push('Applications', 'Review');
  else if (p === '/inbox') parts.push('Inbox');
  else if (p.startsWith('/chat/')) parts.push('Inbox', users.find((u) => u.id === p.split('/')[2])?.name ?? 'Conversation');
  else if (p === '/notifications') parts.push('Notifications');
  else if (p === '/profile') parts.push('Profile');
  else if (p.startsWith('/u/')) parts.push('Profile', users.find((u) => u.id === p.split('/')[2])?.name ?? 'Builder');
  else if (p === '/edit-profile') parts.push('Settings');
  else if (p === '/github-sync') parts.push('Settings', 'GitHub');
  else if (p === '/create') parts.push('Home', 'Create project');
  else parts.push('Assembly');
  return (
    <View accessibilityRole={'banner' as never} style={{ height: 48, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24 }} className="bg-bg">
      <View className="flex-row items-center gap-1.5">
        {parts.map((c, i) => (
          <View key={`${c}-${i}`} className="flex-row items-center gap-1.5">
            {i > 0 ? <Tx s={13} tone="ink3">›</Tx> : null}
            <Tx s={13} w={i === parts.length - 1 ? 500 : 400} tone={i === parts.length - 1 ? 'ink' : 'ink3'} numberOfLines={1}>{c}</Tx>
          </View>
        ))}
      </View>
      <View className="flex-row items-center gap-2">{actions}</View>
    </View>
  );
}
