import type { LedgerGroupResponse, LedgerNature } from '@books/shared';
import { AlertTriangle, ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import {
  buildLedgerGroupTree,
  collectMatchAndAncestorIds,
  flattenVisibleTree,
  NATURE_BADGE_VARIANT,
} from '../../entities/ledger-group/index.js';
import type { LedgerGroupTreeNode } from '../../entities/ledger-group/index.js';
import { enumLabel, useMastersTranslation } from '../../shared/i18n/index.js';
import { EmptyState, MasterStatusChip, Skeleton, StatusChip, Tooltip } from '../../shared/ui/index.js';

export interface LedgerGroupTreeProps {
  groups: LedgerGroupResponse[];
  loading: boolean;
  /** Committed (already-debounced) search term — filtered client-side, per the ticket, keeping matches' ancestors visible. */
  search: string;
  statusFilter: 'all' | 'active' | 'inactive';
  natureFilter?: LedgerNature | undefined;
  onRowClick: (group: LedgerGroupResponse) => void;
}

const MAX_VISUAL_DEPTH = 4;

/**
 * The Ledger Groups screen's `role="tree"` (T-0311 WP-E1) — not a
 * `DataTable`, since the resource is inherently hierarchical. Primary
 * (root) groups start expanded; search keeps every match's ancestors
 * visible and expanded. Arrow-key navigation follows the standard tree
 * pattern (Up/Down move focus, Right expands/descends, Left
 * collapses/ascends, Enter/Space opens the row).
 */
export function LedgerGroupTree({ groups, loading, search, statusFilter, natureFilter, onRowClick }: LedgerGroupTreeProps) {
  const { t } = useMastersTranslation();
  const filtered = useMemo(
    () =>
      groups.filter((g) => {
        if (statusFilter !== 'all' && g.status !== statusFilter) return false;
        if (natureFilter && g.nature !== natureFilter) return false;
        return true;
      }),
    [groups, statusFilter, natureFilter],
  );

  const tree = useMemo(() => buildLedgerGroupTree(filtered), [filtered]);
  const rootIds = useMemo(() => new Set(tree.map((n) => n.group.id)), [tree]);

  const matchIds = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return null;
    return collectMatchAndAncestorIds(filtered, (g) => g.name.toLowerCase().includes(term));
  }, [filtered, search]);

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(rootIds));

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const id of rootIds) next.add(id);
      if (matchIds) {
        for (const id of matchIds) next.add(id);
      }
      return next;
    });
  }, [rootIds, matchIds]);

  const visibleNodes = useMemo(() => {
    const all = flattenVisibleTree(tree, expanded);
    return matchIds ? all.filter((node) => matchIds.has(node.group.id)) : all;
  }, [tree, expanded, matchIds]);

  const [focusedId, setFocusedId] = useState<string | null>(visibleNodes[0]?.group.id ?? null);
  useEffect(() => {
    setFocusedId((prev) => (visibleNodes.some((n) => n.group.id === prev) ? prev : (visibleNodes[0]?.group.id ?? null)));
  }, [visibleNodes]);

  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function focusByOffset(delta: number, currentId: string) {
    const idx = visibleNodes.findIndex((n) => n.group.id === currentId);
    const nextIdx = Math.min(Math.max(idx + delta, 0), visibleNodes.length - 1);
    const nextId = visibleNodes[nextIdx]?.group.id;
    if (nextId) {
      setFocusedId(nextId);
      rowRefs.current.get(nextId)?.focus();
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>, node: LedgerGroupTreeNode) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusByOffset(1, node.group.id);
        return;
      case 'ArrowUp':
        e.preventDefault();
        focusByOffset(-1, node.group.id);
        return;
      case 'ArrowRight':
        e.preventDefault();
        if (node.children.length > 0 && !expanded.has(node.group.id)) {
          toggle(node.group.id);
        } else if (node.children.length > 0) {
          focusByOffset(1, node.group.id);
        }
        return;
      case 'ArrowLeft': {
        e.preventDefault();
        if (node.children.length > 0 && expanded.has(node.group.id)) {
          toggle(node.group.id);
          return;
        }
        const idx = visibleNodes.findIndex((n) => n.group.id === node.group.id);
        for (let i = idx - 1; i >= 0; i--) {
          const candidate = visibleNodes[i];
          if (candidate && candidate.depth < node.depth) {
            setFocusedId(candidate.group.id);
            rowRefs.current.get(candidate.group.id)?.focus();
            break;
          }
        }
        return;
      }
      case 'Enter':
      case ' ':
        e.preventDefault();
        onRowClick(node.group);
        return;
      default:
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }

  if (visibleNodes.length === 0) {
    return <EmptyState title={t('masters:ledgerGroup.tree.empty.title')} description={t('masters:ledgerGroup.tree.empty.body')} />;
  }

  return (
    <div role="tree" aria-label={t('masters:ledgerGroup.tree.label')} className="flex flex-col rounded-md border border-border bg-surface">
      {visibleNodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const isExpanded = expanded.has(node.group.id);
        const visualDepth = Math.min(node.depth, MAX_VISUAL_DEPTH);
        const overflowDepth = node.depth > MAX_VISUAL_DEPTH;
        return (
          <div
            key={node.group.id}
            ref={(el) => {
              if (el) rowRefs.current.set(node.group.id, el);
              else rowRefs.current.delete(node.group.id);
            }}
            role="treeitem"
            aria-level={node.depth + 1}
            aria-expanded={hasChildren ? isExpanded : undefined}
            tabIndex={focusedId === node.group.id ? 0 : -1}
            onFocus={() => setFocusedId(node.group.id)}
            onKeyDown={(e) => handleKeyDown(e, node)}
            onClick={() => onRowClick(node.group)}
            className="relative flex cursor-pointer items-center gap-2 border-b border-border py-2 pr-3 text-sm last:border-b-0 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span aria-hidden="true" className="flex h-full shrink-0 self-stretch" style={{ paddingLeft: '0.75rem' }}>
              {Array.from({ length: visualDepth }).map((_, i) => (
                <span key={i} className="-my-2 ml-0 w-5 shrink-0 border-l border-border" />
              ))}
            </span>
            {hasChildren ? (
              <button
                type="button"
                aria-label={
                  isExpanded
                    ? t('masters:ledgerGroup.tree.collapse', { name: node.group.name })
                    : t('masters:ledgerGroup.tree.expand', { name: node.group.name })
                }
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(node.group.id);
                }}
                className="shrink-0 rounded-sm p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isExpanded ? (
                  <ChevronDown aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" aria-hidden="true" />
            )}
            {overflowDepth ? (
              <span className="shrink-0 text-text-subtle" aria-hidden="true">
                ›
              </span>
            ) : null}
            {node.isOrphan ? (
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-warning" />
            ) : null}
            <span className="flex-1 truncate font-medium text-text">{node.group.name}</span>
            <StatusChip tone={NATURE_BADGE_VARIANT[node.group.nature]} dot={false}>
              {enumLabel(t, 'ledgerNature', node.group.nature)}
            </StatusChip>
            {node.group.isSystem ? (
              <Tooltip content={t('masters:ledgerGroup.tree.systemTooltip')}>
                <span
                  className="inline-flex shrink-0 items-center text-text-muted"
                  role="img"
                  aria-label={t('masters:ledgerGroup.tree.systemTooltip')}
                >
                  <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
              </Tooltip>
            ) : null}
            <MasterStatusChip status={node.group.status} />
          </div>
        );
      })}
    </div>
  );
}
