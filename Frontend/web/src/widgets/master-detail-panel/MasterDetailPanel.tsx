import { PROFIT_VIEW_KEYS } from '@books/shared';
import { BookOpen, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useMasterDetail } from '../../entities/master/index.js';
import { ChangeMasterStatusAction } from '../../features/change-master-status/index.js';
import { ApiError } from '../../shared/api/client.js';
import type { MasterResource, MasterRow } from '../../shared/api/masters.js';
import { useAnyPermission } from '../../shared/hooks/useAnyPermission.js';
import type { PanelState } from '../../shared/hooks/usePanelParam.js';
import { useMastersTranslation } from '../../shared/i18n/index.js';
import {
  Badge,
  Button,
  CanAll,
  CanAny,
  DescriptionList,
  Drawer,
  MasterStatusChip,
  Skeleton,
  toast,
} from '../../shared/ui/index.js';
import type { DescriptionItem } from '../../shared/ui/index.js';

/** The form modes handed to `renderForm`. Named so the call sites carry no bare string. */
const DEFAULT_CREATE: readonly string[] = ['masters.create'];
const DEFAULT_EDIT: readonly string[] = ['masters.edit'];

const FORM_MODE = { create: 'create', edit: 'edit' } as const;

export interface MasterDetailPanelProps<R extends MasterResource> {
  resource: R;
  panel: PanelState;
  onClose: () => void;
  /** The sheet's title in each mode, already translated — "Customer", "New customer", "Edit customer". */
  titles: { view: string; create: string; edit: string };
  getDisplayLabel: (row: MasterRow<R>) => string;
  /** Drawer width: `lg` for the long party/item forms, `md` (default) for the rest (T-4014 D4). */
  size?: 'md' | 'lg';
  /** Key identifiers shown under the name in view mode (GSTIN, HSN, code), already formatted; empty values are skipped. */
  identifiers?: (row: MasterRow<R>) => Array<string | null | undefined>;
  /** Any one of these opens the create form. Default `masters.create`; Items under Inventory adds `inventory.create` (T-1207 D7). */
  createPermissions?: readonly string[];
  /** Any one of these shows the Edit button. Default `masters.edit`; Items under Inventory adds `inventory.edit`. */
  editPermissions?: readonly string[];
  /** Extra footer actions for a record in view mode (a link to another screen). */
  extraActions?: (row: MasterRow<R>) => ReactNode;
  descriptionItems: (row: MasterRow<R>) => DescriptionItem[];
  renderForm: (args: {
    mode: 'create' | 'edit';
    row?: MasterRow<R>;
    onSaved: (row: MasterRow<R>) => void;
    onCancel: () => void;
  }) => ReactNode;
}

/**
 * The generic masters detail `Sheet` (T-0311 WP-E1): view mode
 * (`DescriptionList` + Edit/Deactivate/Close), edit mode (the resource's own
 * form) and create mode (`?panel=new`), all driven by `usePanelParam`'s URL
 * state. Every resource page configures this once; WP-E2's five remaining
 * resources reuse it unchanged.
 */
