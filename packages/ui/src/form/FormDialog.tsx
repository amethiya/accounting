import { useRef } from 'react';
import type { ReactNode } from 'react';

import { Form } from './Form.js';
import type { FormHandle, FormProps } from './Form.js';
import type { RequestBody } from './requestBody.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/Dialog.js';

export interface FormDialogProps<V extends object, B> extends Omit<FormProps<V, B>, 'onCancel' | 'handle'> {
  title: string;
  description?: ReactNode;
  /** Leave out when the caller only draws the dialog while it is needed. */
  open?: boolean | undefined;
  /** Cancel, the X and the Escape key. Call it yourself after a save. */
  onClose: () => void;
  size?: 'md' | 'lg' | undefined;
}

/** A form in a window in the middle of the screen. Takes everything `Form` takes, and starts afresh each time it opens. */
export function FormDialog<V extends object, B = RequestBody>({ title, description, open = true, onClose, size = 'md', columns = 1, ...form }: FormDialogProps<V, B>) {
  const handle = useRef<FormHandle>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : handle.current?.cancel())}>
      <DialogContent
        className={`max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto ${size === 'lg' ? 'max-w-2xl' : 'max-w-lg'}`}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <Form {...form} columns={columns} handle={handle} onCancel={onClose} />
      </DialogContent>
    </Dialog>
  );
}
