import type { ChequeLayout } from '@books/shared';
import type { CSSProperties } from 'react';

const POINT_MM = 0.3528;

/** A cheque leaf to scale, with the words where the printer will put them. What it shows is made up. */
export function ChequePreview({ layout: l, label, sample }: { layout: ChequeLayout; label: string; sample: { payee: string; words: string; amount: string; crossing: string } }) {
  const x = (mm: number): string => `${(mm / l.width) * 100}cqw`;
  const at = (p: { x: number; y: number }): CSSProperties => ({ left: x(p.x), top: x(p.y) });
  const lineHeight = l.words.lineGap;
  const indent = l.words.x - l.words.secondX;
  return (
    <div role="img" aria-label={label} className="w-full overflow-hidden rounded-md border border-border-strong bg-surface text-text" style={{ containerType: 'inline-size', aspectRatio: `${l.width} / ${l.height}` }}>
      <div aria-hidden="true" className="relative h-full w-full font-semibold leading-none [&>*]:absolute" style={{ fontSize: x(l.fontSize * POINT_MM) }}>
        <span className="origin-bottom-left -rotate-[20deg] whitespace-nowrap border-y border-text px-[1cqw] py-[0.5cqw]" style={{ ...at(l.crossing), marginTop: x(8) }}>
          {sample.crossing}
        </span>
        {[...'26122026'].map((digit, i) => (
          <span key={i} style={at({ x: l.date.x + i * l.date.spacing, y: l.date.y })}>
            {digit}
          </span>
        ))}
        <span className="overflow-hidden whitespace-nowrap" style={{ ...at(l.payee), maxWidth: x(l.payee.width) }}>
          {sample.payee}
        </span>
        <span style={{ ...at({ x: l.words.secondX, y: l.words.y - lineHeight / 2 + (l.fontSize * POINT_MM) / 2 }), width: x(l.words.width + Math.max(indent, 0)), textIndent: x(indent), lineHeight: x(lineHeight) }}>{sample.words}</span>
        <span style={at(l.amount)}>{sample.amount}</span>
      </div>
    </div>
  );
}
