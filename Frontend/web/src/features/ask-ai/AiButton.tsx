import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { AgreementDialog } from './AgreementDialog.js';
import { useAiStatus } from '../../entities/ai/index.js';
import { Button } from '../../shared/ui/index.js';
import type { ButtonProps } from '../../shared/ui/index.js';

export interface AiButtonProps extends Pick<ButtonProps, 'variant' | 'size' | 'loading' | 'disabled' | 'className'> {
  children: ReactNode;
  onAsk: () => void;
}

/** Every AI question starts here. Not there while AI is off; the first press for a customer asks for the agreement. */
export function AiButton({ children, onAsk, variant = 'secondary', ...button }: AiButtonProps) {
  const { shown, ready } = useAiStatus();
  const [agreeing, setAgreeing] = useState(false);
  if (!shown) return null;
  return (
    <>
      <Button type="button" variant={variant} {...button} onClick={() => (ready ? onAsk() : setAgreeing(true))}>
        <Sparkles aria-hidden="true" className="h-4 w-4" />
        {children}
      </Button>
      {agreeing ? (
        <AgreementDialog
          onClose={() => setAgreeing(false)}
          onAgreed={() => {
            setAgreeing(false);
            onAsk();
          }}
        />
      ) : null}
    </>
  );
}