export function MasterDetailPanel<R extends MasterResource>({
  resource,
  panel,
  onClose,
  titles,
  getDisplayLabel,
  size = 'md',
  identifiers,
  createPermissions = DEFAULT_CREATE,
  editPermissions = DEFAULT_EDIT,
  extraActions,
  descriptionItems,
  renderForm,
}: MasterDetailPanelProps<R>) {
  const { t } = useMastersTranslation();
  const mayEdit = useAnyPermission(editPermissions);
  const canCreate = useAnyPermission(createPermissions);
  const [editing, setEditing] = useState(false);

  const editId = panel?.mode === 'edit' ? panel.id : null;
  const detail = useMasterDetail(resource, editId);

  // Reset the view/edit toggle whenever a different record (or a fresh create) opens.
  useEffect(() => {
    setEditing(panel?.mode === 'create');
  }, [panel?.mode, editId]);

  // "New …" without masters.create: the panel param is ignored and removed from the URL (Permission keys table).
  useEffect(() => {
    if (panel?.mode === 'create' && !canCreate) {
      onClose();
    }
  }, [panel, canCreate, onClose]);

  useEffect(() => {
    if (detail.isError && detail.error instanceof ApiError && detail.error.status === 404) {
      toast({ tone: 'danger', title: t('masters:common.detail.recordGone') });
      onClose();
    }
  }, [detail.isError, detail.error, onClose, t]);

  const open = panel !== null && (panel.mode !== 'create' || canCreate);

  const record = detail.data;
  const viewing = panel?.mode === 'edit' && record !== undefined && !editing;
  const drawerTitle = panel?.mode === 'create' ? titles.create : editing ? titles.edit : titles.view;

  const footer = viewing && record ? (
    <div className="flex flex-col-reverse gap-2 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:px-6 [&_button]:w-full sm:[&_button]:w-auto">
      <Button type="button" variant="secondary" onClick={onClose}>
        {t('common:actions.close')}
      </Button>
      {mayEdit ? (
        <ChangeMasterStatusAction
          resource={resource}
          id={record.id}
          status={record.status}
          isSystem={record.isSystem}
          label={getDisplayLabel(record)}
        />
      ) : null}
      {extraActions ? extraActions(record) : null}
      {resource === 'parties' ? (
        <CanAll permissions={PROFIT_VIEW_KEYS}>
          <Button asChild variant="secondary">
            <Link to={`/reports/party-statement?${new URLSearchParams({ partyId: record.id }).toString()}`}>
              <FileText aria-hidden="true" className="h-4 w-4" />
              {t('masters:common.detail.partyStatement')}
            </Link>
          </Button>
        </CanAll>
      ) : null}
      {relatedLedgerId(resource, record) ? (
        <CanAll permissions={PROFIT_VIEW_KEYS}>
          <Button asChild variant="secondary">
            <Link to={`/accounting/ledgers/${relatedLedgerId(resource, record)}`}>
              <BookOpen aria-hidden="true" className="h-4 w-4" />
              {t('masters:common.detail.ledgerStatement')}
            </Link>
          </Button>
        </CanAll>
      ) : null}
      <CanAny permissions={editPermissions}>
        <Button type="button" onClick={() => setEditing(true)}>
          {t('common:actions.edit')}
        </Button>
      </CanAny>
    </div>
  ) : undefined;

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={drawerTitle}
      size={size}
      footer={footer}
    >
      {panel?.mode === 'create' ? (
        renderForm({ mode: FORM_MODE.create, onSaved: onClose, onCancel: onClose })
      ) : detail.isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : detail.data ? (
        editing ? (
          renderForm({
            mode: FORM_MODE.edit,
            row: detail.data,
            onSaved: () => setEditing(false),
            onCancel: () => setEditing(false),
          })
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted p-4">
              <p className="text-lg font-semibold text-text">{getDisplayLabel(detail.data)}</p>
              <div className="flex flex-wrap items-center gap-2">
                <MasterStatusChip status={detail.data.status} />
                {detail.data.isSystem ? <Badge variant="info">{t('masters:common.badge.system')}</Badge> : null}
                {(identifiers?.(detail.data) ?? [])
                  .filter((v): v is string => Boolean(v))
                  .map((v) => (
                    <span key={v} className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-text-muted ring-1 ring-border">
                      {v}
                    </span>
                  ))}
              </div>
            </div>
            <DescriptionList items={descriptionItems(detail.data)} />
          </div>
        )
      ) : null}
    </Drawer>
  );
}

/** The ledger a master posts to, for the "Ledger statement" button: a ledger is its own, the rest carry `ledgerId`. */
function relatedLedgerId<R extends MasterResource>(resource: R, row: MasterRow<R>): string | null {
  if (resource === 'ledgers') return row.id;
  const id = (row as { ledgerId?: string | null }).ledgerId;
  return id ?? null;
}
