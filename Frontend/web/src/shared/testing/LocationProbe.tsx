import { useLocation } from 'react-router-dom';

/** Test-only: shows where the app is, so a test can assert on navigation. */
export function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}
