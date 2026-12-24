import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

import { INPUT_CLASSES } from './Input.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

/** A password box with a button to show what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(({ className, ...props }, ref) => {
  const text = useUiText().form;
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className={cn('relative', className)}>
      <input ref={ref} type={shown ? 'text' : 'password'} className={cn(INPUT_CLASSES, 'pr-10')} {...props} />
      <button
        type="button"
        disabled={props.disabled}
        aria-label={shown ? text.hidePassword : text.showPassword}
        onClick={() => setShown(!shown)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-md text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';
