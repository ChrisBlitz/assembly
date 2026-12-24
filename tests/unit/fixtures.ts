// Small builders so every test reads as a scenario, not as boilerplate.
export const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
export const iso = (offsetDays: number) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const user = (o: Record<string, unknown> = {}): any => ({
  id: 'u1', name: 'Sam Lee', handle: 'sam', bio: '', hue: 200, headline: '', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate',
  languages: ['English'], timezone: 'America/New_York', university: '', degree: '', onboarded: true, ...o,
});
export const role = (o: Record<string, unknown> = {}): any => ({ id: 'r1', title: 'Frontend Developer', description: '', skills: ['React'], hoursPerWeek: 6, filled: false, workMode: 'remote', ...o });
export const project = (o: Record<string, unknown> = {}): any => ({
  id: 'p1', name: 'Pulse Ring', tagline: 'A ring that tracks recovery', description: 'Open source wearable firmware and app', category: 'Embedded', stage: 'building',
  techStack: ['C++', 'React Native'], weeklyHours: 8, experience: 'Any', ownerId: 'owner', team: [{ userId: 'owner', role: 'Founder', joinedAt: ago(40) }],
  roles: [role()], milestones: [], updates: [], lifecycle: 'active', recruiting: true, lastActivityAt: ago(1), lastProgressAt: ago(1), createdAt: ago(60),
  isRemote: true, acceptsInternational: true, communication: 'Discord', languages: ['English'], screenshots: [], ...o,
});
export const application = (o: Record<string, unknown> = {}): any => ({ id: 'a1', projectId: 'p1', roleId: 'r1', applicantId: 'u1', message: 'hi', status: 'pending', stage: 'applied', createdAt: ago(1), highlightedSkills: [], highlightedWork: [], ...o });
