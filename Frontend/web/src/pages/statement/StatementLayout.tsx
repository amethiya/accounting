import { Landmark, Upload } from 'lucide-react';
import { useState } from 'react';
import { Trans } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { useStatementSummary } from '../../entities/statement-txn/index.js';
import { UploadStatementSheet } from '../../features/upload-statement/index.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { Alert, Button, Can, PageHeader, TabNav, TabNavItem } from '../../shared/ui/index.js';

const STATEMENT_TABS = [
  { path: '/statement/transactions', key: 'transactions' },
  { path: '/statement/parties', key: 'parties' },
  { path: '/statement/rules', key: 'rules' },
  { path: '/statement/uploads', key: 'uploads' },
] as const;

/** What `StatementLayout` shares with the pages it renders. */
export interface StatementOutletContext {
  openUpload: () => void;
}

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Header, settle-progress line, upload button, tabs and the in-flight /
 * needs-mapping alerts around every Statement page (T-0411 WP-B). Nested under
 * the router's `RequirePermission statement.view`.
 */
export function StatementLayout() {
  const { t } = useStatementTranslation();
  const page = usePageCopy({ title: t('statement:nav.title'), description: t('statement:nav.description') });
  const location = useLocation();
  const [uploadOpen, setUploadOpen] = useState(false);
  const summary = useStatementSummary().data;

  const inFlight = summary?.uploadsInFlight ?? 0;
  const needsMapping = summary?.uploadsNeedingMapping ?? 0;
  const context: StatementOutletContext = { openUpload: () => setUploadOpen(true) };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PageHeader
          icon={Landmark}
          title={page.title}
          description={page.description}
          meta={
            summary ? (
          <p aria-live="polite" className="text-sm tabular-nums text-text-muted">
            <Trans
              t={t}
              i18nKey="statement:nav.progress"
              values={{
                assigned: formatCount(summary.assignedCount),
                total: formatCount(summary.totalCount),
                unassigned: formatCount(summary.unassignedCount),
                unidentified: formatCount(summary.unidentifiedUnassignedCount),
              }}
              components={{ b: <strong className="font-semibold text-text" /> }}
            />
          </p>
            ) : undefined
          }
          tabs={
            <TabNav>
              {STATEMENT_TABS.map((tab) => (
                <TabNavItem key={tab.path} asChild active={location.pathname.startsWith(tab.path)}>
                  <Link to={tab.path}>{t(`statement:nav.tab.${tab.key}`)}</Link>
                </TabNavItem>
              ))}
            </TabNav>
          }
          primaryAction={
            <Can permission="statement.create">
              <Button type="button" onClick={() => setUploadOpen(true)}>
                <Upload aria-hidden="true" className="h-4 w-4" />
                {t('statement:nav.upload')}
              </Button>
            </Can>
          }
        />
      </div>

      {inFlight > 0 ? (
        <Alert
          tone="info"
          title={t('statement:nav.inFlight.title', { count: inFlight, n: formatCount(inFlight) })}
          description={
            <Link to="/statement/uploads" className={LINK_CLASS}>
              {t('statement:nav.inFlight.link')}
            </Link>
          }
        />
      ) : null}
      {needsMapping > 0 ? (
        <Alert
          tone="warning"
          title={t('statement:nav.needsMapping.title', { count: needsMapping, n: formatCount(needsMapping) })}
          description={
            <Link to="/statement/uploads?status=needs_mapping" className={LINK_CLASS}>
              {t('statement:nav.needsMapping.link')}
            </Link>
          }
        />
      ) : null}

      <Outlet context={context} />

      <UploadStatementSheet open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}
