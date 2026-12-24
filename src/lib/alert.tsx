/**
 * Alerts and confirmations. On iOS and Android this is React Native's own Alert, unchanged (the same object, so tests
 * that spy on react-native's Alert still see every call). The browser version (alert.web.tsx) draws a real dialog,
 * because react-native-web's Alert.alert does nothing: without it, every "Delete?" / "Leave?" would silently fail.
 */
export { Alert } from 'react-native';

/** Renders the browser dialogs. Nothing to render on phones (the OS draws alerts). */
export function DialogHost() {
  return null;
}
