'use client';
/**
 * A photo of a person, or a copy of a paper: with the camera, or from a file. The camera is only switched on when somebody presses
 * "Use the camera", and off again as soon as the picture is taken or the window is closed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Camera, FileUp, Loader2, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Modal from '@/components/ui/Modal';
import { Problem, field } from '@/components/drais-control/kit';
import { FILE_KINDS, MAX_FILE } from '@/lib/people/rules';

const EditPhoto = dynamic(() => import('@/components/photo/EditPhoto'), { ssr: false });
const CAMERA = { NotAllowedError: 'The browser does not let Jeton use the camera. Allow it in the address bar, or choose a file.', NotFoundError: 'No camera was found on this device. Choose a file.', NotReadableError: 'Another program is using the camera. Close it and try again, or choose a file.' };
const noCamera = () => new Error(CAMERA[window.isSecureContext ? 'NotFoundError' : 'x'] ?? 'The camera only works when Jeton is opened with https. Choose a file.');
const toBlob = (canvas, q) => new Promise((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error('The picture could not be made. Try another one.'))), 'image/jpeg', q));
/** Drawn again, so that it is small and keeps nothing hidden, such as the place where it was taken. at: 0 top or left, 1 bottom or right. */
async function shrink(pic, square, at) {
  const w = pic.videoWidth || pic.naturalWidth || pic.width; const h = pic.videoHeight || pic.naturalHeight || pic.height; if (!w || !h) throw new Error('The camera is not ready yet. Try again.');
  const side = Math.min(w, h); const [sw, sh] = square ? [side, side] : [w, h]; const k = Math.min(1, (square ? 640 : 1800) / Math.max(sw, sh)); const c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(pic, square ? (w - side) * at : 0, square ? (h - side) * at : 0, sw, sh, 0, 0, c.width, c.height);
  return toBlob(c, 0.86);
}
const loadPic = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('This picture cannot be opened. Choose a JPG or a PNG.')); i.src = src; });

