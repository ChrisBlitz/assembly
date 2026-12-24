import { View, type ViewProps } from 'react-native';

/**
 * Browser root view: nothing in the web app uses react-native-gesture-handler (sheets use PanResponder, and the
 * router's web stack has no native gestures), so a plain View keeps ~270 KB of it out of every page load.
 */
export function GestureRoot(props: ViewProps) {
  return <View {...props} />;
}
