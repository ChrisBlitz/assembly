export type Stage = 'idea' | 'building' | 'live';
export type Category =
  | 'Software'
  | 'Developer Tools'
  | 'AI / ML'
  | 'Fintech'
  | 'Health'
  | 'Climate'
  | 'Education'
  | 'Games'
  | 'Social';
export type ExperienceLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Any';
export type ApplicationStatus = 'pending' | 'accepted' | 'declined' | 'expired';
/** What an owner can set; 'expired' is only ever set by the daily health sweep. */
export type DecisionStatus = 'accepted' | 'declined';
export type WorkMode = 'remote' | 'onsite' | 'hybrid';
export type UpdateKind = 'progress' | 'shipped' | 'blocked' | 'learned';
export type Lifecycle = 'active' | 'dormant';

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  /** Human-readable target, e.g. "Dec 2026". */
  target: string;
  /** Roadmap fields (migration 018): the phase it belongs to, a real target date (YYYY-MM-DD) and one milestone it waits on. */
  phase?: string;
  targetOn?: string;
  dependsOn?: string;
  /** Who owns this checklist item (a teammate). Needs migration 027. */
  assigneeId?: string;
  /** Roadmap milestone fields (migration 035): what the step means, and the weeks of the roadmap it covers. */
  details?: string; startWeek?: number; endWeek?: number; position?: number;
}

export interface PastProject {
  id: string;
  name: string;
  summary: string;
  role: string;
  year: string;
  tech: string[];
}

export interface GithubStats {
  repos: number;
  followers: number;
  contributions: number;
  topLanguages: string[];
}

export interface User {
  id: string;
  /** Figma handle or profile link. Needs migration 025. */
  figma?: string;
  country?: string;
  /** IANA zone, e.g. Asia/Kolkata */
  timezone?: string;
  languages: string[];
  university: string;
  degree: string;
  /** False until the new-user onboarding is finished or skipped. */
  onboarded: boolean;
  avatarUrl?: string;
  name: string;
  handle: string;
  bio: string;
  /** Hue 0-360, used to tint the generated avatar. */
  hue: number;
  headline: string;
  skills: string[];
  interests: string[];
  weeklyHours: number;
  github?: string;
  /** How they prefer to communicate (same options as a project's). Needs migration 018. */
  communication?: string;
  /** Up to 3 repo names the person chose to feature on their profile. Needs migration 018. */
  featuredRepos?: string[];
  /** Opt-in public builder page at /b/<handle> (migration 058). */
  publicProfile?: boolean;
  /** Show the Verified Builder badge to other people and on the public page (default on). SQL 061. */
  passportVisible?: boolean;
  experience: ExperienceLevel;
  pastProjects?: PastProject[];
  githubStats?: GithubStats;
}

export interface Role {
  id: string;
  title: string;
  description: string;
  skills: string[];
  hoursPerWeek: number;
  filled: boolean;
  workMode: WorkMode;
}

export interface TeamMember {
  userId: string;
  role: string;
  joinedAt: string;
}

