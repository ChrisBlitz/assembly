import { useLocalSearchParams } from 'expo-router';
import { ChatThread } from '@/components/ChatThread';

/** A 1:1 conversation (components/ChatThread.tsx). On desktop browsers the Inbox also shows it beside the list. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ChatThread otherId={id} />;
}
