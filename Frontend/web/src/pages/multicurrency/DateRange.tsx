import type { Range } from './fx-helpers.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { FormField, Input } from '../../shared/ui/index.js';

const ENDS = ['from', 'to'] as const;

export function DateRange({ range, onChange }: { range: Range; onChange: (range: Range) => void }) {
  const { t } = useFxTranslation();
  return (
    <div className="flex flex-wrap gap-3">
      {ENDS.map((end) => (
        <FormField key={end} label={t(`multicurrency:gains.${end}`)}>
          <Input type="date" value={range[end]} onChange={(e) => onChange({ ...range, [end]: e.target.value })} />
        </FormField>
      ))}
    </div>
  );
}