export interface ProjectUpdate {
  id: string;
  kind: UpdateKind;
  linkUrl?: string;
  /** Optional headline (seed data has one; user posts are body-only). */
  title: string;
  body: string;
  authorId?: string;
  isAnnouncement: boolean;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  stage: Stage;
  techStack: string[];
  ownerId: string;
  team: TeamMember[];
  roles: Role[];
  weeklyHours: number;
  experience: ExperienceLevel;
  githubUrl?: string;
  demoUrl?: string;
  updates: ProjectUpdate[];
  milestones: Milestone[];
  isRemote: boolean;
  acceptsInternational: boolean;
  communication: string;
  languages: string[];
  country?: string;
  recruiting: boolean;
  coverUrl?: string;
  /** Showcase screenshots, owner-managed, up to 6. Needs migration 015. */
  screenshots: string[];
  /** What is in V1, and what is deliberately out of scope. */
  mvpIn: string; mvpOut: string;
  /** Tool links beside GitHub: the design file and the team chat invite (https). */
  figmaUrl?: string; discordUrl?: string;
  /** The day the sprint ends (YYYY-MM-DD), at most 30 days after the project is posted. */
  sprintEndsOn?: string;
  /** The proposed length while recruiting (7-30 days); the clock only starts at Start Sprint. Needs migration 031. */
  sprintDays?: number;
  /** The whole roadmap's planned length in weeks (any length); it is worked through in sprints of up to 30 days. Needs migration 035. */
  roadmapWeeks?: number;
  /** When Sprint 1 started (the roadmap clock), and which sprint is running now. */
  roadmapStartedAt?: string; sprintNumber?: number; sprintCompletedAt?: string;
  /** When the sprint was started (it needs the three tool links and a teammate). Needs migration 027. */
  sprintStartedAt?: string;
  /** A link to a demo video (YouTube, Loom, Vimeo…). Needs migration 018. */
  demoVideoUrl?: string;
  lifecycle: Lifecycle;
  /** A draft: only its owner sees it, nobody can apply (migration 056). Older databases: always false. */
  isDraft?: boolean;
  /** Set when the owner archived it: hidden from Discover, kept for the record, closed to applications (migration 056). */
  archivedAt?: string;
  /** The founder made the shipped project's showcase public at /built/<id> (migration 058). */
  publicShowcase?: boolean;
  dormantSince?: string;
  shippedAt?: string;
  /** The founder's write-up of a shipped project (SQL 061). */
  caseStudy?: string;
  shippedNote?: string;
  /** What the team actually built, written when shipping (migration 037). */
  shippedBuilt?: string;
  location?: string;
  lastActivityAt: string;
  /** Last real progress (an update, a finished task, a reached milestone). Unlike lastActivityAt, edits and toggles don't move it. null = none yet; undefined = migration 018 not run. */
  lastProgressAt?: string | null;
  createdAt: string;
}

/** Snapshot of a past project the applicant chose to highlight. */
export interface HighlightedWork {
  name: string;
  role: string;
  year: string;
  summary: string;
}

export interface Application {
  highlightedSkills: string[];
  highlightedWork: HighlightedWork[];
  id: string;
  projectId: string;
  roleId: string;
  applicantId: string;
  message: string;
  status: ApplicationStatus;
  createdAt: string;
  /** Where an open application is in the owner's process. Needs migration 018. */
  stage: ApplicationStage;
  interviewAt?: string;
  interviewNote?: string;
  /** The exact thing they will ship in Week 1 (at most 100 words) and the weekly hours they agreed to. Needs migration 025. */
  week1Proposal: string;
  stakeAgreedHours?: number;
  /** What they can bring to the team, in their words (migration 037). */
  contribution?: string;
}
export type ApplicationStage = 'applied' | 'reviewing' | 'interviewing';

export type NotificationType =
  | 'member_joined' | 'application_waiting' | 'first_update_reminder'
  | 'application_received' | 'application_accepted' | 'application_declined' | 'project_update'
  | 'project_dormant' | 'application_expired' | 'member_left' | 'member_removed'
  | 'vouch_received' | 'ownership_claim' | 'ownership_transferred'
  | 'new_project' | 'milestone_done' | 'task_assigned' | 'direct_message'
  | 'sprint_started' | 'badge_earned' | 'project_shipped' | 'intro_scheduled' | 'pulse_due' | 'pulse_missed' | 'pulse_flagged' | 'pulse_blocked' | 'member_reinstated'
  | 'contribution_acknowledged' | 'contribution_disputed' | 'contribution_clarified' | 'contribution_resolved' | 'task_in_review'
  | 'mention' | 'task_comment' | 'update_reply' | 'sprint_ended' | 'team_invite' | 'invite_accepted' | 'moderation_action' | 'appeal_decided' | 'handover_needed' | 'project_health' | 'peer_feedback';

