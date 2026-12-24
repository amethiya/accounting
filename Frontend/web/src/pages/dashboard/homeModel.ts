import type { VisibleNavSection } from '../../widgets/app-shell/index.js';

export type NavLeafId = VisibleNavSection['items'][number]['id'];

/** The ids of every leaf the sidebar shows right now (permission, mode and feature gate applied). */
export function visibleLeafIds(sections: readonly VisibleNavSection[]): Set<NavLeafId> {
  return new Set(sections.flatMap((section) => section.items.map((leaf) => leaf.id)));
}

export type GreetingPart = 'morning' | 'afternoon' | 'evening';

/** By the viewer's local clock. */
export function greetingPart(date: Date): GreetingPart {
  const hour = date.getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/** The first word of a full name; empty when there is none. */
export function firstNameOf(fullName: string | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
}
