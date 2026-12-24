export type ToastTone = 'success' | 'danger' | 'info' | 'warning';

export interface ToastOptions {
  tone?: ToastTone;
  title: string;
  description?: string;
  /** An optional inline action, e.g. "View party". The toast closes when it is pressed. */
  action?: { label: string; onClick: () => void };
}

export interface ToastRecord extends Required<Pick<ToastOptions, 'tone' | 'title'>> {
  id: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

// A tiny external store so `toast()` can be called from anywhere (event
// handlers, query mutation callbacks) without needing a hook or context.
let toasts: ToastRecord[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot() {
  return toasts;
}

export function dismiss(id: string) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Imperatively queue a toast. Safe to call from anywhere; renders via the mounted `ToastProvider`. */
export function toast(options: ToastOptions): string {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36);
  const record: ToastRecord = {
    id,
    tone: options.tone ?? 'info',
    title: options.title,
    ...(options.description !== undefined ? { description: options.description } : {}),
    ...(options.action !== undefined ? { action: options.action } : {}),
  };
  toasts = [...toasts, record];
  emit();
  return id;
}
