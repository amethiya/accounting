import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';

import { ChooseCompany } from './NoAccess.js';
import { modeOf } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/** The pages of the shell that work without a company. Every other page shows the books of one company. */
const WITHOUT_COMPANY = /^(practice(\/.*)?|notifications|features|ask|__design|\*)$/;

function CompanyPage({ children }: { children: ReactNode }) {
  const inFirm = useSessionStore((state) => modeOf(state.actingContext ?? state.resolvedContext) === 'practice');
  return inFirm ? <ChooseCompany /> : <>{children}</>;
}

/**
 * Someone of an accounting firm who opens a company's page from a bookmark or a link while the firm itself is open is
 * asked which client they mean. Done for the whole list at once, so a new page cannot forget it.
 */
export function companyPages(routes: RouteObject[]): RouteObject[] {
  return routes.map((route) => (route.path === undefined || WITHOUT_COMPANY.test(route.path) ? route : { ...route, element: <CompanyPage>{route.element}</CompanyPage> }));
}
