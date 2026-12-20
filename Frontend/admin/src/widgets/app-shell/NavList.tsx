import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { matchNavLeaf } from './navTree.js';
import type { NavLeaf, NavSection } from './navTree.js';
import { useVisibleNavSections } from './useVisibleNavSections.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { readExpandedSections, writeExpandedSections } from '../../shared/lib/nav-prefs.js';
import { Popover, PopoverContent, PopoverTrigger, Tooltip, cn } from '../../shared/ui/index.js';

export interface NavListProps {
  /** Icon-only rail (the `lg`+ sidebar's collapsed state): section icons, with flyouts for groups. */
  collapsed?: boolean;
  /** Fired after a link is activated: the mobile Sheet uses it to close itself. */
  onNavigate?: (() => void) | undefined;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar';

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
type NavSectionIcon = NavSection['icon'];

/** One 36px row. The active row carries `sidebarActive`, `aria-current="page"` and a 2px `primary` indicator on the left. */
function LeafLink({ leaf, label, active, iconFallback, nested = false, tabbable = true, onNavigate }: LeafLinkProps) {
  const Icon = leaf.icon ?? iconFallback;
  return (
    <Link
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
      </Link>
    </Tooltip>
  );
}

/** Rail version of a group: the section icon opens a flyout listing its leaves, by hover, focus or Enter/Space. */
function RailFlyout({ section, activeLeafId, label, leafLabel }: { section: NavSection; activeLeafId: string | null; label: string; leafLabel: (leaf: NavLeaf) => string }) {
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
  section: NavSection;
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
 * The job-grouped navigation tree (T-4005 D1/D2), shared between the `lg`+ `Sidebar` (expanded and
 * rail) and the below-`lg` `MobileNavSheet` so the two never drift. The section holding the current
 * route auto-expands; the expanded set is remembered per browser (blocked storage falls back to
 * defaults). Overview renders as a bare link.
 */
export function NavList({ collapsed = false, onNavigate }: NavListProps) {
  const sections = useVisibleNavSections();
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

  const leafLabel = (leaf: NavLeaf) => t(`nav.items.${leaf.id}`);
  const sectionLabel = (id: NavSection['id']) => t(`nav.sections.${id}.label`);

  return (
    <ul className={cn('flex flex-col', collapsed ? 'items-stretch gap-1' : 'gap-1')}>
      {sections.map((section) => {
        // Only the flat Overview section renders as a bare link; every other section is a group.
        if (section.flat === true) {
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
