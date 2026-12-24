import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

/** Back to where the person came from, or to `home` when an alert opened this screen first. */
export function useBack(home: Href = '/(tabs)'): () => void {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace(home));
}
