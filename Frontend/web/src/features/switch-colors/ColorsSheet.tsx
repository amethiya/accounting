import { COLOR_COMBINATIONS } from '@books/theme/palette';

import { useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import type { ColorChoiceId } from '../../shared/lib/color-choice.js';
import { useColorChoiceStore } from '../../shared/model/color-choice.store.js';
import { Button, ColorChoiceGrid, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../shared/ui/index.js';

/** T-7003: each person chooses the colours of their own screen; the page behind changes as they press. */
export function ColorsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('shell');
  const { colors } = useTheme();
  const choice = useColorChoiceStore((state) => state.choice);
  const setChoice = useColorChoiceStore((state) => state.setChoice);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('userMenu.colors.title')}</SheetTitle>
          <SheetDescription>{t('userMenu.colors.description')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <ColorChoiceGrid
            label={t('userMenu.colors.choices')}
            value={choice}
            onChange={(id) => setChoice(id as ColorChoiceId)}
            choices={[
              { id: 'standard', label: t('userMenu.colors.names.standard'), colors: [colors.primary, colors.chart2, colors.sidebar] },
              ...COLOR_COMBINATIONS.map((c) => ({ id: c.id, label: t(`userMenu.colors.names.${c.id}`), colors: [c.main, c.second, c.menu] as const })),
            ]}
          />
        </SheetBody>
        <SheetFooter>
          <Button type="button" onClick={onClose}>
            {t('userMenu.colors.done')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
