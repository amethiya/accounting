import type { BrandDetail } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Palette } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';

import {
  AttributionSection,
  DocumentsSection,
  EmailSection,
  IdentitySection,
  LoginCopySection,
  SupportSection,
} from './EditorSections.js';
import type { DraftErrors } from './EditorSections.js';
import {
  applyBrandDetail,
  draftToBrand,
  invalidColorTokens,
  isDraftDirty,
  modeViolations,
  recolourDraft,
  toDraft,
  toUpdateBody,
  useBrandDetail,
  useBrandList,
} from '../../entities/brand/index.js';
import type { BrandDraft } from '../../entities/brand/index.js';
import { ArchiveBrandCard } from '../../features/archive-brand/index.js';
import { AssignPartnerCard } from '../../features/assign-brand-partner/index.js';
import { ColorEditor, ThemeColorPicker } from '../../features/edit-brand-colors/index.js';
import { ApiError, getBrand, updateBrand } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useBrandMeta } from '../../shared/hooks/useTheme.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  PageContainer,
  PageHeader,
  SectionCard,
  Skeleton,
  StatusChip,
  toast,
} from '../../shared/ui/index.js';
import { BrandPreview } from '../../widgets/brand-preview/index.js';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_SHAPE = /^https?:\/\/\S+$/i;

function validateDraft(draft: BrandDraft, t: (key: string) => string): DraftErrors {
  const errors: DraftErrors = {};
  if (draft.name.trim() === '') errors.name = t('errors.nameRequired');
  if (draft.emailSenderName.trim() === '') errors.emailSenderName = t('errors.senderRequired');
  if (draft.supportEmail.trim() !== '' && !EMAIL_SHAPE.test(draft.supportEmail.trim())) errors.supportEmail = t('errors.emailInvalid');
  if (draft.supportUrl.trim() !== '' && !URL_SHAPE.test(draft.supportUrl.trim())) errors.supportUrl = t('errors.urlInvalid');
  return errors;
}

/** `/branding/:brandId` (T-2313 D3): loads the brand, then hands a keyed editor its detail so state resets per brand. */
export function BrandEditorPage() {
  const { brandId = '' } = useParams();
  const { t } = useAppTranslation(['branding', 'common']);
  const canView = usePermission('branding.view');
  const query = useBrandDetail(brandId);

  const title = t('branding:title');
  if (!canView) {
    return (
      <PageContainer width="wide">
        <PageHeader icon={Palette} title={title} />
        <EmptyState title={t('branding:noAccess.title')} description={t('branding:noAccess.description')} />
      </PageContainer>
    );
  }
  if (query.isError) {
    const notFound = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 403);
    return (
      <PageContainer width="wide">
        <PageHeader icon={Palette} title={title} />
        {notFound ? (
          <EmptyState title={t('branding:notFound.title')} description={t('branding:notFound.description')} />
        ) : (
          <>
            <Alert tone="danger" title={t('branding:loadFailed')} description={translateApiError(query.error)} />
            <div>
              <Button variant="secondary" onClick={() => void query.refetch()}>
                {t('branding:retry')}
              </Button>
            </div>
          </>
        )}
      </PageContainer>
    );
  }
  if (!query.data) {
    return (
      <PageContainer width="wide">
        <PageHeader icon={Palette} title={title} />
        <div role="status" aria-busy="true" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <span className="sr-only">{t('common:state.loading')}</span>
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </PageContainer>
    );
  }
  return <BrandEditor key={query.data.id} initial={query.data} />;
}

