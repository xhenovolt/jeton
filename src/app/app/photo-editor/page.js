'use client';
/** Opens a picture from this device or from Jeton, and keeps the result where it is wanted. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { Head, Problem, field, getJson } from '@/components/drais-control/kit';
import { facesChanged } from '@/components/people/Face';
import { sendFile } from '@/lib/storage/send';
import PhotoEditor from '@/components/photo/PhotoEditor';
import * as D from '@/lib/photo/doc';

const give = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
const sent = async (url, init) => { const r = await fetch(url, init); const j = await r.json().catch(() => ({})); if (!r.ok || j.success === false) throw new Error(j.error ?? 'It was not saved. Try again.'); return j; };
function ForPerson({ s, onClose, onSaved }) {
  const [list, setList] = useState(null); const [find, setFind] = useState(''); const [who, setWho] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  useEffect(() => { Promise.all(['staff', 'holder'].map((of) => getJson(`/api/people/overview?of=${of}`).then((j) => (j.may.addPhoto ? Object.entries(j.people).map(([id, p]) => ({ ...p, id, of })).sort((a, b) => a.name.localeCompare(b.name)) : []), () => []))).then((x) => setList(x.flat())); }, []);
  const save = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { const p = list[Number(who)]; const blob = await D.picture(s, { type: 'image/jpeg', max: 900, most: 3_900_000 }); await sent(`/api/people/files?${p.of}=${p.id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-file-info': encodeURIComponent(JSON.stringify({ kind: 'photo' })) }, body: blob }); facesChanged(); onSaved(p.name); } catch (x) { setError(x); setBusy(false); } };
  const seen = (list ?? []).map((p, i) => [p, i]).filter(([p]) => p.name?.toLowerCase().includes(find.toLowerCase()));
  return <Modal isOpen onClose={onClose} title="Whose photo is it?" size="sm"><form onSubmit={save} className="space-y-4">{!list ? <Loader2 className="h-5 w-5 animate-spin" /> : !list.length ? <p className="text-sm text-muted-foreground">Your role does not allow changing photos of people.</p> : <><input aria-label="Search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} className={field} /><select required size={Math.min(8, Math.max(3, seen.length))} aria-label="Person" value={who} onChange={(e) => setWho(e.target.value)} className={field}>{seen.map(([p, i]) => <option key={i} value={i}>{p.name}{p.of === 'holder' ? ', shareholder' : ''}</option>)}</select></>}{error && <Problem error={error} />}<Button type="submit" className="w-full" disabled={!who || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save as the photo'}</Button></form></Modal>;
}
export default function PhotoEditorPage() {
  const [doc, setDoc] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false); const [person, setPerson] = useState(null); const input = useRef(null); const { showToast } = useToast(); const { hasPermission } = usePermissions();
  const open = useCallback(async (get, name) => { setBusy(true); setError(null); try { const b = await get(); const state = /json/.test(b.type) || /\.json$/i.test(name) ? await D.unpack(await b.text()) : D.open(await D.load(b), name.replace(/\.[^.]+$/, '').slice(0, 30) || 'Photo'); setDoc({ state, name: name.replace(/\.[^.]+$/, '') || 'photo', key: Date.now() }); } catch (e) { setError(e); } setBusy(false); }, []);
  useEffect(() => { const id = new URLSearchParams(window.location.search).get('media'); if (/^[0-9a-f-]{36}$/i.test(id ?? '')) open(async () => { const r = await fetch(`/api/media/${id}/download`); if (!r.ok) throw new Error('This picture could not be loaded from the Media Library.'); return r.blob(); }, new URLSearchParams(window.location.search).get('name') ?? 'photo'); }, [open]);
  useEffect(() => { if (doc) return undefined; const f = (e) => { const x = [...(e.clipboardData?.files ?? [])].find((k) => k.type.startsWith('image/')); if (x) open(async () => x, x.name); }; window.addEventListener('paste', f); return () => window.removeEventListener('paste', f); }, [doc, open]);
  const empty = (w, h) => { const c = D.canvas(w, h); const q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, w, h); setDoc({ state: D.open(c, 'Page'), name: 'picture', key: Date.now() }); };
  if (doc) {
    const actions = [
      { name: 'Download JPG', run: async (s) => give(await D.picture(s, { type: 'image/jpeg' }), `${doc.name}.jpg`) }, { name: 'Download PNG', run: async (s) => give(await D.picture(s), `${doc.name}.png`) }, { name: 'Download small, for the web', run: async (s) => give(await D.picture(s, { type: 'image/jpeg', quality: 0.8, max: 1280 }), `${doc.name}-small.jpg`) }, { name: 'Download with its layers', run: async (s) => give(await D.pack(s), `${doc.name}.layers.json`) },
      ...(hasPermission('media', 'manage') ? [{ name: 'Save to the Media Library', run: async (s) => { const b = await D.picture(s, { most: 3_900_000 }); const f = new FormData(); f.append('file', b, `${doc.name}.${b.type === 'image/png' ? 'png' : 'jpg'}`); await sent('/api/media/upload', { method: 'POST', body: f }); showToast('Saved to the Media Library', 'success'); } }] : []),
      { name: 'Use as the photo of somebody', run: (s) => setPerson(s) },
      { name: 'Use as my own picture', run: async (s) => { const b = await D.picture(s, { type: 'image/jpeg', max: 640 }); const { url } = await sendFile(new File([b], 'me.jpg', { type: b.type }), 'profile'); await sent('/api/profile/upload-config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ imageUrl: url, imageType: 'profile' }) }); facesChanged(); showToast('This is now your picture', 'success'); } },
    ];
    return <div className="fixed inset-0 z-[60] bg-background"><PhotoEditor key={doc.key} state={doc.state} actions={actions} onClose={() => setDoc(null)} />{person && <ForPerson s={person} onClose={() => setPerson(null)} onSaved={(n) => { setPerson(null); showToast(`Saved as the photo of ${n}`, 'success'); }} />}</div>;
  }
  return <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6"><Head title="Photo Editor" note="Crop, brighten and repair a picture, or work with layers and brushes." />
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) open(async () => f, f.name); }} className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-border p-10 text-center"><ImagePlus className="h-10 w-10 text-muted-foreground" aria-hidden="true" /><p className="text-sm text-muted-foreground">Drop a picture here, paste one, or choose it. A picture saved with its layers opens too.</p><Button disabled={busy} onClick={() => input.current.click()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Choose a picture'}</Button><input ref={input} type="file" aria-label="Picture" accept="image/*,.json" className="hidden" onChange={(e) => { const f = e.target.files[0]; if (f) open(async () => f, f.name); e.target.value = ''; }} /></div>
    {error && <Problem error={error} />}
    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">Or start with an empty page:</span>{[['Square', 1200, 1200], ['Wide', 1600, 900], ['A4', 1240, 1754]].map(([n, w, h]) => <Button key={n} size="sm" variant="outline" onClick={() => empty(w, h)}>{n}</Button>)}</div>
  </div>;
}
