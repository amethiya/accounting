import { generateCssVars } from '@books/theme/core';
import type { Brand, BrandStringKey } from '@books/theme/core';
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';

import { resolveBrandAssetUrl } from '../../shared/api/brand.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, SegmentedControl, StatusChip, cn } from '../../shared/ui/index.js';

export type PreviewMode = 'light' | 'dark';
type PreviewTab = 'app' | 'login' | 'email' | 'pdf';
type PreviewLocale = 'en' | 'hi';

export interface BrandPreviewProps {
  /** The draft brand. Its CSS variables are applied to the preview container only, never to the document. */
  brand: Brand;
  support: { email: string; phone: string; url: string };
  emailSenderName: string;
  emailFooter: string;
  pdfFooter: string;
  poweredBy: { visible: boolean; platformName: string };
}

/** Sample rows are decimal strings, formatted by `formatMoney`, never numbers (HANDOFF rule 7). */
const SAMPLE_ROWS = [
  { key: 'a', amount: '124500.00' },
  { key: 'b', amount: '8250.50' },
  { key: 'c', amount: '1250000.00' },
] as const;
const CHART_BARS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5', 'bg-chart-6'] as const;
const CHART_HEIGHTS = ['h-10', 'h-16', 'h-8', 'h-14', 'h-12', 'h-20'] as const;

/**
 * Live preview of a draft brand (T-2313 D5). The draft's variables are set as an inline style on the preview container,
 * so only this pane restyles; the admin UI keeps its own brand. Light/Dark here is independent of the admin's mode.
 */
