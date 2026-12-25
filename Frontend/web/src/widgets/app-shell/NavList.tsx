import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { isDirectSection, matchNavLeaf } from './navTree.js';
import type { NavLeaf } from './navTree.js';
import { useNavSyncing, useVisibleNav } from './useVisibleNav.js';
import type { VisibleNavSection } from './useVisibleNav.js';
import { useClientRequestCounts, usePracticeClientRequestSummary } from '../../entities/client-request/index.js';
import { useFirmPapersWaiting, usePapersSummary } from '../../entities/customer-paper/index.js';
import { useFollowUpBadgeCount } from '../../entities/payment-tracking/index.js';
import { useAwaitingMeCount } from '../../entities/review-item/index.js';
import { useFirmId, useSubmittedCount } from '../../entities/review-queue/index.js';
import { useSignOffsWaiting } from '../../entities/sign-off/index.js';
import { useInventorySummary } from '../../entities/stock/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { readExpandedSections, writeExpandedSections } from '../../shared/lib/nav-prefs.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Badge, Popover, PopoverContent, PopoverTrigger, Skeleton, Tooltip, cn } from '../../shared/ui/index.js';

export interface NavListProps {
  /** Icon-only rail (the `lg`+ sidebar's collapsed state): section icons, with flyouts for groups. */
  collapsed?: boolean;
  /** Fired after a link is activated: the mobile Sheet uses it to close itself. */
  onNavigate?: (() => void) | undefined;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar';

/** The waiting-documents count beside the practice "Review queue" (T-1102 D1); shows nothing until it knows. */
function ReviewCountBadge() {
  const { t } = useAppTranslation('shell');
  const count = useSubmittedCount(true);
  if (count === null || count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="review-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.reviewWaiting', { count })}</span>
    </Badge>
  );
}

/** The documents waiting for this user to approve, beside "Approvals" (T-1103 D2). */
function ApprovalCountBadge() {
  const { t } = useAppTranslation('shell');
  const count = useAwaitingMeCount(true);
  if (count === null || count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="approval-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.approvalsWaiting', { count })}</span>
    </Badge>
  );
}

/** Items at or below their reorder level, beside "Stock" (T-1207 D1). */
function LowStockBadge() {
  const { t } = useAppTranslation('shell');
  const summary = useInventorySummary();
  const count = summary.data?.lowStockCount ?? 0;
  if (count === 0) return null;
  return (
    <Badge variant="warning" className="ml-auto tabular-nums" data-testid="inventory-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.inventoryLowStock', { count })}</span>
    </Badge>
  );
}

/** Follow-ups overdue or due today, beside "Outstanding" (T-1727 D4); hidden at zero, and the count is in the accessible name. */
function FollowUpBadge() {
  const { t } = useAppTranslation('shell');
  const count = useFollowUpBadgeCount();
  if (count === null || count === 0) return null;
  return (
    <Badge variant="warning" className="ml-auto tabular-nums" data-testid="followup-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.followUpsDue', { count })}</span>
    </Badge>
  );
}

/** What waits for this user on Requests & queries (T-1811 D1); hidden at zero and while unknown, the count is in the accessible name. */
function RequestCountBadge() {
  const { t } = useAppTranslation('shell');
  const counts = useClientRequestCounts({ poll: true });
  const count = counts.data?.waitingOnMe ?? 0;
  if (count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="requests-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.requestsWaiting', { count })}</span>
    </Badge>
  );
}

/** Requests the clients have answered, beside the practice "Client requests" (T-1813 D1); hidden at zero and while unknown. */
function PracticeRequestCountBadge() {
  const { t } = useAppTranslation('shell');
  const summary = usePracticeClientRequestSummary({ poll: true });
  const count = summary.data?.waitingOnPractice ?? 0;
  if (count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="practice-requests-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.practiceRequestsAnswered', { count })}</span>
    </Badge>
  );
}

/** Papers across every customer that nobody has dealt with yet, beside the practice "Customer papers". */
function FirmPapersBadge() {
  const { t } = useAppTranslation('shell');
  const count = useFirmPapersWaiting(useFirmId());
  if (count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="firm-papers-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.papersNew', { count })}</span>
    </Badge>
  );
}

/** Figures that wait for this customer's approval; the accountant, who sent them, has nothing to do there. */
function SignOffBadge() {
  const { t } = useAppTranslation('shell');
  const customer = useSessionStore((s) => s.via?.scopeType === 'company');
  const count = useSignOffsWaiting(useSessionStore((s) => s.activeCompanyId) ?? '', customer);
  if (count === 0) return null;
  return (
    <Badge variant="info" className="ml-auto tabular-nums" data-testid="sign-off-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('nav.signOffsWaiting', { count })}</span>
    </Badge>
  );
}

/** Inside one company: what the customer must send again, or what is new for the accountant. */
function PapersBadge() {
  const { t } = useAppTranslation('shell');
  const forCustomer = useSessionStore((state) => state.via?.scopeType === 'company');
  const counts = usePapersSummary().data?.counts;
  const count = (forCustomer ? counts?.resend : counts?.new) ?? 0;
  if (count === 0) return null;
  return (
    <Badge variant={forCustomer ? 'warning' : 'info'} className="ml-auto tabular-nums" data-testid="papers-nav-count">
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t(forCustomer ? 'nav.papersResend' : 'nav.papersNew', { count })}</span>
    </Badge>
  );
}

