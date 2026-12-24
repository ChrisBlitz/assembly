// Where the person is, and what the Copilot can help with there. Pure (no imports), so it is unit-tested under Node.
export type AssistKind = 'discover' | 'project_fit' | 'project_explain' | 'profile' | 'workspace' | 'sprint_plan' | 'task_help' | 'update_draft' | 'message_draft' | 'conversation_summary' | 'next_steps' | 'github_work' | 'sprint_review' | 'case_study';
export interface AssistAction { kind: AssistKind; label: string; /** needs the person to type something first */ ask?: string; founderOnly?: boolean }

/** Where the person is, and what Copilot can help with there. Pure: the dock calls this with the current address. */
export interface PageContext { page: 'discover' | 'project' | 'workspace' | 'messages' | 'profile' | 'home' | 'other'; title: string; projectId?: string; actions: AssistAction[]; placeholder: string }
export function pageContext(pathname: string, params: Record<string, string | undefined> = {}): PageContext {
  const id = /^\/(?:project|workspace)\/([0-9a-f-]{36})/i.exec(pathname)?.[1] ?? (params.id && /^[0-9a-f-]{36}$/i.test(params.id) ? params.id : undefined);
  if (/^\/discover/.test(pathname)) return { page: 'discover', title: 'Find projects that fit you', placeholder: 'e.g. beginner-friendly Python projects, or a backend role in fintech', actions: [{ kind: 'discover', label: 'Find projects for me', ask: 'What kind of project are you looking for?' }, { kind: 'next_steps', label: 'What should I do next?' }] };
  if (/^\/project\//.test(pathname) && id) return { page: 'project', title: 'About this project', projectId: id, placeholder: 'Ask anything about this project', actions: [{ kind: 'project_fit', label: 'Would I be a good fit?' }, { kind: 'project_explain', label: 'Explain this project', ask: 'What do you want to know about it?' }] };
  if (/^\/workspace\//.test(pathname) && id) return { page: 'workspace', title: 'Help with this project', projectId: id, placeholder: 'e.g. how should we approach authentication?', actions: [
    { kind: 'workspace', label: 'Ask about the project', ask: 'What do you want help with?' }, { kind: 'sprint_plan', label: 'Plan the next sprint', founderOnly: true }, { kind: 'sprint_review', label: 'Draft the sprint review', founderOnly: true }, { kind: 'update_draft', label: 'Draft a project update' }, { kind: 'conversation_summary', label: 'Summarise the team discussion' }] };
  if (/^\/(inbox|chat)/.test(pathname)) return { page: 'messages', title: 'Draft a message', placeholder: 'What do you want to say, and to whom?', actions: [{ kind: 'message_draft', label: 'Draft a message', ask: 'What should the message be about?' }] };
  if (/^\/(edit-profile|profile|u\/)/.test(pathname)) return { page: 'profile', title: 'Your profile', placeholder: '', actions: [{ kind: 'profile', label: 'Improve my profile' }, { kind: 'github_work', label: 'Describe my verified work' }] };
  if (pathname === '/' || pathname === '') return { page: 'home', title: 'Your next steps', placeholder: '', actions: [{ kind: 'next_steps', label: 'What should I work on next?' }, { kind: 'discover', label: 'Find projects for me', ask: 'What kind of project are you looking for?' }] };
  return { page: 'other', title: 'Copilot', placeholder: '', actions: [{ kind: 'next_steps', label: 'What should I do next?' }] };
}