export function BrandPreview({ brand, support, emailSenderName, emailFooter, pdfFooter, poweredBy }: BrandPreviewProps) {
  const { t } = useAppTranslation('branding');
  const [mode, setMode] = useState<PreviewMode>('light');
  const [tab, setTab] = useState<PreviewTab>('app');
  const [locale, setLocale] = useState<PreviewLocale>('en');

  const vars = useMemo(() => {
    try {
      return { ...generateCssVars(brand, mode), colorScheme: mode } as CSSProperties;
    } catch {
      return {} as CSSProperties;
    }
  }, [brand, mode]);

  const logoSrc = resolveBrandAssetUrl(brand.logo);
  const name = brand.name || t('preview.untitledBrand');
  const copy = (key: BrandStringKey): string => {
    const custom = brand.strings?.[locale]?.[key];
    const text = custom && custom.trim() !== '' ? custom : t(`preview.defaults.${key}` as never, { lng: locale });
    return text.replaceAll('{{productName}}', name);
  };
  const poweredByText = poweredBy.visible && poweredBy.platformName ? t('preview.poweredBy', { platformName: poweredBy.platformName }) : null;
  const text = {
    headline: copy('loginHeadline'),
    sub: copy('loginSubheadline'),
    tagline: copy('tagline'),
    support: copy('supportLine'),
    footer: copy('footerText'),
  };
  const supportParts = [support.email, support.phone, support.url].filter((s) => s !== '');

  const logo = <img src={logoSrc} alt={t('preview.logoAlt')} className="h-8 w-8 shrink-0 object-contain" />;

  return (
    <div className="flex flex-col gap-3" data-testid="brand-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label={t('preview.tabs.label')}
          value={tab}
          onValueChange={(v) => setTab(v as PreviewTab)}
          options={[
            { value: 'app', label: t('preview.tabs.app') },
            { value: 'login', label: t('preview.tabs.login') },
            { value: 'email', label: t('preview.tabs.email') },
            { value: 'pdf', label: t('preview.tabs.pdf') },
          ]}
        />
        <SegmentedControl
          aria-label={t('preview.mode.label')}
          value={mode}
          onValueChange={(v) => setMode(v as PreviewMode)}
          options={[
            { value: 'light', label: t('colors.light') },
            { value: 'dark', label: t('colors.dark') },
          ]}
        />
      </div>
      {tab === 'login' || tab === 'email' ? (
        <SegmentedControl
          aria-label={t('preview.language')}
          value={locale}
          onValueChange={(v) => setLocale(v as PreviewLocale)}
          options={[
            { value: 'en', label: t('copy.locales.en') },
            { value: 'hi', label: t('copy.locales.hi') },
          ]}
        />
      ) : null}

      <div
        style={vars}
        data-testid="brand-preview-surface"
        className="overflow-hidden rounded-lg border border-border-strong bg-background font-sans text-text"
      >
        {tab === 'app' ? (
          <div className="flex min-h-[22rem]">
            <div className="flex w-36 shrink-0 flex-col gap-1 border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
              <div className="mb-2 flex items-center gap-2">
                {logo}
                <span className="truncate text-sm font-semibold">{name}</span>
              </div>
              <span className="rounded-md bg-sidebar-active px-2 py-1.5 text-xs text-sidebar-active-foreground">{t('preview.app.navActive')}</span>
              <span className="rounded-md px-2 py-1.5 text-xs text-sidebar-foreground">{t('preview.app.navItem')}</span>
              <span className="rounded-md bg-sidebar-hover px-2 py-1.5 text-xs text-sidebar-foreground">{t('preview.app.navHover')}</span>
              <span className="px-2 py-1.5 text-xs text-sidebar-muted">{t('preview.app.navMuted')}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3 p-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-sm font-semibold">{t('preview.app.pageTitle')}</span>
                <span className="text-xs text-text-muted">{t('preview.app.pageHint')}</span>
              </div>
              <div className="rounded-md border border-border bg-surface p-3 shadow-sm">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-text-muted">
                      <th className="pb-1 text-left font-medium">{t('preview.app.party')}</th>
                      <th className="pb-1 text-right font-medium">{t('preview.app.amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SAMPLE_ROWS.map((row) => (
                      <tr key={row.key} className="border-t border-border">
                        <td className="py-1">{t(`preview.app.parties.${row.key}` as never)}</td>
                        <td className="py-1 text-right tabular-nums">{formatMoney(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" tabIndex={-1}>
                    {t('preview.app.primary')}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" tabIndex={-1}>
                    {t('preview.app.secondary')}
                  </Button>
                  <StatusChip tone="success" size="sm">{t('preview.app.paid')}</StatusChip>
                  <StatusChip tone="warning" size="sm">{t('preview.app.due')}</StatusChip>
                  <StatusChip tone="danger" size="sm">{t('preview.app.overdue')}</StatusChip>
                  <StatusChip tone="info" size="sm">{t('preview.app.draft')}</StatusChip>
                </div>
              </div>
              <div className="flex h-24 items-end gap-2 rounded-md border border-border bg-surface p-3" aria-hidden="true">
                {CHART_BARS.map((bar, i) => (
                  <span key={bar} className={cn('w-full rounded-sm', bar, CHART_HEIGHTS[i])} />
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'login' ? (
          <div className="flex min-h-[22rem] flex-col sm:flex-row">
            <div className="flex flex-1 flex-col justify-between gap-6 bg-sidebar p-5 text-sidebar-foreground">
              <div className="flex items-center gap-2">
                {logo}
                <span className="text-sm font-semibold">{name}</span>
              </div>
              <div>
                <p className="text-lg font-semibold leading-snug">{text.headline}</p>
                <p className="mt-1 text-sm text-sidebar-muted">{text.sub}</p>
                <p className="mt-3 text-xs text-sidebar-muted">{text.tagline}</p>
              </div>
              {poweredByText ? <p className="text-xs text-sidebar-muted">{poweredByText}</p> : <span />}
            </div>
            <div className="flex flex-1 flex-col justify-center gap-3 bg-surface p-5">
              <p className="text-base font-semibold">{t('preview.login.signIn')}</p>
              <div className="h-8 rounded-md border border-border-strong bg-surface" />
              <div className="h-8 rounded-md border border-border-strong bg-surface" />
              <Button type="button" size="sm" tabIndex={-1}>{t('preview.login.button')}</Button>
              <p className="text-xs text-text-muted">{text.support}</p>
              <p className="text-xs text-text-subtle">{text.footer}</p>
            </div>
          </div>
        ) : null}

        {tab === 'email' ? (
          <div className="flex min-h-[22rem] flex-col bg-surface-muted p-3">
            <div className="overflow-hidden rounded-md border border-border bg-surface">
              <div className="flex items-center gap-2 bg-primary p-3 text-primary-foreground">
                {logo}
                <span className="text-sm font-semibold">{emailSenderName || name}</span>
              </div>
              <div className="flex flex-col gap-2 p-4 text-sm">
                <p className="font-medium">{t('preview.email.greeting')}</p>
                <p className="text-text-muted">{t('preview.email.body', { name })}</p>
                <span className="w-fit rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">{t('preview.email.cta')}</span>
              </div>
              <div className="border-t border-border bg-surface-muted p-3 text-xs text-text-muted">
                {emailFooter !== '' ? <p className="whitespace-pre-line">{emailFooter}</p> : <p className="text-text-subtle">{t('preview.email.noFooter')}</p>}
                <p className="mt-1">{supportParts.length > 0 ? supportParts.join(' · ') : text.support}</p>
                {poweredByText ? <p className="mt-1 text-text-subtle">{poweredByText}</p> : null}
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'pdf' ? (
          <div className="flex min-h-[22rem] flex-col justify-between bg-surface-muted p-4">
            <div className="rounded-md border border-border bg-surface p-4 text-xs text-text-muted">
              <div className="mb-3 flex items-center gap-2 text-text">
                {logo}
                <span className="text-sm font-semibold">{name}</span>
              </div>
              <p>{t('preview.pdf.body')}</p>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border-strong pt-2 text-xs text-text-muted">
              <span className="min-w-0 truncate">{pdfFooter !== '' ? pdfFooter : t('preview.pdf.noFooter')}</span>
              <span className="shrink-0 tabular-nums">{t('preview.pdf.page', { page: 1, pages: 2 })}</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
