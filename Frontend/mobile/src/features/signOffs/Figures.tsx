import type { SignOffFigures, SignOffRow } from '@books/shared';
import { View } from 'react-native';

import { signOffText } from '../../shared/i18n';
import { formatMoney } from '../../shared/lib/money';
import { Card, Row, Txt } from '../../shared/ui';

const headingOf = (key: string): string => signOffText('section', key);
const labelOf = (row: SignOffRow): string => row.name ?? (row.key ? signOffText('row', row.key) : '');

function Line({ row }: { row: SignOffRow }) {
  return (
    <View style={{ paddingLeft: (row.level ?? 0) * 12 }}>
      <Row label={labelOf(row)} value={formatMoney(row.amount)} strong={row.total ?? false} />
    </View>
  );
}

export function Figures({ figures }: { figures: SignOffFigures }) {
  return (
    <>
      <Card>
        {figures.highlights.map((row, i) => (
          <View key={i}>
            <Txt as="small" color="textMuted">{labelOf(row)}</Txt>
            <Txt as="figure">{formatMoney(row.amount)}</Txt>
          </View>
        ))}
      </Card>
      {figures.sections.map((section) => (
        <Card key={section.key}>
          <Txt as="heading">{headingOf(section.key)}</Txt>
          {section.rows.map((row, i) => (
            <Line key={i} row={row} />
          ))}
        </Card>
      ))}
    </>
  );
}
