import { useDialogLabel } from '@/lib/dialogLabel';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, View, type AlertButton } from 'react-native';
import { Text } from '@/components/ui/Text';

/**
 * Browser alerts: the same Alert.alert(title, message, buttons) API as React Native, drawn as an accessible dialog.
 *  - Escape picks the cancel button (or closes a plain notice); Enter picks the main action.
 *  - Focus moves to the main action when the dialog opens, and Tab cycles the buttons.
 *  - Calls made while a dialog is open queue up (a "Couldn't delete" after a "Delete?" shows next).
 */
type Dialog = { id: number; title: string; message?: string; buttons: AlertButton[] };

let queue: Dialog[] = [];
let seq = 0;
const listeners = new Set<(q: Dialog[]) => void>();
const emit = () => listeners.forEach((l) => l(queue));

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    queue = [...queue, { id: ++seq, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
    emit();
  },
};

function close(d: Dialog, b: AlertButton | undefined) {
  queue = queue.filter((x) => x.id !== d.id);
  emit();
  // Run after the dialog is gone, so a follow-up alert from the handler shows on its own.
  if (b?.onPress) setTimeout(() => b.onPress?.(), 0);
}

export function DialogHost() {
  const [items, setItems] = useState<Dialog[]>(queue);
  useEffect(() => { listeners.add(setItems); return () => { listeners.delete(setItems); }; }, []);
  const d = items[0];
  if (!d) return null;
  return <DialogView key={d.id} d={d} />;
}

function DialogView({ d }: { d: Dialog }) {
  const cancel = d.buttons.find((b) => b.style === 'cancel');
  const actions = d.buttons.filter((b) => b !== cancel);
  // The main action is the last non-cancel button (React Native orders them that way).
  const primary = actions[actions.length - 1] ?? cancel;
  const primaryRef = useRef<ComponentRef<typeof Pressable>>(null);
  const labelRef = useDialogLabel(d.title, true);

  useEffect(() => {
    (primaryRef.current as unknown as HTMLElement | null)?.focus?.();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(d, cancel ?? (d.buttons.length === 1 ? d.buttons[0] : undefined)); }
      else if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); close(d, primary); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [d, cancel, primary]);

  // Cancel first (left), then the actions, the main one last (right): the usual desktop order.
  const ordered = [...(cancel ? [cancel] : []), ...actions];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(d, cancel)}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(27,25,21,0.32)' }}>
        <Pressable accessibilityLabel="Close" onPress={() => close(d, cancel)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View
          ref={labelRef as never}
          accessibilityRole={'alertdialog' as never}
          accessibilityLabel={d.title}
          accessibilityViewIsModal
          style={{ width: '100%', maxWidth: 420, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 32, shadowOffset: { width: 0, height: 12 } }}
          className="gap-2 rounded-xl border border-line bg-surface p-5">
          <Text variant="title" className="text-[17px] font-semibold">{d.title}</Text>
          {d.message ? <Text variant="body" className="text-[13.5px] leading-[19px] text-mute">{d.message}</Text> : null}
          <View className="mt-4 flex-row flex-wrap justify-end gap-2">
            {ordered.map((b, i) => {
              const isPrimary = b === primary;
              const destructive = b.style === 'destructive';
              const tone = isPrimary
                ? destructive ? 'bg-danger border-danger' : 'bg-ink border-ink'
                : 'bg-surface border-line';
              return (
                <Pressable key={`${b.text}-${i}`} ref={isPrimary ? primaryRef : undefined} onPress={() => close(d, b)} accessibilityRole="button"
                  className={`h-8 items-center justify-center rounded-lg border px-3 ${tone}`}>
                  <Text variant="strong" className={`text-[13px] font-semibold ${isPrimary ? 'text-white' : destructive ? 'text-danger' : 'text-ink'}`}>{b.text ?? 'OK'}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}
