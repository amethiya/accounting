/**
 * Works out the running number inside invoice numbers that another program gave, so GSTR-1's table of documents can say
 * "from 101 to 150". Numbers written alike (`SI/25-26/101`, `SI/25-26/102`) form one series; the part that changes most
 * is the running number.
 */
export interface SeriesPlace {
  key: string;
  seq: number;
}

/** More digits than this would not fit a JavaScript number; the last ones are kept. */
const MAX_DIGITS = 15;

export function seriesOf(numbers: readonly string[], prefix = 'import'): Map<string, SeriesPlace> {
  const byShape = new Map<string, Array<{ number: string; groups: string[] }>>();
  for (const number of new Set(numbers)) {
    const groups = number.match(/\d+/g) ?? [];
    const shape = number.toLowerCase().replace(/\d+/g, '#');
    const list = byShape.get(shape) ?? [];
    list.push({ number, groups });
    byShape.set(shape, list);
  }
  const out = new Map<string, SeriesPlace>();
  for (const [shape, list] of byShape) {
    const count = list[0]!.groups.length;
    let at = count - 1;
    let most = 0;
    // The last of the equals wins: `INV/1/101` counts at the end.
    for (let g = 0; g < count; g += 1) {
      const distinct = new Set(list.map((x) => x.groups[g])).size;
      if (distinct >= most) [at, most] = [g, distinct];
    }
    for (const { number, groups } of list) {
      let g = -1;
      const key = shape.replace(/#/g, () => {
        g += 1;
        return g === at ? '#' : groups[g]!;
      });
      out.set(number, { key: `${prefix}.${key}`.slice(0, 80), seq: at < 0 ? 0 : Number(groups[at]!.slice(-MAX_DIGITS)) });
    }
  }
  return out;
}
