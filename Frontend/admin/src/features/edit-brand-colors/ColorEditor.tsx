import { isValidBrandColor } from '@books/shared';
import { ChevronDown, ChevronRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { useState } from 'react';

import { TOKEN_GROUPS, colorsOf } from '../../entities/brand/index.js';
import type { BrandDraft, PairViolation, ThemeModeId } from '../../entities/brand/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Input, SegmentedControl, cn } from '../../shared/ui/index.js';

export interface ColorEditorProps {
  draft: BrandDraft;
  /** Contrast failures in both modes, from `modeViolations`. */
  violations: PairViolation[];
  /** Tokens that are not a valid colour yet, per mode. */
  invalid: Record<ThemeModeId, string[]>;
  onChange: (mode: ThemeModeId, token: string, value: string) => void;
}

const inputId = (mode: ThemeModeId, token: string) => `brand-color-${mode}-${token}`;

/** The 6-digit form `<input type="color">` requires; anything else is left empty (the browser's default) until fixed in the text field. */
function pickerValue(value: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : '';
}

/**
 * Light and dark colour editor with a live WCAG banner (T-2313 D3, D4). Each token has a native colour input and a
 * hex field (the overlay is rgba text only). A violating pair puts an error ring on both of its tokens.
 */
export function ColorEditor({ draft, violations, invalid, onChange }: ColorEditorProps) {
  const { t } = useAppTranslation('branding');
  const [mode, setMode] = useState<ThemeModeId>('light');
  const [open, setOpen] = useState<Set<string>>(() => new Set(TOKEN_GROUPS.filter((g) => g.openByDefault).map((g) => g.id)));

  const colors = colorsOf(draft, mode);
  const modeViolationList = violations.filter((v) => v.mode === mode);
  const otherMode: ThemeModeId = mode === 'light' ? 'dark' : 'light';
  const otherCount = violations.filter((v) => v.mode === otherMode).length;
  const flagged = new Set(modeViolationList.flatMap((v) => [v.fg, v.bg]));
  const invalidSet = new Set(invalid[mode]);

  const tokenLabel = (token: string): string => t(`tokens.${token}` as never);

  const toggleGroup = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const jumpTo = (target: ThemeModeId, token: string) => {
    setMode(target);
    const group = TOKEN_GROUPS.find((g) => (g.tokens as readonly string[]).includes(token));
    if (group) setOpen((prev) => new Set(prev).add(group.id));
    window.setTimeout(() => {
      const el = document.getElementById(inputId(target, token));
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus();
    }, 50);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label={t('colors.modeLabel')}
          value={mode}
          onValueChange={(v) => setMode(v as ThemeModeId)}
          options={[
            { value: 'light', label: t('colors.light') },
            { value: 'dark', label: t('colors.dark') },
          ]}
        />
        <p className="text-xs text-text-muted">{t('colors.darkOwnValues')}</p>
      </div>

      {modeViolationList.length > 0 ? (
        <Alert
          tone="danger"
          title={t('contrast.hardToRead', { count: modeViolationList.length })}
          description={
            <ul className="mt-1 flex flex-col gap-1">
              {modeViolationList.map((v) => (
                <li key={`${v.fg}-${v.bg}`} className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span>
                    {t('contrast.pair', {
                      fg: tokenLabel(v.fg),
                      bg: tokenLabel(v.bg),
                      ratio: v.ratio.toFixed(1),
                      min: v.min,
                    })}
                  </span>
                  <button type="button" className="underline underline-offset-2" onClick={() => jumpTo(mode, v.fg)}>
                    {t('contrast.jumpTo', { token: tokenLabel(v.fg) })}
                  </button>
                  <button type="button" className="underline underline-offset-2" onClick={() => jumpTo(mode, v.bg)}>
                    {t('contrast.jumpTo', { token: tokenLabel(v.bg) })}
                  </button>
                </li>
              ))}
            </ul>
          }
        />
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-success bg-success-subtle px-3 py-2 text-sm text-success" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('contrast.allClear', { mode: t(`colors.${mode}`) })}
        </div>
      )}
      {otherCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('contrast.otherMode', { count: otherCount, mode: t(`colors.${otherMode}`) })}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMode(otherMode)}>
            {t('contrast.show')}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        {TOKEN_GROUPS.map((group) => {
          const isOpen = open.has(group.id);
          const groupFlagged = group.tokens.filter((tk) => flagged.has(tk) || invalidSet.has(tk)).length;
          const panelId = `brand-color-group-${group.id}`;
          return (
            <div key={group.id} className="rounded-md border border-border">
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-text"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleGroup(group.id)}
              >
                {isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                <span className="flex-1">{t(`colors.groups.${group.id}` as never)}</span>
                {groupFlagged > 0 ? <span className="text-xs text-danger">{t('colors.needsAttention', { count: groupFlagged })}</span> : null}
              </button>
              {isOpen ? (
                <div id={panelId} className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border p-3 md:grid-cols-2">
                  {group.tokens.map((token) => {
                    const value = colors[token] ?? '';
                    const bad = flagged.has(token) || invalidSet.has(token) || !isValidBrandColor(token, value);
                    const isOverlay = token === 'overlay';
                    return (
                      <div key={token} className="flex min-w-0 items-center gap-3">
                        {isOverlay ? (
                          <span className="h-9 w-9 shrink-0 rounded-md border border-border-strong" style={{ background: value }} aria-hidden="true" />
                        ) : (
                          <input
                            type="color"
                            aria-label={t('colors.pickerLabel', { token: tokenLabel(token) })}
                            value={pickerValue(value)}
                            onChange={(e) => onChange(mode, token, e.target.value.toLowerCase())}
                            className={cn('h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-surface p-0.5', bad ? 'border-danger ring-2 ring-danger' : 'border-border-strong')}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <label htmlFor={inputId(mode, token)} className="block truncate text-sm text-text">
                            {tokenLabel(token)}
                            <span className="ml-2 font-mono text-xs text-text-muted">{token}</span>
                          </label>
                          <Input
                            id={inputId(mode, token)}
                            value={value}
                            spellCheck={false}
                            autoComplete="off"
                            placeholder={isOverlay ? t('colors.rgbaPlaceholder') : t('colors.hexPlaceholder')}
                            aria-invalid={bad ? true : undefined}
                            onChange={(e) => onChange(mode, token, e.target.value.trim())}
                            className={cn('mt-1 h-8 font-mono text-sm', bad && 'ring-2 ring-danger')}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
