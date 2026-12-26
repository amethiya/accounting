import { ConfirmDialog } from '@books/ui';
import { useContext, useEffect, useRef, useState } from 'react';
import type { ComponentType, RefObject } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker } from 'react-router-dom';

import { useAppTranslation } from '../i18n/index.js';
import { useSessionStore } from '../model/session.store.js';

interface EntryProps {
  onDone: (...args: never[]) => void;
  onCancel: () => void;
  /** Saved without a document to hand over, such as a memo. */
  onSaved?: (() => void) | undefined;
  mode?: string;
}

const where = () => JSON.stringify(useSessionStore.getState().actingContext);

/** Holds a link, the menu or the Back button until the person has answered. */
function HoldNavigation({ typed }: { typed: RefObject<boolean> }) {
  const [home] = useState(where);
  // Signing out and changing the company are never held: what was typed belongs to the company it was typed in.
  const held = useBlocker(({ currentLocation, nextLocation }) => typed.current === true && currentLocation.pathname !== nextLocation.pathname && nextLocation.pathname !== '/login' && where() === home);
  return <AskToLeave open={held.state === 'blocked'} onStay={() => held.reset?.()} onLeave={() => held.proceed?.()} />;
}

function AskToLeave({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const { t } = useAppTranslation('common');
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && open && onStay()}
      tone="danger"
      title={t('leave.title')}
      description={t('leave.body')}
      confirmLabel={t('leave.confirm')}
      cancelLabel={t('leave.stay')}
      onConfirm={onLeave}
    />
  );
}

/**
 * Wraps the form of a document, so that leaving it with something typed asks first: by a link, the Back button, Cancel, or
 * closing the tab. Saving never asks. A template sits inside a larger form that saves it, so it is left alone. `asksOnCancel` is for a form that already has its own question on Cancel.
 */
export function withLeaveGuard<P extends EntryProps>(Entry: ComponentType<P>, { asksOnCancel = false } = {}) {
  return function GuardedEntry(props: P) {
    const typed = useRef(false);
    const [cancelling, setCancelling] = useState(false);
    const canHold = useContext(DataRouterContext) !== null;
    useEffect(() => {
      const warn = (event: BeforeUnloadEvent) => {
        if (typed.current) event.preventDefault();
      };
      window.addEventListener('beforeunload', warn);
      return () => window.removeEventListener('beforeunload', warn);
    }, []);
    const leave = () => {
      typed.current = false;
      props.onCancel();
    };
    const onDone = (...args: never[]) => {
      typed.current = false;
      props.onDone(...args);
    };
    const onSaved = () => {
      typed.current = false;
      props.onSaved?.();
    };
    return (
      <div className="contents" onInput={() => (typed.current = props.mode !== 'template')}>
        <Entry {...props} onDone={onDone} onSaved={onSaved} onCancel={() => (typed.current && !asksOnCancel ? setCancelling(true) : leave())} />
        <AskToLeave open={cancelling} onStay={() => setCancelling(false)} onLeave={leave} />
        {canHold ? <HoldNavigation typed={typed} /> : null}
      </div>
    );
  };
}