/** System-written record of someone's work on a project. Survives leaving or project deletion. */
export interface Contribution {
  id: string;
  userId: string;
  projectId?: string;
  projectName: string;
  roleTitle: string;
  joinedAt: string;
  leftAt?: string;
  endedReason?: 'left' | 'removed';
  updatesCount: number;
  shipped: boolean;
  sprintsCompleted: number;
  /** Finished tasks assigned to them (written by a trigger). Needs migration 015. */
  tasksDone: number;
  /** Weekly Pulse Check check-ins they made. Needs migration 027. */
  checkinsCount: number;
  /** Their own description of what they did. Self-written — shown as such. */
  summary: string;
}

export interface ContributionConfirmation { id: string; contributionId: string; confirmerId: string; createdAt: string }

export interface Vouch {
  id: string;
  projectId?: string;
  projectName: string;
  voucherId: string;
  voucheeId: string;
  skills: string[];
  comment: string;
  createdAt: string;
}

export type ResourceKind = 'discord' | 'slack' | 'github' | 'figma' | 'onshape' | 'trello' | 'notion' | 'drive' | 'other';

export interface ProjectBrief { welcome: string; expectations: string; commitment: string }
export interface ProjectResource { id: string; kind: ResourceKind; title: string; url: string; note: string }
export interface SetupStep { id: string; title: string }
export interface Sprint {
  id: string; projectId: string; name: string; goal: string;
  startsOn: string; endsOn: string; status: 'active' | 'completed'; completedAt?: string;
}
export interface ChatMessage { id: string; projectId: string; senderId?: string; kind: 'user' | 'system'; body: string; createdAt: string }

export interface OwnershipClaim {
  id: string;
  projectId: string;
  claimantId: string;
  status: 'pending' | 'approved' | 'rejected' | 'auto_approved';
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  actorId?: string;
  projectId?: string;
  applicationId?: string;
  updateId?: string;
  detail?: string;
  readAt?: string;
  createdAt: string;
}

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export interface Task {
  id: string; projectId: string; title: string; description: string; status: TaskStatus;
  assigneeId?: string; dueOn?: string; createdBy?: string; createdAt: string;
  /** Needs migration 014; defaults apply until it has run. */
  priority: TaskPriority; blocked: boolean; blockedReason: string; milestoneId?: string;
  /** When it last changed status (migration 035); feeds the weekly check-in. */
  statusChangedAt?: string; completedAt?: string;
  /** The sprint board (migration 063): which sprint it belongs to, what was planned, submitted and approved. */
  sprintNo?: number; acceptance?: string; startNote?: string; startedAt?: string; submittedSummary?: string; submittedAt?: string; approvedAt?: string;
}
export type TaskPriority = 'low' | 'normal' | 'high';
export interface ProjectFile { id: string; projectId: string; name: string; path: string; size: number; mime: string; uploadedBy?: string; createdAt: string }
export interface DirectMessage { id: string; senderId: string; recipientId: string; body: string; createdAt: string }

export interface RoleInput {
  /** Present when editing an existing role. */
  id?: string;
  workMode: WorkMode;
  title: string;
  description: string;
  skills: string[];
  hoursPerWeek: number;
}

export interface MilestoneInput {
  id?: string;
  title: string;
  target: string;
  done: boolean;
  details?: string; startWeek?: number; endWeek?: number;
  /** Starter tasks, created unassigned with the milestone when the project is posted. */
  tasks?: string[];
}

export interface ProjectInput {
  /** Save as a draft (not published). Needs migration 056. */
  draft?: boolean;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  stage: Stage;
  techStack: string[];
  roles: RoleInput[];
  milestones: MilestoneInput[];
  mvpIn?: string;
  mvpOut?: string;
  figmaUrl?: string;
  discordUrl?: string;
  sprintEndsOn?: string;
  roadmapWeeks?: number;
  weeklyHours: number;
  experience: ExperienceLevel;
  location?: string;
  isRemote?: boolean;
  acceptsInternational?: boolean;
  communication?: string;
  languages?: string[];
  country?: string;
  recruiting?: boolean;
  coverUrl?: string;
  githubUrl?: string;
  demoUrl?: string;
}

export type NewProjectInput = ProjectInput;
