import { barcodeBars } from '@books/shared';

/** Thinner than this and shop scanners start to miss the bars. */
const THINNEST_BAR_MM = 0.19;

/** Whether a number still scans when its bars are squeezed into this many millimetres. */
export function fitsWidth(code: string, widthMm: number): boolean {
  const bars = barcodeBars(code);
  return bars !== null && widthMm / (bars.bits.length + 2 * bars.quiet) >= THINNEST_BAR_MM;
}

/** The bars of a number, as wide as the room it is given. Always black on white, whatever the theme. */
export function BarcodeSvg({ code, className }: { code: string; className?: string | undefined }) {
  const bars = barcodeBars(code);
  if (!bars) return null;
  const runs: Array<{ x: number; width: number }> = [];
  for (const match of bars.bits.matchAll(/1+/g)) runs.push({ x: bars.quiet + match.index, width: match[0].length });
  const width = bars.bits.length + 2 * bars.quiet;
  return (
    <svg role="img" aria-label={code} viewBox={`0 0 ${width} 10`} preserveAspectRatio="none" shapeRendering="crispEdges" className={className}>
      <rect width={width} height={10} fill="white" />
      {runs.map((r) => (
        <rect key={r.x} x={r.x} y={0} width={r.width} height={10} fill="black" />
      ))}
    </svg>
  );
}
