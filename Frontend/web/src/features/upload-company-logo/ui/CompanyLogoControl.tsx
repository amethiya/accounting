import type { CompanyProfile } from '@books/shared';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { useCompanyLogoUrl, useInvalidateCompany } from '../../../entities/company/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { deleteCompanyLogo, uploadCompanyLogo } from '../../../shared/api/companyProfile.js';
import { translateApiError, useCompanyTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, ConfirmDialog, FadeIn, SectionCard, Spinner, cn, toast } from '../../../shared/ui/index.js';
import { checkLogoFile, LOGO_TYPES } from '../model/logoCheck.js';

type Problem = { kind: 'type' | 'size' } | { kind: 'server'; error: unknown };

export interface CompanyLogoControlProps {
  profile: CompanyProfile;
  /** `company.edit`: without it only the picture is shown. */
  canEdit: boolean;
}

/**
 * The company logo (T-0706 D4): drag and drop or a file picker, a preview from the server through
 * an authenticated blob fetch, and Remove. The logo upload reuses the statement upload's multipart
 * reasons on the server, so those are shown as plain upload wording here, never as "statement".
 */
export function CompanyLogoControl({ profile, canEdit }: CompanyLogoControlProps) {
  const { t } = useCompanyTranslation();
  const invalidate = useInvalidateCompany();
  const url = useCompanyLogoUrl(profile.id, profile.logo?.updatedAt ?? null);
  const input = useRef<HTMLInputElement | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function upload(file: File) {
    const failed = checkLogoFile(file);
    if (failed) {
      setProblem({ kind: failed });
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      await uploadCompanyLogo(profile.id, file);
      toast({ tone: 'success', title: t('company:logo.toast.uploaded') });
      await invalidate();
    } catch (error) {
      setProblem({ kind: 'server', error });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setProblem(null);
    try {
      await deleteCompanyLogo(profile.id);
      toast({ tone: 'success', title: t('company:logo.toast.removed') });
    } catch (error) {
      setProblem({ kind: 'server', error });
    } finally {
      await invalidate();
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!canEdit || busy) return;
    const file = event.dataTransfer.files[0];
    if (file) void upload(file);
  }

  let problemText: string | null = null;
  if (problem?.kind === 'type') problemText = t('company:logo.error.type');
  else if (problem?.kind === 'size') problemText = t('company:logo.error.size');
  else if (problem?.kind === 'server') problemText = serverText(problem.error, t('company:logo.error.upload'));

  return (
    <SectionCard title={t('company:logo.heading')} description={canEdit ? t('company:logo.hint') : undefined} className="max-w-3xl">
      <div className="flex flex-col gap-3">
        {problemText ? <Alert tone="danger" title={problemText} /> : null}
        <div
          onDragOver={(e) => {
            if (!canEdit) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-4 rounded-md border border-dashed p-4 transition-colors sm:flex-row',
            dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted',
          )}
        >
          <div className="flex h-28 w-full shrink-0 items-center justify-center rounded-md border border-border bg-surface p-2 sm:w-44">
            {profile.logo ? (
              url ? (
                <FadeIn key={profile.logo.updatedAt}>
                  <img src={url} alt={t('company:logo.alt', { name: profile.name })} className="max-h-24 max-w-full object-contain" />
                </FadeIn>
              ) : (
                <Spinner />
              )
            ) : (
              <span className="flex flex-col items-center gap-1 text-text-subtle">
                <ImagePlus aria-hidden="true" className="h-7 w-7" />
                <span className="text-xs">{t('company:logo.none')}</span>
              </span>
            )}
          </div>
          {canEdit ? (
            <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
              <Button type="button" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
                <ImagePlus aria-hidden="true" className="h-4 w-4" />
                {profile.logo ? t('company:logo.replace') : t('company:logo.choose')}
              </Button>
              {profile.logo ? (
                <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRemove(true)}>
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  {t('company:logo.remove')}
                </Button>
              ) : null}
              <input
                ref={input}
                type="file"
                accept={LOGO_TYPES.join(',')}
                className="sr-only"
                aria-label={t('company:logo.choose')}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void upload(file);
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        tone="danger"
        title={t('company:logo.removeTitle')}
        description={t('company:logo.removeBody')}
        confirmLabel={t('company:logo.remove')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={remove}
      />
    </SectionCard>
  );
}

/** The logo route answers multipart problems with the statement upload's reasons: show them as generic upload wording. */
function serverText(error: unknown, generic: string): string {
  if (error instanceof ApiError && error.reason?.startsWith('STATEMENT_UPLOAD_')) return generic;
  return translateApiError(error);
}
