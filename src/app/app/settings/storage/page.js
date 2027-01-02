'use client';
/** Where uploaded files go: Jeton's own database, or a Cloudinary account. */
import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/Toast';
import { Head, Loaded, Panel, Problem, field, sendJson, useLoad, when } from '@/components/drais-control/kit';
import { link } from '@/components/payroll/parts';

const size = (b) => (b < 1e6 ? `${Math.ceil(b / 1e3)} KB` : `${(b / 1e6).toFixed(1)} MB`); const label = 'block text-sm font-medium text-foreground';
function Form({ d, load }) {
  const { showToast } = useToast(); const [place, setPlace] = useState(d.place); const [change, setChange] = useState(!d.hasSecret && !d.fromHosting); const [v, setV] = useState({}); const [parts, setParts] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const save = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await sendJson('/api/admin/file-storage', { place, ...(place === 'cloudinary' && change ? v : {}) }, 'PUT'); setV({}); setChange(false); showToast(place === 'neon' ? 'New files now go to Jeton’s own storage' : 'Cloudinary works and is switched on', 'success'); load.reload(); } catch (x) { setError(x); } setBusy(false); };
  const text = (k, name, more) => <label className={label}>{name}<input autoComplete="off" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={`${field} mt-1 font-normal`} {...more} /></label>;
  return (
    <form onSubmit={save} className="space-y-6">
      {d.problem && d.place === 'cloudinary' && <Problem error={new Error(`${d.problem.text}. Files have gone to Jeton’s own storage since then. Last time: ${when(d.problem.at)}.`)} />}
      <Panel title="New files go to" note="Files that are already saved stay where they are and keep working.">
        <fieldset disabled={busy} className="space-y-3">
          {[['neon', 'Jeton’s own storage', 'In Jeton’s database at Neon. Nothing to set up. At most 4 MB for each file.'], ['cloudinary', 'Cloudinary', 'For large files and films. If Cloudinary does not answer, the file goes to Jeton’s own storage.']].map(([k, name, note]) => (
            <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-4 text-sm has-[:checked]:border-primary"><input type="radio" name="place" value={k} checked={place === k} onChange={() => setPlace(k)} className="mt-0.5 h-4 w-4 accent-primary" /><span><span className="font-medium text-foreground">{name}</span><span className="block text-muted-foreground">{note}</span></span></label>))}
        </fieldset>
      </Panel>
      {place === 'cloudinary' && <Panel title="Cloudinary account" note={d.hasSecret ? `${d.name}, key ${d.key}` : d.fromHosting ? `${d.name}, from the settings of the hosting` : 'You find these at cloudinary.com, under API Keys.'} actions={!change && <Button type="button" variant="outline" onClick={() => setChange(true)}>Change account</Button>}>
        {d.unreadable && <p className="mb-4 text-sm text-amber-700 dark:text-amber-400">The saved login cannot be read, because ENCRYPTION_KEY has changed. Type it again.</p>}
        {d.noKey && <p className="mb-4 text-sm text-amber-700 dark:text-amber-400">{d.noKey}</p>}
        {change ? <div className="max-w-xl space-y-4">
          {parts ? <>{text('name', 'Cloud name')}{text('key', 'API key', { inputMode: 'numeric' })}{text('secret', 'API secret', { type: 'password', autoComplete: 'new-password' })}</> : text('url', 'Cloudinary address', { type: 'password', autoComplete: 'new-password', placeholder: 'cloudinary://key:secret@name' })}
          <button type="button" className={`${link} text-sm`} onClick={() => { setParts(!parts); setV({}); }}>{parts ? 'Paste the address instead' : 'Type the three parts instead'}</button>
        </div> : <p className="text-sm text-muted-foreground">The secret is kept locked and is never shown.</p>}
      </Panel>}
      {error && <Problem error={error} />}
      <Button type="submit" disabled={busy}>{busy ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> {place === 'cloudinary' ? 'Trying it out' : 'Saving'}</> : place === 'cloudinary' ? 'Try it out and save' : 'Save'}</Button>
      <p className="text-sm text-muted-foreground">In Jeton’s own storage now: {d.used.files} uploaded {d.used.files === 1 ? 'file' : 'files'} ({size(d.used.bytes)}), and {d.people.files} photos and papers of people ({size(d.people.bytes)}). Photos and ID copies of people always stay there, never at Cloudinary.</p>
    </form>
  );
}
export default function StoragePage() {
  const load = useLoad('/api/admin/file-storage');
  return <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6"><Link href="/app/settings" className={`${link} text-sm`}>All settings</Link><Head title="File Storage" note="Where pictures, documents and chat files are kept." /><Loaded load={load}>{() => <Form key={`${load.data.place}${load.data.name}`} d={load.data} load={load} />}</Loaded></div>;
}
