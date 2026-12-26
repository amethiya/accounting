/** Paper the labels are printed on, in millimetres. The A4 ones are the usual sticker sheets sold in India. */
export interface LabelPaper {
  id: string;
  width: number;
  height: number;
  /** Labels across and down one page; a label printer prints one at a time. */
  across: number;
  down: number;
  gap: number;
  left: number;
  top: number;
  page: string;
}

const a4 = (across: number, down: number, width: number, height: number, gap: number): LabelPaper => ({
  id: `a4-${across * down}`,
  width,
  height,
  across,
  down,
  gap,
  left: (210 - across * width - (across - 1) * gap) / 2,
  top: (297 - down * height) / 2,
  page: 'size: A4; margin: 0',
});
const roll = (width: number, height: number): LabelPaper => ({ id: `roll-${width}x${height}`, width, height, across: 1, down: 1, gap: 0, left: 0, top: 0, page: `size: ${width}mm ${height}mm; margin: 0` });

export const LABEL_PAPERS: readonly LabelPaper[] = [a4(5, 13, 38.1, 21.2, 2.5), a4(4, 10, 48.5, 25.4, 0), a4(3, 8, 63.5, 33.9, 2.5), roll(50, 25), roll(38, 25), roll(75, 50)];

export interface Label {
  name: string;
  code: string;
  price: string | null;
  top: string | null;
}

/** The labels cut into pages; `skip` leaves the first places of the first page empty, for a sheet already partly used. */
export function labelPages(labels: readonly Label[], paper: LabelPaper, skip: number): Array<Array<Label | null>> {
  const perPage = paper.across * paper.down;
  const places: Array<Label | null> = [...Array.from({ length: perPage > 1 ? Math.min(skip, perPage - 1) : 0 }, () => null), ...labels];
  return Array.from({ length: Math.ceil(places.length / perPage) }, (_, i) => places.slice(i * perPage, (i + 1) * perPage));
}
