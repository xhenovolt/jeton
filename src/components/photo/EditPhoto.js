'use client';
/** The photo editor over the whole screen. from: an image, a canvas, or an address. onDone gets a canvas. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Problem } from '@/components/drais-control/kit';
import * as D from '@/lib/photo/doc';
import PhotoEditor from './PhotoEditor';

export default function EditPhoto({ from, name, ratio, onDone, onClose }) {
  const [start, setStart] = useState(null); const [error, setError] = useState(null);
  useEffect(() => { let on = true; (async () => { try { let c; if (typeof from === 'string') { const r = await fetch(from); if (!r.ok) throw new Error('The picture could not be loaded.'); c = await D.load(await r.blob()); } else { const w = from.naturalWidth || from.width; const h = from.naturalHeight || from.height; const k = Math.min(1, D.MAX_SIDE / Math.max(w, h)); c = D.canvas(w * k, h * k); c.getContext('2d').drawImage(from, 0, 0, c.width, c.height); } if (on) setStart(c); } catch (e) { if (on) setError(e); } })(); return () => { on = false; }; }, [from]);
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Edit the picture" className="fixed inset-0 z-[70] bg-background">{start ? <PhotoEditor start={start} name={name} ratio={ratio} onClose={onClose} actions={[{ name: 'Use this picture', run: (s) => onDone(D.compose(s)) }]} /> : <div className="flex h-full flex-col items-center justify-center gap-4 p-6">{error ? <><Problem error={error} /><button type="button" className="text-sm underline" onClick={onClose}>Close</button></> : <Loader2 className="h-6 w-6 animate-spin" />}</div>}</div>, document.body);
}
