import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { buttonClass } from './button.js';
import type { ButtonTone } from './button.js';

export function ButtonLink({ to, tone = 'primary', children, className }: { to: string; tone?: ButtonTone; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={buttonClass(tone, className)}>
      {children}
    </Link>
  );
}
