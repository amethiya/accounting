import { Paperclip } from 'lucide-react';
import { useRef } from 'react';

import { Button } from './Button.js';
import { RemovableTag } from './MultiSelect.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface FileInputProps {
  value: readonly File[];
  onValueChange: (files: File[]) => void;
  /** File endings or types the picker offers, e.g. ".pdf,.jpg". */
  accept?: string | undefined;
  multiple?: boolean | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

/** Picks one or more files and lists them by name. Each can be taken out again. */
export function FileInput({ value, onValueChange, accept, multiple = false, id, disabled = false, className, ...aria }: FileInputProps) {
  const text = useUiText().form;
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('flex min-h-10 flex-wrap items-center gap-2', className)}>
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="peer sr-only"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          // Cleared so that picking the same file again still counts as a change.
          e.target.value = '';
          if (picked.length > 0) onValueChange(multiple ? [...value, ...picked] : picked);
        }}
        {...aria}
      />
      <Button
        type="button"
        variant="secondary"
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        onClick={() => input.current?.click()}
      >
        <Paperclip className="h-4 w-4" />
        {multiple ? text.chooseFiles : text.chooseFile}
      </Button>
      {value.map((file, index) => (
        <RemovableTag key={`${file.name}-${index}`} label={file.name} disabled={disabled} onRemove={() => onValueChange(value.filter((_, i) => i !== index))} />
      ))}
    </div>
  );
}
