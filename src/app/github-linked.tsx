import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

/**
 * Where GitHub sends you back after connecting (assembly://github-linked). The sign-in sheet normally catches it;
 * if the system opens the app instead (some Android browsers), just return to where you were.
 */
export default function GithubLinked() {
  useEffect(() => { if (router.canGoBack()) router.back(); else router.replace('/edit-profile'); }, []);
  return <View className="flex-1 bg-bg" />;
}