function BrandEditor({ initial }: { initial: BrandDetail }) {
  const { t } = useAppTranslation(['branding', 'common']);
  const queryClient = useQueryClient();
  const isPlatform = useSessionStore((s) => s.defaultScope?.scopeType === 'platform');
  const canEdit = usePermission('branding.edit');
  const canDelete = usePermission('branding.delete');
  const meta = useBrandMeta();

  const [base, setBase] = useState<BrandDetail>(initial);
  const [draft, setDraft] = useState<BrandDraft>(() => toDraft(initial));
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);

  const saved = useMemo(() => toDraft(base), [base]);
  const dirty = isDraftDirty(draft, saved);
  const archived = base.status === 'archived';
  const readOnly = !canEdit || archived;

  const allBrands = useBrandList('all', '');
  const platformName = allBrands.data?.items.find((b) => b.isPlatformDefault)?.name ?? meta.poweredBy.platformName ?? '';

  /** Takes a freshly saved or reloaded brand as the new baseline. */
  const adopt = (detail: BrandDetail) => {
    setBase(detail);
    setDraft(toDraft(detail));
    setServerError(null);
  };
  /** An asset upload only changes the logo path and version; edits are blocked while dirty, so adopting is safe. */
  const update = (patch: Partial<BrandDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setColor = (mode: 'light' | 'dark', token: string, value: string) =>
    setDraft((d) => (mode === 'light' ? { ...d, colors: { ...d.colors, [token]: value } } : { ...d, darkColors: { ...d.darkColors, [token]: value } }));

  const violations = useMemo(() => [...modeViolations(draft, saved, 'light'), ...modeViolations(draft, saved, 'dark')], [draft, saved]);
  const invalid = useMemo(() => ({ light: invalidColorTokens(draft, 'light') as string[], dark: invalidColorTokens(draft, 'dark') as string[] }), [draft]);
  const errors = useMemo(() => validateDraft(draft, (k) => t(`branding:${k}` as never)), [draft, t]);
  const blockers = violations.length + invalid.light.length + invalid.dark.length + Object.keys(errors).length;

  const save = useMutation({
    mutationFn: () => updateBrand(base.id, toUpdateBody(draft, base.version)),
    onSuccess: (detail) => {
      applyBrandDetail(queryClient, detail);
      adopt(detail);
      toast({ tone: 'success', title: t('branding:saved') });
    },
    onError: (e) => {
      if (e instanceof ApiError && (e.reason === 'BRAND_VERSION_CONFLICT' || e.status === 409)) setConflict(true);
      else setServerError(translateApiError(e));
    },
  });

  const reload = async () => {
    setReloading(true);
    try {
      const fresh = await getBrand(base.id);
      applyBrandDetail(queryClient, fresh);
      adopt(fresh);
      setConflict(false);
    } catch (e) {
      setServerError(translateApiError(e));
      setConflict(false);
    } finally {
      setReloading(false);
    }
  };

  // Unsaved-changes guard: in-app navigation (router blocker) and tab close.
  const proceeding = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const brand = useMemo(() => draftToBrand(draft), [draft]);
  const poweredBy = {
    visible: draft.showPoweredBy,
    platformName: platformName || t('branding:preview.platformFallback'),
  };

  const status = (
    <div className="flex flex-wrap items-center gap-2">
      {base.isPlatformDefault ? <StatusChip tone="info" size="sm" dot={false}>{t('branding:list.platformDefault')}</StatusChip> : null}
      <StatusChip tone={archived ? 'neutral' : 'success'} size="sm">
        {t(archived ? 'branding:status.archived' : 'branding:status.active')}
      </StatusChip>
      <span className="text-sm text-text-muted">
        {base.partner ? t('branding:editor.usedBy', { name: base.partner.name }) : t('branding:editor.unassigned')}
      </span>
    </div>
  );

  return (
    <PageContainer width="wide">
      <PageHeader
        icon={Palette}
        title={base.brand.name}
        description={t('branding:editor.description')}
        meta={status}
        secondaryActions={
          isPlatform ? (
            <Button asChild variant="ghost">
              <Link to="/branding">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('branding:editor.back')}
              </Link>
            </Button>
          ) : undefined
        }
      />

      {archived ? <Alert tone="warning" title={t('branding:editor.archivedNote')} /> : null}
      {!canEdit && !archived ? <Alert tone="info" title={t('branding:editor.viewOnly')} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
            <IdentitySection
              draft={draft}
              update={update}
              errors={errors}
              detail={base}
              dirty={dirty}
              onAssetUpdated={(detail) => {
                // Only the logo path and version move on an upload; keep the baseline and the (clean) draft in step.
                adopt(detail);
              }}
            />
            <SectionCard title={t('branding:themeColor.title')} description={t('branding:themeColor.description')}>
              <ThemeColorPicker value={draft.colors['primary'] ?? ''} onChange={(hex) => setDraft((d) => recolourDraft(d, hex))} />
            </SectionCard>
            <SectionCard title={t('branding:colors.title')} description={t('branding:colors.description')}>
              <ColorEditor draft={draft} violations={violations} invalid={invalid} onChange={setColor} />
            </SectionCard>
            <LoginCopySection draft={draft} update={update} />
            <SupportSection draft={draft} update={update} errors={errors} />
            <EmailSection draft={draft} update={update} errors={errors} />
            <DocumentsSection draft={draft} update={update} />
            {isPlatform ? <AttributionSection draft={draft} update={update} platformName={platformName || t('branding:preview.platformFallback')} /> : null}
          </fieldset>

          {isPlatform && canEdit && !archived ? (
            <AssignPartnerCard brand={base} allBrands={allBrands.data?.items ?? []} disabled={dirty} onUpdated={adopt} />
          ) : null}
          {isPlatform && canDelete ? <ArchiveBrandCard brand={base} disabled={dirty} onUpdated={adopt} /> : null}

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-elevated px-4 py-3 shadow-md" data-testid="brand-save-bar">
            <div className="min-w-0 flex-1 text-sm">
              {serverError ? (
                <span className="text-danger">{serverError}</span>
              ) : blockers > 0 ? (
                <span className="text-danger">{t('branding:saveBar.fixFirst')}</span>
              ) : dirty ? (
                <span className="text-text-muted">{t('branding:saveBar.unsaved')}</span>
              ) : (
                <span className="text-text-subtle">{t('branding:saveBar.clean')}</span>
              )}
            </div>
            <Button type="button" variant="secondary" disabled={!dirty || save.isPending} onClick={() => { setDraft(toDraft(base)); setServerError(null); }}>
              {t('branding:saveBar.discard')}
            </Button>
            <Button type="button" disabled={readOnly || !dirty || blockers > 0 || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? t('branding:saveBar.saving') : t('branding:saveBar.save')}
            </Button>
          </div>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start" aria-label={t('branding:preview.title')}>
          <SectionCard title={t('branding:preview.title')} description={t('branding:preview.description')}>
            <BrandPreview
              brand={brand}
              support={{ email: draft.supportEmail, phone: draft.supportPhone, url: draft.supportUrl }}
              emailSenderName={draft.emailSenderName}
              emailFooter={draft.emailFooter}
              pdfFooter={draft.pdfFooter}
              poweredBy={poweredBy}
            />
          </SectionCard>
        </aside>
      </div>

      <ConfirmDialog
        open={conflict}
        onOpenChange={setConflict}
        title={t('branding:conflict.title')}
        description={t('branding:conflict.body')}
        confirmLabel={t('branding:conflict.reload')}
        pending={reloading}
        onConfirm={reload}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.state === 'blocked' && !proceeding.current) blocker.reset();
        }}
        title={t('branding:leave.title')}
        description={t('branding:leave.body')}
        confirmLabel={t('branding:leave.confirm')}
        cancelLabel={t('branding:leave.stay')}
        onConfirm={() => {
          if (blocker.state === 'blocked') {
            proceeding.current = true;
            blocker.proceed();
          }
        }}
      />
    </PageContainer>
  );
}
