import { emailToLoginId } from '@books/shared';
import type { Engagement } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { setEngagementStaff } from '../../../shared/api/practice.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, translateFieldIssue, useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  RemovableTag,
  SearchInput,
  Skeleton,
  cn,
  toast,
} from '../../../shared/ui/index.js';
import { useFirmMembers } from '../model/useFirmMembers.js';

export interface AssignStaffDialogProps {
  engagement: Engagement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Staff assignment for one engagement (T-0603 B): firm members as checkboxes, preselected with
 * the current staff. Firm-wide members always see every client, so they are listed but disabled.
 * Saving sends the full set in one `PUT`. A problem on `userIds.<i>` marks that member's row.
 * The caller shows it to holders of `users.edit`; the server decides.
 */
export function AssignStaffDialog({ engagement, open, onOpenChange }: AssignStaffDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">{open ? <AssignStaffBody engagement={engagement} onClose={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function AssignStaffBody({ engagement, onClose }: { engagement: Engagement; onClose: () => void }) {
  const { t } = useAppTranslation(['practice', 'common']);
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [selected, setSelected] = useState<string[]>(() => engagement.staff.map((s) => s.userId));
  const [banner, setBanner] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const search = useDebouncedValue(searchInput.trim(), 250);
  const members = useFirmMembers(engagement.caFirmId, search, true);
  const rows = useMemo(() => (members.data?.pages ?? []).flatMap((page) => page.data), [members.data]);

  const mutation = useMutation({
    mutationFn: (userIds: string[]) => setEngagementStaff(engagement.caFirmId, engagement.id, userIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['practice'] });
      // The newly assigned person's next switcher search must show this client.
      void queryClient.invalidateQueries({ queryKey: ['switcher'] });
    },
  });

  function toggle(userId: string, on: boolean) {
    setRowErrors((prev) => {
      if (!(userId in prev)) return prev;
      const { [userId]: _removed, ...rest } = prev;
      return rest;
    });
    setSelected((prev) => (on ? (prev.includes(userId) ? prev : [...prev, userId]) : prev.filter((id) => id !== userId)));
  }

  async function save() {
    setBanner(null);
    setRowErrors({});
    try {
      await mutation.mutateAsync(selected);
      toast({ tone: 'success', title: t('practice:assignStaff.toast', { company: engagement.companyName }) });
      onClose();
    } catch (error) {
      // `userIds.<i>` names the i-th id we sent; map it back to that member's row.
      const marks: Record<string, string> = {};
      if (error instanceof ApiError && error.fieldIssues) {
        for (const [path, issues] of Object.entries(error.fieldIssues)) {
          const match = /^userIds\.(\d+)$/.exec(path);
          const userId = match ? selected[Number(match[1])] : undefined;
          const issue = issues[0];
          if (userId && issue) marks[userId] = translateFieldIssue(issue, undefined);
        }
      }
      setRowErrors(marks);
      setBanner(translateApiError(error));
    }
  }

  const showSkeleton = members.isPending;
  const nameOf = (userId: string) =>
    rows.find((m) => m.userId === userId)?.fullName ?? engagement.staff.find((s) => s.userId === userId)?.fullName;
  const tags = selected.flatMap((userId) => {
    const label = nameOf(userId);
    return label ? [{ userId, label }] : [];
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('practice:assignStaff.title')}</DialogTitle>
        <DialogDescription>
          {t('practice:assignStaff.description', { firm: engagement.caFirmName, company: engagement.companyName })}
        </DialogDescription>
      </DialogHeader>
      {banner ? <Alert tone="danger" title={banner} /> : null}
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <RemovableTag key={tag.userId} label={tag.label} onRemove={() => toggle(tag.userId, false)} />
          ))}
        </div>
      ) : null}
      <SearchInput
        value={searchInput}
        onChange={setSearchInput}
        placeholder={t('practice:assignStaff.search')}
        aria-label={t('practice:assignStaff.searchLabel')}
      />
      <div
        className={cn(
          'max-h-72 overflow-y-auto rounded-md border border-border transition-opacity duration-fast ease-standard',
          members.isPlaceholderData && 'opacity-60',
        )}
        aria-busy={showSkeleton || members.isPlaceholderData}
      >
        {showSkeleton ? (
          <div className="flex flex-col gap-2 p-3" aria-hidden="true">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-3/4" />
          </div>
        ) : members.isError ? (
          <div className="flex flex-col items-start gap-2 p-3 text-sm">
            <p className="text-danger">{t('practice:assignStaff.loadError')}</p>
            <Button size="sm" variant="secondary" onClick={() => void members.refetch()}>
              {t('common:actions.retry')}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-text-muted">
            {search ? t('practice:assignStaff.noResults', { search }) : t('practice:assignStaff.empty')}
          </p>
        ) : (
          <ul>
            {rows.map((member) => {
              const checked = selected.includes(member.userId);
              const error = rowErrors[member.userId];
              return (
                <li key={member.userId} className="border-b border-border px-3 py-2 last:border-b-0">
                  <Checkbox
                    label={member.fullName}
                    hint={
                      <span className="flex flex-col">
                        <span className="truncate">{emailToLoginId(member.email)}</span>
                        {member.firmWide ? <span className="text-text-subtle">{t('practice:assignStaff.firmWide')}</span> : null}
                      </span>
                    }
                    checked={checked}
                    disabled={member.firmWide}
                    aria-invalid={error ? true : undefined}
                    onChange={(e) => toggle(member.userId, e.target.checked)}
                  />
                  {error ? <p className="mt-1 pl-6 text-xs text-danger">{error}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
        {members.hasNextPage ? (
          <div className="border-t border-border p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              loading={members.isFetchingNextPage}
              onClick={() => void members.fetchNextPage()}
            >
              {t('practice:assignStaff.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
      <p className="text-sm text-text-muted" aria-live="polite">
        {t('practice:assignStaff.selected', { count: selected.length })}
      </p>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
          {t('common:actions.cancel')}
        </Button>
        <Button onClick={() => void save()} loading={mutation.isPending}>
          {t('practice:assignStaff.save')}
        </Button>
      </DialogFooter>
    </>
  );
}
