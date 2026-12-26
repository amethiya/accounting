import { BarcodeSvg } from './BarcodeSvg.js';
import type { Label, LabelPaper } from '../model/labelSizes.js';

const mm = (n: number): string => `${n}mm`;

function LabelCell({ label, paper }: { label: Label | null; paper: LabelPaper }) {
  const small = paper.height < 30;
  return (
    <div
      className="flex flex-col items-center justify-center overflow-hidden bg-white text-center text-black"
      style={{ width: mm(paper.width), height: mm(paper.height), padding: mm(1.5), fontSize: small ? '7pt' : '9pt', lineHeight: 1.15 }}
    >
      {label ? (
        <>
          {label.top ? <span className="w-full truncate font-semibold">{label.top}</span> : null}
          <span className="w-full truncate">{label.name}</span>
          <BarcodeSvg code={label.code} className="my-[0.6mm] min-h-0 w-full flex-1" />
          <span className="w-full truncate font-mono">{label.code}</span>
          {label.price ? <span className="w-full truncate font-semibold">{label.price}</span> : null}
        </>
      ) : null}
    </div>
  );
}

/** Pages of labels in their true size, for the printer and, made smaller, for the preview. */
export function LabelSheets({ pages, paper }: { pages: ReadonlyArray<ReadonlyArray<Label | null>>; paper: LabelPaper }) {
  const sheet = paper.across * paper.down > 1;
  return (
    <>
      {pages.map((labels, page) => (
        <div
          key={page}
          className="grid content-start overflow-hidden bg-white"
          style={{
            width: sheet ? '210mm' : mm(paper.width),
            // A hair less than the paper, or the printer adds an empty page.
            height: sheet ? '296.5mm' : mm(paper.height - 0.1),
            paddingLeft: mm(paper.left),
            paddingTop: mm(paper.top),
            columnGap: mm(paper.gap),
            gridTemplateColumns: `repeat(${paper.across}, ${mm(paper.width)})`,
            breakAfter: page < pages.length - 1 ? 'page' : 'auto',
          }}
        >
          {labels.map((label, i) => (
            <LabelCell key={i} label={label} paper={paper} />
          ))}
        </div>
      ))}
    </>
  );
}