export default function TakePicture({ kind: first, kinds, url, who, from, onClose, onDone }) {
  const [kind, setKind] = useState(first ?? kinds[0]); const k = FILE_KINDS[kind]; const photo = kind === 'photo';
  const [info, setInfo] = useState({ name: '', number: '', expires: '' }); const [live, setLive] = useState(null); const [got, setGot] = useState(null); const [at, setAt] = useState(0.3); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const [editing, setEditing] = useState(from ?? null); const [back, setBack] = useState(!photo);
  const video = useRef(null); const stream = useRef(null); const input = useRef(null); const asked = useRef(0);
  const off = useCallback(() => { asked.current += 1; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setLive(null); }, []);
  useEffect(() => off, [off]);
  useEffect(() => { if (live && video.current) { video.current.srcObject = live; video.current.play().catch(() => {}); } }, [live]);
  useEffect(() => () => { if (got?.src) URL.revokeObjectURL(got.src); }, [got]);

  const on = async (rear) => {
    off(); setError(null); const mine = asked.current; setBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw noCamera();
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: rear ? 'environment' : 'user', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (mine !== asked.current) s.getTracks().forEach((t) => t.stop()); else { stream.current = s; setBack(rear); setLive(s); }
    } catch (e) { setError(CAMERA[e.name] ? new Error(CAMERA[e.name]) : e); }
    setBusy(false);
  };
  const keep = (blob, pic) => setGot({ blob, pic, src: blob.type === 'application/pdf' ? null : URL.createObjectURL(blob), long: pic && (pic.naturalWidth || pic.width) !== (pic.naturalHeight || pic.height) });
  const snap = async () => { try { const b = await shrink(video.current, photo, 0.5); off(); keep(b, null); } catch (e) { setError(e); } };
  const choose = async (f) => {
    if (!f) return; setError(null); off(); setBusy(true);
    try {
      if (f.type === 'application/pdf') { if (photo) throw new Error('A photo must be a JPG or a PNG'); if (f.size > MAX_FILE) throw new Error('The file is too big. At most 4 MB.'); keep(f, null); } else { const src = URL.createObjectURL(f); try { const pic = await loadPic(src); keep(await shrink(pic, photo, at), pic); } finally { setTimeout(() => URL.revokeObjectURL(src), 60000); } }
    } catch (e) { setError(e); } setBusy(false); if (input.current) input.current.value = '';
  };
  const move = async (v) => { setAt(v); try { keep(await shrink(got.pic, true, v), got.pic); } catch (e) { setError(e); } };
  const edited = async (c) => { setEditing(null); setError(null); try { keep(await shrink(c, photo, at), c); } catch (e) { setError(e); } };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': got.blob.type, 'x-file-info': encodeURIComponent(JSON.stringify({ kind, ...info })) }, body: got.blob }); const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'It was not saved. Try again.'); onDone(`${k.name} saved`); onClose();
    } catch (x) { setError(x.name === 'TypeError' ? new Error('Jeton cannot be reached. Check your internet and try again.') : x); setBusy(false); }
  };
  const label = 'block text-sm font-medium text-foreground'; const round = photo ? 'aspect-square w-full max-w-xs mx-auto' : 'max-h-[50vh] w-full';
  return (
    <>
    <Modal isOpen onClose={() => { if (editing) return; if (!busy || live) onClose(); }} title={photo ? `Photo of ${who}` : `Add a paper of ${who}`} size="sm">
      <form onSubmit={save} className="space-y-4">
        {!photo && kinds.length > 1 && <label className={label}>What it is<select value={kind} onChange={(e) => setKind(e.target.value)} className={`${field} mt-1 font-normal`}>{kinds.map((x) => <option key={x} value={x}>{FILE_KINDS[x].name}</option>)}</select></label>}
        {live && <div className="space-y-3">
          <video ref={video} playsInline muted aria-label="Camera" className={`${round} rounded-lg bg-black ${photo ? 'object-cover' : 'object-contain'} ${back ? '' : '-scale-x-100'}`} />
          <div className="flex gap-2"><Button type="button" className="flex-1" onClick={snap}><Camera className="mr-1.5 h-4 w-4" /> Take the picture</Button><Button type="button" variant="outline" aria-label="Use the other camera" title="Use the other camera" onClick={() => on(!back)}><RefreshCw className="h-4 w-4" /></Button></div>
        </div>}
        {got && <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {got.src ? <img src={got.src} alt="What will be saved" className={`${round} rounded-lg object-contain`} /> : <p className="rounded-lg border border-border p-4 text-sm text-foreground">{got.blob.name}</p>}
          {got.src && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => setEditing(got.pic ?? got.src)}><SlidersHorizontal className="mr-1.5 h-4 w-4" /> Edit the picture</Button>}
          {photo && got.long && <label className={label}>Move the picture<input type="range" min="0" max="1" step="0.05" value={at} onChange={(e) => move(Number(e.target.value))} className="mt-2 w-full" /></label>}
          {!photo && !k.proof && <label className={label}>Name<input maxLength={150} value={info.name} placeholder={k.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} className={`${field} mt-1 font-normal`} /></label>}
          {k.proof && <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Number on it<input maxLength={60} autoComplete="off" value={info.number} onChange={(e) => setInfo({ ...info, number: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
            <label className={label}>Valid until<input type="date" value={info.expires} onChange={(e) => setInfo({ ...info, expires: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
          </div>}
        </div>}
        {!live && !got && <div className="grid gap-2">
          <Button type="button" disabled={busy} onClick={() => on(back)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Camera className="mr-1.5 h-4 w-4" /> Use the camera</>}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => input.current.click()}><FileUp className="mr-1.5 h-4 w-4" /> Choose a file</Button>
        </div>}
        <input ref={input} type="file" aria-label="File" accept={photo ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,application/pdf'} onChange={(e) => choose(e.target.files[0])} className="hidden" />
        {error && <Problem error={error} />}
        {got && <div className="flex gap-2"><Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => setGot(null)}>Take another</Button><Button type="submit" className="flex-1" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button></div>}
      </form>
    </Modal>
    {editing && <EditPhoto from={editing} name={who} ratio={photo ? 'square' : 'free'} onDone={edited} onClose={() => { setEditing(null); if (from && !got) onClose(); }} />}
    </>
  );
}
