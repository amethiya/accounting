import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)';

/** True at the `lg` breakpoint and up; the Settings frame switches between the left nav and the drill-in list on it. */
export function useIsDesktop(): boolean {
  const [matches, setMatches] = useState(() => (typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(QUERY).matches));
  useEffect(() => {
    if (!window.matchMedia) return;
    const list = window.matchMedia(QUERY);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return matches;
}
