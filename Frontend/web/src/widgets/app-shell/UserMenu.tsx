import { emailToLoginId } from '@books/shared';
import { ChevronDown, KeyRound, LayoutGrid, LifeBuoy, LogOut, Palette, ShieldCheck, UserCog } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { LanguageMenuItems } from '../../features/switch-language/index.js';
import { ThemeModeMenuItems } from '../../features/switch-theme-mode/ThemeModeMenuItems.js';
import { logout } from '../../shared/api/index.js';
import { useSession } from '../../shared/hooks/useSession.js';
import { useBrandMeta } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { supportLinks } from '../../shared/lib/brandSupport.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../shared/ui/index.js';

const ChangePasswordDialog = lazy(() =>
  import('../../features/change-password/ui/ChangePasswordDialog.js').then((m) => ({ default: m.ChangePasswordDialog })),
);
const TwoStepDialog = lazy(() => import('../../features/two-step-sign-in/ui/TwoStepDialog.js').then((m) => ({ default: m.TwoStepDialog })));
const ColorsSheet = lazy(() => import('../../features/switch-colors/ColorsSheet.js').then((m) => ({ default: m.ColorsSheet })));
const EditMyProfileSheet = lazy(() =>
  import('../../features/edit-my-profile/ui/EditMyProfileSheet.js').then((m) => ({ default: m.EditMyProfileSheet })),
);

/** Up to two initials from a full name, falling back to the first letter of the e-mail. */
function initialsOf(fullName: string | undefined, email: string | undefined): string {
  const words = (fullName ?? '').split(/\s+/).filter((word) => /^\p{L}/u.test(word));
  const first = words[0]?.[0];
  const last = words.length > 1 ? words[words.length - 1]?.[0] : undefined;
  const letters = `${first ?? ''}${last ?? ''}`;
  return (letters || email?.[0] || '?').toUpperCase();
}

/**
 * The user menu (T-4004 D10): avatar with initials on `primary-subtle`; a header with name, e-mail and
 * who the session is acting as; My profile, Language, Theme (Light, Dark, System) and a danger-toned
 * Log out last. "Log out" calls the real endpoint, clears store and storage even if that call fails
 * (T-0208 AC #8), then goes to `/login` with `replace` so Back cannot restore the shell.
 */
export function UserMenu() {
  const navigate = useNavigate();
  const { user } = useSession();
  const via = useSessionStore((state) => state.via);
  const { t } = useAppTranslation('shell');
  const { support } = useBrandMeta();
  const contact = supportLinks(support)[0];
  const [profileOpen, setProfileOpen] = useState(false);
  // The feature search opens these with `?change=password`, `?change=two-step` and `?change=colors`.
  const [params, setParams] = useSearchParams();
  const change = params.get('change');
  const setChange = (what: 'password' | 'two-step' | 'colors' | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (what) next.set('change', what);
        else next.delete('change');
        return next;
      },
      { replace: true },
    );

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // Clearing local state below must happen regardless of whether the
      // server call succeeded (T-0208 AC #8).
    } finally {
      useSessionStore.getState().signOut();
      navigate('/login', { replace: true });
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={user ? t('userMenu.openFor', { name: user.fullName }) : t('userMenu.account')}
            className="flex h-10 shrink-0 items-center gap-2.5 rounded-full outline-none transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:rounded-md lg:border lg:border-border lg:px-2"
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-sm font-semibold text-primary lg:h-7 lg:w-7 lg:text-xs"
            >
              {initialsOf(user?.fullName, user?.email)}
            </span>
            {user ? (
              <span aria-hidden="true" className="hidden max-w-40 truncate text-sm font-medium text-text lg:block">
                {user.fullName}
              </span>
            ) : null}
            <ChevronDown aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 text-text-muted lg:block" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <div className="flex flex-col gap-0.5 px-2 py-2" data-testid="user-menu-header">
            <p className="truncate text-sm font-semibold text-text">{user?.fullName ?? t('userMenu.account')}</p>
            {user ? <p className="truncate text-xs text-text-muted">{emailToLoginId(user.email)}</p> : null}
            {via ? <p className="truncate text-xs text-text-subtle">{t('userMenu.actingVia', { name: via.name })}</p> : null}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setProfileOpen(true)}>
            <UserCog className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.myProfile')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setChange('password')}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.changePassword')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setChange('two-step')}>
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.twoStep')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <LanguageMenuItems />
          <DropdownMenuSeparator />
          <ThemeModeMenuItems />
          <DropdownMenuItem onSelect={() => setChange('colors')}>
            <Palette className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.colors.title')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void navigate('/features')}>
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.allFeatures')}
          </DropdownMenuItem>
          {contact ? (
            <DropdownMenuItem asChild>
              <a href={contact.href} {...contact.attrs}>
                <LifeBuoy className="h-4 w-4" aria-hidden="true" />
                {t('userMenu.contactSupport')}
              </a>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-danger focus:text-danger" onClick={() => void handleLogout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('userMenu.logOut')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {profileOpen ? (
        <Suspense fallback={null}>
          <EditMyProfileSheet open={profileOpen} onOpenChange={setProfileOpen} />
        </Suspense>
      ) : null}
      {change === 'password' ? (
        <Suspense fallback={null}>
          <ChangePasswordDialog open onOpenChange={() => setChange(null)} />
        </Suspense>
      ) : null}
      {change === 'two-step' ? (
        <Suspense fallback={null}>
          <TwoStepDialog onClose={() => setChange(null)} />
        </Suspense>
      ) : null}
      {change === 'colors' ? (
        <Suspense fallback={null}>
          <ColorsSheet onClose={() => setChange(null)} />
        </Suspense>
      ) : null}
    </>
  );
}
