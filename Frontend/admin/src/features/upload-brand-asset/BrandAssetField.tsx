import { BRAND_ASSET_LIMITS } from '@books/shared';
import type { BrandAssetKind, BrandDetail } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { applyBrandDetail } from '../../entities/brand/index.js';
import { removeBrandAsset, uploadBrandAsset } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Spinner, cn, toast } from '../../shared/ui/index.js';

export interface BrandAssetFieldProps {
  brandId: string;
  kind: BrandAssetKind;
  /** The image to show now (the uploaded file or the brand's bundled one), already resolved to a URL. */
  previewUrl: string | null;
  /** Whether a file was uploaded for this brand (so Remove applies). */
  hasUpload: boolean;
  /** Uploads are immediate and bump the version, so they wait for unsaved edits to be saved or discarded. */
  disabled: boolean;
  disabledReason?: string | undefined;
  onUpdated: (detail: BrandDetail) => void;
}

const ACCEPT: Record<BrandAssetKind, string> = {
  logo: BRAND_ASSET_LIMITS.logo.contentTypes.join(','),
  favicon: `${BRAND_ASSET_LIMITS.favicon.contentTypes.join(',')},image/vnd.microsoft.icon,.ico`,
};

/**
 * Logo or favicon upload (T-2313 D3, D6). Uploads go straight to the asset endpoint; the server is the authority on
 * type and size (no SVG), and its verdict is shown translated.
 */
export function BrandAssetField({ brandId, kind, previewUrl, hasUpload, disabled, disabledReason, onUpdated }: BrandAssetFieldProps) {
  const { t } = useAppTranslation('branding');
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = BRAND_ASSET_LIMITS[kind];

  const done = (detail: BrandDetail, message: string) => {
    applyBrandDetail(queryClient, detail);
    onUpdated(detail);
    toast({ tone: 'success', title: message });
  };

  const upload = useMutation({
    mutationFn: (file: File) => uploadBrandAsset(brandId, kind, file),
    onSuccess: (detail) => {
      setError(null);
      done(detail, t(`assets.${kind}.uploaded`));
    },
    onError: (e) => setError(translateApiError(e)),
  });
  const remove = useMutation({
    mutationFn: () => removeBrandAsset(brandId, kind),
    onSuccess: (detail) => {
      setError(null);
      done(detail, t(`assets.${kind}.removed`));
    },
    onError: (e) => setError(translateApiError(e)),
  });
  const busy = upload.isPending || remove.isPending;

  const pick = (file: File | undefined) => {
    if (file && !disabled && !busy) upload.mutate(file);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-text">{t(`assets.${kind}.label`)}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-wrap items-center gap-4 rounded-md border border-dashed p-3',
          dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface',
          disabled && 'opacity-60',
        )}
      >
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-border bg-surface-muted">
          {previewUrl ? (
            <img src={previewUrl} alt={t(`assets.${kind}.alt`)} className="max-h-14 max-w-14 object-contain" />
          ) : (
            <ImageUp className="h-6 w-6 text-text-subtle" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-text-muted">{t(`assets.${kind}.hint`, { size: Math.round(limit.maxBytes / 1024) })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
              {busy && upload.isPending ? <Spinner /> : <ImageUp className="h-4 w-4" aria-hidden="true" />}
              {hasUpload ? t('assets.replace') : t('assets.choose')}
            </Button>
            {hasUpload ? (
              <Button type="button" variant="ghost" size="sm" disabled={disabled || busy} onClick={() => remove.mutate()}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('assets.remove')}
              </Button>
            ) : null}
          </div>
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={ACCEPT[kind]}
            aria-label={t(`assets.${kind}.label`)}
            data-testid={`brand-${kind}-input`}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      {disabled && disabledReason ? <p className="text-xs text-text-muted">{disabledReason}</p> : null}
      {error ? <Alert tone="danger" title={error} /> : null}
    </div>
  );
}