function LeafBadge({ leaf }: { leaf: NavLeaf }) {
  if (leaf.badge === 'reviewCount') return <ReviewCountBadge />;
  if (leaf.badge === 'approvalCount') return <ApprovalCountBadge />;
  if (leaf.badge === 'lowStockCount') return <LowStockBadge />;
  if (leaf.badge === 'followUpCount') return <FollowUpBadge />;
  if (leaf.badge === 'requestCount') return <RequestCountBadge />;
  if (leaf.badge === 'signOffCount') return <SignOffBadge />;
  if (leaf.badge === 'papersCount') return <PapersBadge />;
  if (leaf.badge === 'newPapersCount') return <FirmPapersBadge />;
  if (leaf.badge === 'practiceRequestCount') return <PracticeRequestCountBadge />;
  return null;
}

interface LeafLinkProps {
  leaf: NavLeaf;
  label: string;
  active: boolean;
  /** Section icon for a direct link, whose leaf has none of its own. */
  iconFallback?: NavSectionIcon;
  /** Indent as a child of a group (no icon, 36px row). */
  nested?: boolean;
  tabbable?: boolean;
  onNavigate?: (() => void) | undefined;
}
type NavSectionIcon = VisibleNavSection['icon'];

/** One 36px row. The active row carries `sidebarActive`, `aria-current="page"` and a 2px `primary` indicator on the left. */
function LeafLink({ leaf, label, active, iconFallback, nested = false, tabbable = true, onNavigate }: LeafLinkProps) {
  const Icon = leaf.icon ?? iconFallback;
  const link = useRef<HTMLAnchorElement>(null);
  // The menu is longer than the screen: bring the current page's entry into view, once its group has finished opening.
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => link.current?.scrollIntoView?.({ block: 'nearest' }), 300);
    return () => window.clearTimeout(timer);
  }, [active]);
  return (
    <Link
      ref={link}
      to={leaf.path}
      aria-current={active ? 'page' : undefined}
      tabIndex={tabbable ? undefined : -1}
      onClick={onNavigate}
      className={cn(
        'relative flex h-9 items-center gap-3 rounded-md pr-3 text-sm font-medium text-sidebar-foreground transition-colors',
        nested ? 'pl-10' : 'pl-3',
        'hover:bg-sidebar-hover',
        FOCUS_RING,
        active && 'bg-sidebar-active text-sidebar-active-foreground',
      )}
    >
      {active ? <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary" /> : null}
      {!nested && Icon ? <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" /> : null}
      <span className="truncate">{label}</span>
      <LeafBadge leaf={leaf} />
    </Link>
  );
}

/** Rail version of a direct link: icon only with a tooltip; the accessible name stays on the link. */
function RailLink({ leaf, label, active, iconFallback }: Omit<LeafLinkProps, 'nested' | 'tabbable' | 'onNavigate'>) {
  const Icon = leaf.icon ?? iconFallback;
  return (
    <Tooltip content={label} side="right">
      <Link
        to={leaf.path}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative mx-auto flex h-10 w-10 items-center justify-center rounded-md text-sidebar-foreground transition-colors hover:bg-sidebar-hover',
          FOCUS_RING,
          active && 'bg-sidebar-active text-sidebar-active-foreground',
        )}
      >
        {active ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" /> : null}
        {Icon ? <Icon className="h-[18px] w-[18px]" aria-hidden="true" /> : null}
        {leaf.badge ? (
          <span className="sr-only">
            <LeafBadge leaf={leaf} />
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}

/** Rail version of a group: the section icon opens a flyout listing its leaves, by hover, focus or Enter/Space. */
function RailFlyout({ section, activeLeafId, label, leafLabel }: { section: VisibleNavSection; activeLeafId: string | null; label: string; leafLabel: (leaf: NavLeaf) => string }) {
  const [open, setOpen] = useState(false);
  const hoverOpened = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const hasActive = section.items.some((leaf) => leaf.id === activeLeafId);
  const Icon = section.icon;

  const clearTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  useEffect(() => clearTimer, []);

  const openByHover = () => {
    clearTimer();
    if (!open) hoverOpened.current = true;
    setOpen(true);
  };
  const closeSoon = () => {
    clearTimer();
    closeTimer.current = window.setTimeout(() => setOpen(false), 150);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // A click, Enter or Space (or Escape) arrives here; hover and the close timer go through the handlers below.
        hoverOpened.current = false;
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-haspopup="true"
          onMouseEnter={openByHover}
          onMouseLeave={closeSoon}
          className={cn(
            'relative mx-auto flex h-10 w-10 items-center justify-center rounded-md text-sidebar-foreground transition-colors hover:bg-sidebar-hover',
            FOCUS_RING,
            hasActive && 'bg-sidebar-active text-sidebar-active-foreground',
          )}
        >
          {hasActive ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" /> : null}
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-56 border-sidebar-border bg-sidebar p-1.5 text-sidebar-foreground"
        onMouseEnter={clearTimer}
        onMouseLeave={closeSoon}
        // Opened by hover: leave focus where it is so the pointer does not steal it.
        onOpenAutoFocus={(event) => {
          if (hoverOpened.current) event.preventDefault();
        }}
      >
        <p className="px-2 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wide text-sidebar-muted">{label}</p>
        <ul className="flex flex-col gap-0.5">
          {section.items.map((leaf) => (
            <li key={leaf.id}>
              <LeafLink leaf={leaf} label={leafLabel(leaf)} active={leaf.id === activeLeafId} nested onNavigate={() => setOpen(false)} />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** An expandable group: header button (chevron, uppercase muted label) over an animated list of leaves. */
function NavGroup({
  section,
  label,
  expanded,
  onToggle,
  activeLeafId,
  leafLabel,
  onNavigate,
}: {
  section: VisibleNavSection;
  label: string;
  expanded: boolean;
  onToggle: () => void;
  activeLeafId: string | null;
  leafLabel: (leaf: NavLeaf) => string;
  onNavigate?: (() => void) | undefined;
}) {
  const panelId = `nav-group-${section.id}`;
  const Icon = section.icon;
  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={cn(
          'flex h-9 w-full items-center gap-3 rounded-md px-3 text-xs font-medium uppercase tracking-wide text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-foreground',
          FOCUS_RING,
        )}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
        <ChevronDown
          className={cn('ml-auto h-4 w-4 shrink-0 transition-transform', expanded ? 'rotate-0' : '-rotate-90')}
          aria-hidden="true"
        />
      </button>
      <div
        id={panelId}
        className={cn(
          'grid transition-[grid-template-rows,visibility]',
          expanded ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]',
        )}
      >
        <ul className="flex min-h-0 flex-col gap-0.5 overflow-hidden pt-0.5">
          {section.items.map((leaf) => (
            <li key={leaf.id}>
              <LeafLink
                leaf={leaf}
                label={leafLabel(leaf)}
                active={leaf.id === activeLeafId}
                nested
                tabbable={expanded}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * The job-grouped navigation tree (T-4004 D1/D4), shared between the `lg`+ `Sidebar` (expanded and
 * rail) and the below-`lg` `MobileNavSheet` so the two never drift. The section holding the current
 * route auto-expands; the expanded set is remembered per browser (blocked storage falls back to
 * defaults). Single-leaf sections render as a direct link; Home renders bare links.
 */
export function NavList({ collapsed = false, onNavigate }: NavListProps) {
  const sections = useVisibleNav();
  const syncing = useNavSyncing();
  const { t } = useAppTranslation('shell');
  const { pathname } = useLocation();
  const activeLeafId = matchNavLeaf(pathname)?.leaf.id ?? null;
  const activeSectionId = matchNavLeaf(pathname)?.section.id ?? null;
  const [expanded, setExpanded] = useState<string[]>(() => readExpandedSections());

  // The section that holds the current route opens itself, and stays open afterwards.
  useEffect(() => {
    if (activeSectionId === null) return;
    setExpanded((current) => {
      if (current.includes(activeSectionId)) return current;
      const next = [...current, activeSectionId];
      writeExpandedSections(next);
      return next;
    });
  }, [activeSectionId]);

  function toggle(id: string) {
    setExpanded((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      writeExpandedSections(next);
      return next;
    });
  }

  // A switch (or a sign-in) is waiting for the server's permissions: never show the previous
  // context's links, and never a half-filled list (T-0603 D3).
  if (syncing) {
    return (
      <ul className="flex flex-col gap-1" aria-busy="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="flex h-9 items-center gap-3 px-3">
            <Skeleton className="h-4 w-4 shrink-0 bg-sidebar-hover" />
            {!collapsed && <Skeleton className="h-4 w-24 bg-sidebar-hover" />}
          </li>
        ))}
      </ul>
    );
  }

  const leafLabel = (leaf: NavLeaf) => t(`nav.items.${leaf.id}`);
  const sectionLabel = (id: VisibleNavSection['id']) => t(`nav.sections.${id}.label`);

  return (
    <ul className={cn('flex flex-col', collapsed ? 'items-stretch gap-1' : 'gap-1')}>
      {sections.map((section) => {
        // Direct-ness comes from the static tree, so a group filtered down to one visible leaf still groups.
        if (section.flat === true || isDirectSection(section.id)) {
          return section.items.map((leaf) => (
            <li key={leaf.id}>
              {collapsed ? (
                <RailLink leaf={leaf} label={leafLabel(leaf)} active={leaf.id === activeLeafId} iconFallback={section.icon} />
              ) : (
                <LeafLink
                  leaf={leaf}
                  label={leafLabel(leaf)}
                  active={leaf.id === activeLeafId}
                  iconFallback={section.icon}
                  onNavigate={onNavigate}
                />
              )}
            </li>
          ));
        }
        return (
          <li key={section.id}>
            {collapsed ? (
              <RailFlyout section={section} activeLeafId={activeLeafId} label={sectionLabel(section.id)} leafLabel={leafLabel} />
            ) : (
              <NavGroup
                section={section}
                label={sectionLabel(section.id)}
                expanded={expanded.includes(section.id)}
                onToggle={() => toggle(section.id)}
                activeLeafId={activeLeafId}
                leafLabel={leafLabel}
                onNavigate={onNavigate}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
