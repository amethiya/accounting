import { cn } from '../../../shared/ui/index.js';
import { initialsOf } from '../model/initials.js';

/** A round initials avatar on theme tokens; decorative, the name is always printed beside it. */
export function MemberAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-semibold text-primary', className)}
    >
      {initialsOf(name)}
    </span>
  );
}
