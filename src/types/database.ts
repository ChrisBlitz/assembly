/**
 * Row shapes returned by Supabase (snake_case). Hand-written to match
 * supabase/migrations/001_schema.sql. Replace with `supabase gen types`
 * output later if you adopt the CLI.
 */
import type {
  ApplicationStatus, Category, ExperienceLevel, GithubStats, HighlightedWork, Lifecycle, Stage, UpdateKind, WorkMode,
} from './index';

export interface PastProjectRow {
  id: string;
  user_id: string;
  name: string;
  role: string;
  year: string;
  summary: string;
  tech: string[];
}

export interface ProfileRow {
  id: string;
  handle: string;
  name: string;
  headline: string;
  bio: string;
  hue: number;
  weekly_hours: number;
  experience: ExperienceLevel;
  github: string | null;
  communication?: string | null;
  featured_repos?: string[] | null;
  public_profile?: boolean | null;
  figma?: string | null;
  avatar_url: string | null;
  skills: string[];
  interests: string[];
  github_stats: GithubStats | null;
  /** Absent if migration 007 hasn't been run yet. */
  onboarded_at?: string | null;
  country?: string | null;
  timezone?: string | null;
  languages?: string[] | null;
  university?: string | null;
  degree?: string | null;
  past_projects: PastProjectRow[];
}

export interface MemberRow { project_id: string; user_id: string; role_title: string; joined_at: string }
export interface RoleRow {
  id: string; project_id: string; title: string; description: string;
  skills: string[]; hours_per_week: number; filled: boolean; work_mode?: WorkMode;
}
export interface UpdateRow {
  id: string; project_id: string; author_id: string | null;
  title: string | null; body: string; created_at: string; kind?: UpdateKind; link_url?: string | null; is_announcement?: boolean;
}
export interface MilestoneRow { id: string; project_id: string; title: string; target: string; done: boolean; position: number; phase?: string | null; target_on?: string | null; depends_on?: string | null; assignee_id?: string | null; details?: string | null; start_week?: number | null; end_week?: number | null; }

export interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  stage: Stage;
  tech_stack: string[];
  weekly_hours: number;
  experience: ExperienceLevel;
  github_url: string | null;
  demo_url: string | null;
  last_activity_at: string;
  created_at: string;
  lifecycle?: Lifecycle;
  dormant_since?: string | null;
  shipped_at?: string | null;
  published_at?: string | null;
  archived_at?: string | null;
  public_showcase?: boolean | null;
  shipped_note?: string | null;
  shipped_built?: string | null;
  location?: string | null;
  is_remote?: boolean;
  accepts_international?: boolean;
  communication?: string | null;
  languages?: string[] | null;
  country?: string | null;
  recruiting?: boolean;
  cover_url?: string | null;
  last_progress_at?: string | null;
  demo_video_url?: string | null;
  mvp_in?: string | null;
  mvp_out?: string | null;
  figma_url?: string | null;
  discord_url?: string | null;
  sprint_ends_on?: string | null;
  sprint_days?: number | null;
  sprint_started_at?: string | null;
  roadmap_weeks?: number | null;
  roadmap_started_at?: string | null;
  sprint_number?: number | null;
  screenshots?: string[] | null;
  project_members: MemberRow[];
  project_roles: RoleRow[];
  project_updates: UpdateRow[];
  milestones: MilestoneRow[];
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: import('./index').NotificationType;
  actor_id: string | null;
  project_id: string | null;
  application_id: string | null;
  update_id: string | null;
  detail?: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ApplicationRow {
  id: string;
  project_id: string;
  role_id: string;
  applicant_id: string;
  message: string;
  status: ApplicationStatus;
  created_at: string;
  highlighted_skills: string[] | null;
  highlighted_work: HighlightedWork[] | null;
  stage?: 'applied' | 'reviewing' | 'interviewing' | null;
  interview_at?: string | null;
  week1_proposal?: string | null;
  stake_agreed_hours?: number | null;
  contribution?: string | null;
  interview_note?: string | null;
}

export interface ContributionRow {
  id: string; user_id: string; project_id: string | null; project_name: string; role_title: string;
  joined_at: string; left_at: string | null; ended_reason: 'left' | 'removed' | null; updates_count: number; shipped: boolean; sprints_completed?: number;
  tasks_done?: number; checkins_count?: number; summary?: string;
}
export interface ConfirmationRow { id: string; contribution_id: string; confirmer_id: string; created_at: string }
export interface VouchRow {
  id: string; project_id: string | null; project_name: string; voucher_id: string; vouchee_id: string;
  skills: string[]; comment: string; created_at: string;
}
export interface ClaimRow {
  id: string; project_id: string; claimant_id: string; status: 'pending' | 'approved' | 'rejected' | 'auto_approved'; created_at: string;
}
