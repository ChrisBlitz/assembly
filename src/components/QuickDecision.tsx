import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Tx } from '@/components/web/ui';
import { acceptApplication, declineApplication } from '@/lib/decide';
import { useStore } from '@/lib/store';
import type { AppNotification } from '@/types';

/** Accept or decline straight from an "applied to your project" notification. Declining still asks first; an answered application shows nothing. */
export function QuickDecision({ n, onDone }: { n: AppNotification; onDone?: () => void }) {
  const app = useStore((s) => s.applications.find((a) => a.id === n.applicationId));
  const project = useStore((s) => s.projects.find((p) => p.id === n.projectId));
  const applicant = useStore((s) => s.users.find((u) => u.id === app?.applicantId));
  const me = useStore((s) => s.me);
  const [busy, setBusy] = useState(false);
  if (n.type !== 'application_received' || !app || app.status !== 'pending' || !project || project.ownerId !== me.id || !applicant) return null;
  const ctx = { applicationId: app.id, applicantName: applicant.name, projectId: project.id, projectName: project.name, roleTitle: project.roles.find((r) => r.id === app.roleId)?.title ?? 'the role' };
  const run = async (fn: typeof acceptApplication) => { setBusy(true); try { if (await fn(ctx)) onDone?.(); } finally { setBusy(false); } };
  return (
    <View accessibilityLabel={`Answer ${applicant.name}’s application`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 60, paddingRight: 16, paddingBottom: 14, flexWrap: 'wrap' }}>
      <Btn size="sm" kind="primary" disabled={busy} onPress={() => run(acceptApplication)}>Accept</Btn>
      <Btn size="sm" danger disabled={busy} onPress={() => run(declineApplication)}>Decline</Btn>
      <Tx s={12} tone="ink3">Read their application first if you are unsure.</Tx>
    </View>
  );
}
