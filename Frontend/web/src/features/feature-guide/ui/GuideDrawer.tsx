import type { FeatureEntry } from '@books/shared/feature-registry';
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, Drawer, GuidePanel, StatusChip } from '../../../shared/ui/index.js';
import type { BreadcrumbLinkProps, GuideRelatedItem } from '../../../shared/ui/index.js';
import { useGuideStore } from '../model/guideStore.js';
import type { GuideRegistry, ResolveGuideAccess } from '../model/types.js';

const SETTINGS_FEATURES_ROUTE = '/settings/features';
const DIRECTORY_ROUTE = '/features';

function GuideLink({ to, className, children }: BreadcrumbLinkProps) {
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}

export interface GuideDrawerProps {
  registry: GuideRegistry | undefined;
  resolve: ResolveGuideAccess;
  language: 'en' | 'hi';
  /** Id of the entry for the page on screen, if any. */
  currentFeatureId: string | undefined;
  /** Opens the feature search palette. */
  onSearchAll: () => void;
}

/** The one "How to use" panel (T-4105 D5): shows the store's feature from any entry point. Mounted once in the shell. */
export function GuideDrawer({ registry, resolve, language, currentFeatureId, onSearchAll }: GuideDrawerProps) {
  const { t } = useAppTranslation('featureSearch');
  const navigate = useNavigate();
  const featureId = useGuideStore((state) => state.featureId);
  const open = useGuideStore((state) => state.open);
  const close = useGuideStore((state) => state.close);

  const topRef = useRef<HTMLDivElement>(null);
  // Following a related link swaps the content in place: start the new guide at its top.
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [featureId]);

  useEffect(() => {
    if (featureId !== null) return;
    const target = useGuideStore.getState().returnFocus;
    if (!target) return;
    useGuideStore.setState({ returnFocus: null });
    // After the dialog's exit animation has finished; skipped when the trigger is gone (e.g. the palette)
    // or the user has already moved focus into something else.
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      if (target.isConnected && (active === null || active === document.body)) target.focus();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [featureId]);

  const entry = featureId ? registry?.byId.get(featureId) : undefined;
  const access = entry ? resolve(entry) : 'hidden';
  // Unknown or hidden entry (or registry still loading): nothing to show; fail closed.
  const visible = entry !== undefined && access !== 'hidden';

  const go = (target: FeatureEntry) => {
    if (!target.route) return;
    close();
    void navigate(target.route);
  };

  const content = visible && entry ? entry.text[language] : undefined;
  const interim = visible && entry?.interimFeatureId ? registry?.byId.get(entry.interimFeatureId) : undefined;
  const interimOpen = interim && resolve(interim) === 'open' ? interim : undefined;

  const related: GuideRelatedItem[] = !entry
    ? []
    : (entry.related ?? []).flatMap((id) => {
        const other = registry?.byId.get(id);
        if (!other || !other.route || resolve(other) !== 'open') return [];
        const text = other.text[language];
        return [{ id: other.id, label: text.title, description: text.description, to: other.route }];
      });

  let note: string | undefined;
  if (access === 'planned') note = content?.plannedNote ?? t('detail.plannedFallback');
  else if (access === 'turnedOff') note = t('guide.turnedOff');
  else if (access === 'locked') note = t('detail.lockedNote');

  let status: React.ReactNode;
  if (access === 'planned') {
    status = (
      <StatusChip tone="neutral" dot={false}>
        {t('chip.comingSoon')}
      </StatusChip>
    );
  } else if (access === 'turnedOff') {
    status = (
      <StatusChip tone="warning" dot={false}>
        {t('chip.turnedOff')}
      </StatusChip>
    );
  } else if (access === 'locked') {
    status = (
      <StatusChip tone="info" dot={false}>
        {t('chip.locked')}
      </StatusChip>
    );
  }

  const actions = (
    <>
      {access === 'open' && entry && entry.id !== currentFeatureId ? (
        <Button type="button" onClick={() => go(entry)}>
          {t('guide.openFeature', { title: content?.title })}
        </Button>
      ) : null}
      {access === 'planned' && interimOpen ? (
        <Button type="button" onClick={() => go(interimOpen)}>
          {t('guide.useInterim', { title: interimOpen.text[language].title })}
        </Button>
      ) : null}
      {access === 'turnedOff' && entry ? (
        <Button
          type="button"
          onClick={() => {
            close();
            void navigate(SETTINGS_FEATURES_ROUTE, { state: { highlightFeature: entry.featureGate } });
          }}
        >
          {t('guide.openFeatureSettings')}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          close();
          onSearchAll();
        }}
      >
        {t('guide.searchAll')}
      </Button>
      {currentFeatureId !== 'web.help.directory' ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            close();
            void navigate(DIRECTORY_ROUTE);
          }}
        >
          {t('directory.browseAll')}
        </Button>
      ) : null}
    </>
  );

  return (
    <Drawer placement="side"
      open={visible}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={content?.title ?? ''}
      description={t('guide.drawerDescription')}
      size="md"
    >
      <div ref={topRef} />
      {entry && content ? (
        <GuidePanel
          title={content.title}
          hideTitle
          description={content.description}
          status={status}
          steps={content.guide?.steps ?? []}
          {...(content.guide?.tips ? { tips: content.guide.tips } : {})}
          {...(note ? { note } : {})}
          related={related}
          linkComponent={GuideLink}
          onRelatedNavigate={(item) => open(item.id)}
          actions={actions}
        />
      ) : null}
    </Drawer>
  );
}
