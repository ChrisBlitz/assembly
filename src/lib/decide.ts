import { router } from 'expo-router';
import { Alert } from '@/lib/alert';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';

export interface DecisionContext {
  applicationId: string;
  applicantName: string;
  projectId: string;
  projectName: string;
  roleTitle: string;
}

/** Accept: instant, with a toast that shows the person joined. Returns true on success. */
export async function acceptApplication(c: DecisionContext): Promise<boolean> {
  try {
    await actions.decide(c.applicationId, 'accepted');
    success();
    toast.show({
      title: `${c.applicantName} joined ${c.projectName}`,
      message: `Added to the team as ${c.roleTitle}`,
      actionLabel: 'View team',
      onAction: () => router.push(`/project/${c.projectId}`),
    });
    return true;
  } catch (e) {
    warn();
    Alert.alert('Couldn’t accept', friendlyMessage(e));
    return false;
  }
}

/** Decline asks first (it tells someone no); resolves true if it went through. */
export function declineApplication(c: DecisionContext): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(`Decline ${c.applicantName}?`, `They’ll see their application to ${c.roleTitle} was declined.`, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      {
        text: 'Decline',
        style: 'destructive',
        onPress: async () => {
          try {
            await actions.decide(c.applicationId, 'declined');
            warn();
            toast.show({ title: 'Application declined', message: `${c.applicantName} · ${c.roleTitle}`, tone: 'info' });
            resolve(true);
          } catch (e) {
            Alert.alert('Couldn’t decline', friendlyMessage(e));
            resolve(false);
          }
        },
      },
    ], { onDismiss: () => resolve(false) });
  });
}
