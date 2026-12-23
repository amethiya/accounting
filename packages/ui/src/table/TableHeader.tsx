import type { ComponentPropsWithoutRef } from 'react';

/** The coloured band of column titles. Put one row of `TableColumn`s in it. */
export function TableHeader(props: ComponentPropsWithoutRef<'thead'>) {
  return <thead {...props} />;
}
