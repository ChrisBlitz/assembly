import type { ReactNode } from 'react';
import type { Application, Project, ProjectUpdate as Update, Role, User } from '@/types';

export type ProjectWebProps = {
  project: Project; owner?: User; users: User[]; me: User; isOwner: boolean; isMember: boolean; dormant: boolean; closed: boolean;
  applyable: Role[]; myLive: Application[]; similar: Project[]; updates: Update[];
  vouchState: (uid: string) => 'eligible' | 'done' | null; onVouch: (uid: string) => void; onManage: (uid: string, name: string) => void;
  onMenu: () => void; onShare: () => void; onPost: () => void; onApply: (roleId?: string) => void; onWorkspace: () => void;
  /** Existing real sections the design has no slot for (showcase, GitHub repo, case study, pulse, suggested teammates, collaboration…), rendered under the design's sections. */
  extras?: ReactNode;
  /** Replies for one update (members only), from the existing hook + composer. */
  renderReplies: (u: Update) => ReactNode;
};

/** The browser's project page (ProjectWeb.web.tsx). Phones keep the existing project screen, so this renders nothing there. */
export function ProjectWeb(_props: ProjectWebProps): ReactNode {
  return null;
}
