import { useLocalSearchParams } from 'expo-router';

import { SendPapers } from '../features/papers/SendPapers';
import { useBack } from '../shared/session/useBack';

export default function Send() {
  const back = useBack('/(tabs)/papers');
  const asked = useLocalSearchParams<{ kind?: string; month?: string }>();
  return <SendPapers onBack={back} asked={asked} />;
}
