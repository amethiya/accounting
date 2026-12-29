import { createBrowserRouter, RouterProvider } from 'react-router-dom';

import { RequireAuth } from './RequireAuth.js';
import { LoginPage } from '../../pages/auth/LoginPage.js';
import { BrandEditorPage, BrandListPage, NewBrandPage } from '../../pages/branding/index.js';
import { BusinessesPage, FirmPage, FirmsPage, UsagePage, UsersPage } from '../../pages/customers/index.js';
import { FeatureDirectoryPage } from '../../pages/feature-directory/index.js';
import { NotFoundPage } from '../../pages/not-found/NotFoundPage.js';
import { NewPartnerPage, PartnerDetailPage, PartnerListPage } from '../../pages/partners/index.js';
import { BillingSettingsPage, BillsPage, CustomerDetailPage, CustomersPage, MyPlanPage, PlanEditorPage, PlanListPage, ReferPage } from '../../pages/plans/index.js';
import { AiPage } from '../../pages/platform/AiPage.js';
import { AuditLogPage } from '../../pages/platform/AuditLogPage.js';
import { BackupsPage } from '../../pages/platform/BackupsPage.js';
import { DataRetentionPage } from '../../pages/platform/DataRetentionPage.js';
import { GstConnectionPage } from '../../pages/platform/GstConnectionPage.js';
import { GstRulesPage } from '../../pages/platform/GstRulesPage.js';
import { PlatformOverviewPage } from '../../pages/platform/PlatformOverviewPage.js';
import { PlatformStaffPage } from '../../pages/platform/PlatformStaffPage.js';
import { SupportAccessPage } from '../../pages/platform/SupportAccessPage.js';
import { WebsiteLeadsPage } from '../../pages/platform/WebsiteLeadsPage.js';
import { AppShell } from '../../widgets/app-shell/AppShell.js';

const router = createBrowserRouter([
  // Public — outside the app shell (T-0204).
  { path: '/login', element: <LoginPage /> },

  // Everything else is nested under the app shell, gated by RequireAuth —
  // see RequireAuth.tsx.
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <PlatformOverviewPage /> },
      { path: 'firms', element: <FirmsPage /> },
      { path: 'firms/:firmId', element: <FirmPage /> },
      { path: 'businesses', element: <BusinessesPage /> },
      { path: 'users', element: <UsersPage /> },
      { path: 'usage', element: <UsagePage /> },
      { path: 'features', element: <FeatureDirectoryPage /> },
      { path: 'plans', element: <PlanListPage /> },
      { path: 'plans/mine', element: <MyPlanPage /> },
      { path: 'plans/new', element: <PlanEditorPage /> },
      { path: 'plans/customers', element: <CustomersPage /> },
      { path: 'plans/customers/:subscriptionId', element: <CustomerDetailPage /> },
      { path: 'plans/bills', element: <BillsPage /> },
      { path: 'plans/refer', element: <ReferPage /> },
      { path: 'plans/settings', element: <BillingSettingsPage /> },
      { path: 'plans/:planId', element: <PlanEditorPage /> },
      { path: 'partners', element: <PartnerListPage /> },
      { path: 'partners/new', element: <NewPartnerPage /> },
      { path: 'partners/:partnerId', element: <PartnerDetailPage /> },
      { path: 'website-leads', element: <WebsiteLeadsPage /> },
      { path: 'branding', element: <BrandListPage /> },
      { path: 'branding/new', element: <NewBrandPage /> },
      { path: 'branding/:brandId', element: <BrandEditorPage /> },
      { path: 'platform-users', element: <PlatformStaffPage /> },
      { path: 'support-access', element: <SupportAccessPage /> },
      { path: 'data-retention', element: <DataRetentionPage /> },
      { path: 'backups', element: <BackupsPage /> },
      { path: 'gst-rules', element: <GstRulesPage /> },
      { path: 'ai', element: <AiPage /> },
      { path: 'gst-connection', element: <GstConnectionPage /> },
      { path: 'audit', element: <AuditLogPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
