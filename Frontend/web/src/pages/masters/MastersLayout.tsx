import { Outlet } from 'react-router-dom';

/**
 * Shell for every `/masters/*` route, nested inside the router's `RequirePermission masters.view`
 * wrapper. The all-masters tab strip is gone (T-4014 D1, Q-UX-02 A): each master page renders its
 * own `PageHeader`, and the Masters hub (`/masters`) lists them all by job.
 */
export function MastersLayout() {
  return <Outlet />;
}
