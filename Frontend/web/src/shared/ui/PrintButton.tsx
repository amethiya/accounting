import { Button } from '@books/ui';
import type { ButtonProps } from '@books/ui';
import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface PrintButtonProps {
  label: string;
  /** The pages, drawn only while they are printed. */
  children: ReactNode;
  /** CSS paper size and margin, when the printer needs others than its own ("size: 50mm 25mm; margin: 0"). */
  page?: string | undefined;
  disabled?: boolean | undefined;
  variant?: NonNullable<ButtonProps['variant']>;
}

/** Prints pages that are not on the screen, such as a sheet of labels or a blank form (`app/styles/index.css`). */
export function PrintButton({ label, children, page, disabled = false, variant = 'primary' }: PrintButtonProps) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [printing]);
  return (
    <>
      <Button type="button" variant={variant} disabled={disabled} onClick={() => setPrinting(true)}>
        <Printer aria-hidden="true" className="h-4 w-4" />
        {label}
      </Button>
      {printing
        ? createPortal(
            <div data-print-only="">
              {page ? <style>{`@page { ${page} }`}</style> : null}
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
