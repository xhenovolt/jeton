'use client';
/** The text of a contract: title, opening words, and clauses that can be added, changed, moved and removed. */
import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { field } from '@/components/drais-control/kit';
import { READY } from '@/lib/contracts/starters';
import { fieldsOf, TOKENS } from '@/lib/contracts/rules';

const area = `${field} mt-1 h-auto py-2 font-normal leading-relaxed`;
const icon = 'rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 focus:outline-none focus:ring-2 focus:ring-ring';
/** Each clause gets a key of its own, so that moving one does not mix up what is being typed. */
export const withKeys = (w) => ({ ...w, clauses: w.clauses.map((c) => ({ ...c, key: c.key ?? crypto.randomUUID() })) });

function TextBox({ label, value, onChange, rows, paper }) {
  const ref = useRef(null);
  const tokens = ['company_name', 'company_address', 'worker_name', ...(paper === 'contract' ? ['pay'] : []), ...fieldsOf(paper).filter((k) => TOKENS[k])];
  const put = (k) => {
    const el = ref.current; const at = el.selectionStart ?? value.length; const t = `{{${k}}}`;
    onChange(value.slice(0, at) + t + value.slice(el.selectionEnd ?? at));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + t.length, at + t.length); });
  };
  return (
    <div>
      <label className="block text-sm font-medium text-foreground">{label}<textarea ref={ref} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className={area} /></label>
      <select value="" onChange={(e) => put(e.target.value)} aria-label={`Put a detail into: ${label}`} className={`${field} mt-2 sm:w-64`}>
        <option value="">Put in a detail…</option>{tokens.map((k) => <option key={k} value={k}>{TOKENS[k]}</option>)}
      </select>
    </div>
  );
}

export function Words({ value, onChange, paper }) {
  const [open, setOpen] = useState(null); const [gone, setGone] = useState(null);
  const { clauses } = value; const set = (list) => onChange({ ...value, clauses: list });
  const edit = (i, part) => set(clauses.map((c, n) => (n === i ? { ...c, ...part } : c)));
  const move = (i, by) => { const l = [...clauses]; [l[i], l[i + by]] = [l[i + by], l[i]]; set(l); };
  const add = (c) => { const key = crypto.randomUUID(); set([...clauses, { title: '', text: '', ...c, key }]); setOpen(key); setGone(null); };
  const remove = (i) => { setGone({ clause: clauses[i], i }); set(clauses.filter((_, n) => n !== i)); };
  const back = () => { const l = [...clauses]; l.splice(gone.i, 0, gone.clause); set(l); setGone(null); };
  return (
    <div className="space-y-5">
      <label className="block text-sm font-medium text-foreground">Title<input value={value.title} maxLength={150} onChange={(e) => onChange({ ...value, title: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
      <details className="rounded-lg border border-border">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-foreground">Opening words</summary>
        <div className="px-4 pb-4"><TextBox label="Text before the first clause" rows={6} value={value.intro} paper={paper} onChange={(intro) => onChange({ ...value, intro })} /></div>
      </details>
      <div>
        <h3 className="mb-2 text-sm font-medium text-foreground">Clauses</h3>
        <ol className="divide-y divide-border rounded-lg border border-border">
          {clauses.map((c, i) => (
            <li key={c.key}>
              <div className="flex items-center gap-1 py-1 pl-4 pr-2">
                <button type="button" aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)} className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm text-foreground">
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open === c.key ? '' : '-rotate-90'}`} /><span className="truncate">{i + 1}. {c.title || 'No title yet'}</span>
                </button>
                <button type="button" className={icon} disabled={!i} onClick={() => move(i, -1)} aria-label={`Move up: ${c.title}`}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" className={icon} disabled={i === clauses.length - 1} onClick={() => move(i, 1)} aria-label={`Move down: ${c.title}`}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" className={icon} onClick={() => remove(i)} aria-label={`Remove: ${c.title}`}><Trash2 className="h-4 w-4" /></button>
              </div>
              {open === c.key && (
                <div className="space-y-3 px-4 pb-4">
                  <label className="block text-sm font-medium text-foreground">Clause title<input value={c.title} maxLength={150} onChange={(e) => edit(i, { title: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
                  <TextBox label="Clause text" rows={9} value={c.text} paper={paper} onChange={(text) => edit(i, { text })} />
                </div>
              )}
            </li>
          ))}
        </ol>
        {gone && <p role="status" className="mt-2 text-sm text-muted-foreground">Removed “{gone.clause.title || 'clause'}”. <button type="button" onClick={back} className="font-medium text-blue-600 hover:underline dark:text-blue-400">Undo</button></p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => add()}><Plus className="mr-1.5 h-4 w-4" /> Write a clause</Button>
          <select value="" onChange={(e) => add(READY[Number(e.target.value)])} aria-label="Add a ready clause" className={`${field} sm:w-64`}>
            <option value="">Add a ready clause…</option>{READY.map((r, i) => <option key={r.title} value={i}>{r.title}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}
