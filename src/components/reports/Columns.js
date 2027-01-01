'use client';
/** Columns for each month, one or two next to each other. Hover, tap or the Tab key shows the numbers; the table under it has them all. */
import { useState } from 'react';
import { num } from '@/components/drais-control/kit';

const COLOURS = ['bg-[#257de0] dark:bg-[#338ced]', 'bg-[#f47230] dark:bg-[#e76624]'];
export const shortMonth = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const compact = (n) => Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
/** The top of the scale: a round number in four equal steps. */
function topOf(max) { if (!(max > 0)) return 4; const p = 10 ** Math.floor(Math.log10(max / 4)); return 4 * p * [1, 2, 2.5, 5, 10].find((n) => 4 * p * n >= max); }

export default function Columns({ rows, series, label }) {
  const [on, setOn] = useState(null); const top = topOf(Math.max(...rows.flatMap((r) => series.map((s) => r[s.key])))); const every = Math.ceil(rows.length / 12); const phone = Math.ceil(rows.length / 5);
  return (
    <figure aria-label={label}>
      {series.length > 1 && <figcaption className="mb-3 flex gap-4 text-sm text-muted-foreground">{series.map((s, i) => <span key={s.key} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${COLOURS[i]}`} />{s.name}</span>)}</figcaption>}
      <div className="flex gap-2">
        <div className="relative h-52 w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground" aria-hidden="true">{[4, 3, 2, 1, 0].map((n) => <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - n * 25}%` }}>{compact((top * n) / 4)}</span>)}</div>
        <div className="relative h-52 min-w-0 flex-1" onMouseLeave={() => setOn(null)}>
          {[0, 1, 2, 3, 4].map((n) => <div key={n} className="absolute inset-x-0 border-t border-border" style={{ top: `${n * 25}%` }} />)}
          <div className="absolute inset-0 flex">{rows.map((r, i) => (
            <div key={r.month} tabIndex={0} role="img" aria-label={`${shortMonth(r.month)}: ${series.map((s) => `${s.name} ${num(r[s.key])}`).join(', ')}`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)}
              className={`flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] px-[8%] outline-none focus-visible:ring-2 focus-visible:ring-ring ${on === i ? 'bg-muted/50' : ''}`}>
              {series.map((s, k) => <span key={s.key} className={`w-full max-w-6 rounded-t ${COLOURS[k]}`} style={{ height: `${(r[s.key] / top) * 100}%` }} />)}
            </div>))}</div>
          {on != null && rows[on] && <div role="status" className={`pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md ${on < rows.length / 2 ? 'right-0' : 'left-0'}`}>
            <p className="font-medium text-foreground">{shortMonth(rows[on].month)}</p>
            {series.map((s, k) => <p key={s.key} className="mt-1 flex items-center gap-1.5 text-foreground"><span className={`h-2 w-2 rounded-sm ${COLOURS[k]}`} /><span className="text-muted-foreground">{s.name}</span><span className="ml-auto pl-3 tabular-nums">{num(rows[on][s.key])}</span></p>)}
          </div>}
        </div>
      </div>
      <div className="ml-12 mt-1 flex text-xs text-muted-foreground" aria-hidden="true">{rows.map((r, i) => <span key={r.month} className={`min-w-0 flex-1 whitespace-nowrap ${i % every ? 'invisible' : i % phone ? 'invisible sm:visible' : ''}`}><span className="relative left-1/2 inline-block -translate-x-1/2">{shortMonth(r.month)}</span></span>)}</div>
    </figure>
  );
}
