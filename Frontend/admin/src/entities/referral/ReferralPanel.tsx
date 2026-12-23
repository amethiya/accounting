import { normalizeReferralCode, REFERRAL_CODE_PATTERN } from '@books/shared';
import type { ReferralOverview, ReferralStatus } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, BadgePercent, Copy, Gift, HandCoins, Link2, MessageCircle, Share2, Store, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';

import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, EmptyState, FormField, Input, SectionCard, StatCard, StatusChip, toast } from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';

const TONE: Record<ReferralStatus, StatusChipTone> = { joined: 'info', earned: 'success', declined: 'neutral' };

export interface ReferralPanelProps {
  overview: ReferralOverview;
  /** Enters another customer's code. Left out when the person may only look. */
  onUseCode?: ((code: string) => Promise<unknown>) | undefined;
}

/**
 * Refer and earn as a customer sees it: how it works, the code to share, the money off, and who joined. The same file
 * is in both portals, because a business opens it in one and an accounting firm in the other.
 */
export function ReferralPanel({ overview, onUseCode }: ReferralPanelProps) {
  const { t } = useAppTranslation('referral');
  const { available, code } = overview;
  const has = (amount: string) => Number(amount) > 0;
  if (!available && !has(overview.earnedTotal) && overview.friends.length === 0) {
    return <EmptyState icon={Gift} title={t('closed.title')} description={t('closed.hint')} />;
  }
  const friendGets = has(overview.friendReward);
  const friendAmount = formatMoney(overview.friendReward);

  return (
    <>
      {available ? null : <Alert tone="info" title={t('paused')} />}
      {available && code ? (
        <>
          <SectionCard title={t('steps.title')}>
            <ol className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
              <Step n={1} icon={Share2} title={t('steps.share')} hint={t('steps.shareHint')} />
              <Arrow />
              <Step
                n={2}
                icon={Store}
                title={friendGets ? t('steps.friend', { amount: friendAmount }) : t('steps.friendNone')}
                hint={t(friendGets ? 'steps.friendHint' : 'steps.friendNoneHint')}
              />
              <Arrow />
              <Step n={3} icon={Gift} title={t('steps.you', { amount: formatMoney(overview.referrerReward) })} hint={t('steps.youHint')} />
            </ol>
          </SectionCard>
          <ShareCode code={code} link={overview.link} friendAmount={friendGets ? friendAmount : null} />
        </>
      ) : null}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={Wallet} tone="success" label={t('money.balance')} value={formatMoney(overview.balance)} description={t('money.balanceHint')} />
          <StatCard icon={HandCoins} tone="info" label={t('money.earned')} value={formatMoney(overview.earnedTotal)} />
          <StatCard icon={BadgePercent} tone="primary" label={t('money.used')} value={formatMoney(overview.usedTotal)} />
        </div>
        <p className="text-sm text-text-muted">{t('note')}</p>
      </div>
      {overview.canUseCode && onUseCode ? <UseCode friendAmount={friendGets ? friendAmount : null} onUseCode={onUseCode} /> : null}
      <SectionCard title={t('friends.title')}>
        {overview.friends.length === 0 ? (
          <EmptyState variant="inline" icon={Store} title={t('friends.empty')} description={t('friends.emptyHint')} />
        ) : (
          <ul className="divide-y divide-border">
            {overview.friends.map((friend) => (
              <li key={friend.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="font-medium text-text">{friend.name}</p>
                  <p className="text-sm text-text-muted">{t('friends.joined', { date: formatDate(friend.joinedOn) })}</p>
                </div>
                <StatusChip tone={TONE[friend.status]}>{t(`friends.status.${friend.status}`, { amount: formatMoney(friend.reward) })}</StatusChip>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

function Step({ n, icon: Icon, title, hint }: { n: number; icon: LucideIcon; title: string; hint: string }) {
  return (
    <li className="flex items-start gap-3 rounded-lg bg-surface-muted p-4">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
        <Icon className="h-5 w-5" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="font-semibold text-text">
          {n}. {title}
        </span>
        <span className="text-sm text-text-muted">{hint}</span>
      </span>
    </li>
  );
}

function Arrow() {
  return (
    <li aria-hidden="true" className="hidden items-center text-text-subtle md:flex">
      <ArrowRight className="h-5 w-5" />
    </li>
  );
}

function ShareCode({ code, link, friendAmount }: { code: string; link: string | null; friendAmount: string | null }) {
  const { t } = useAppTranslation('referral');
  const message = [friendAmount ? t('code.message', { code, amount: friendAmount }) : t('code.messagePlain', { code }), link].filter(Boolean).join('\n\n');

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ tone: 'success', title: t('code.copied') });
    } catch {
      // The browser refused: the code and the link are on screen to copy by hand.
      toast({ tone: 'info', title: t('code.copyByHand') });
    }
  }

  return (
    <SectionCard title={t('code.title')}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="select-all rounded-md border border-dashed border-primary bg-primary-subtle px-5 py-2 font-mono text-2xl font-semibold tracking-widest text-primary">{code}</span>
          <Button variant="secondary" onClick={() => void copy(code)}>
            <Copy aria-hidden="true" className="h-4 w-4" />
            {t('code.copy')}
          </Button>
          {link ? (
            <Button variant="secondary" onClick={() => void copy(link)}>
              <Link2 aria-hidden="true" className="h-4 w-4" />
              {t('code.copyLink')}
            </Button>
          ) : null}
          <Button asChild>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              {t('code.whatsapp')}
            </a>
          </Button>
        </div>
        {link ? (
          <p className="text-sm text-text-muted">
            {t('code.link')}: <span className="select-all break-all text-text">{link}</span>
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}

function UseCode({ friendAmount, onUseCode }: { friendAmount: string | null; onUseCode: (code: string) => Promise<unknown> }) {
  const { t } = useAppTranslation('referral');
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const code = normalizeReferralCode(text);
  const valid = REFERRAL_CODE_PATTERN.test(code);
  const use = useMutation({ mutationFn: () => onUseCode(code), onSuccess: () => toast({ tone: 'success', title: t('use.done') }) });
  return (
    <SectionCard title={t('use.title')} description={friendAmount ? t('use.hintAmount', { amount: friendAmount }) : t('use.hint')}>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (valid) use.mutate();
        }}
      >
        {use.error ? <Alert tone="danger" title={translateApiError(use.error)} /> : null}
        <FormField label={t('use.label')} required className="max-w-xs" {...(tried && !valid ? { error: t('use.error') } : {})}>
          <Input value={text} maxLength={20} autoComplete="off" autoCapitalize="characters" onChange={(e) => setText(e.target.value)} />
        </FormField>
        <div>
          <Button type="submit" loading={use.isPending}>
            {t('use.submit')}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
