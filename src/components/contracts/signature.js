'use client';
/** A signature, drawn with the finger or mouse, or taken from a picture. Gives a small PNG back. */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const W = 560; const H = 190;
/** Cuts away the empty border, so that the signature has a good size on the paper. */
function cut(canvas) {
  const { width, height } = canvas; const px = canvas.getContext('2d').getImageData(0, 0, width, height).data; let l = width; let r = -1; let t = height; let b = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; if (px[i + 3] > 20 && px[i] + px[i + 1] + px[i + 2] < 720) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } }
  if (r < 0) return null;
  l = Math.max(0, l - 6); t = Math.max(0, t - 6); r = Math.min(width, r + 6); b = Math.min(height, b + 6);
  const out = document.createElement('canvas'); out.width = r - l; out.height = b - t;
  out.getContext('2d').drawImage(canvas, l, t, r - l, b - t, 0, 0, r - l, b - t);
  return out.toDataURL('image/png');
}

export function Signature({ value, onChange }) {
  const ref = useRef(null); const last = useRef(null); const [problem, setProblem] = useState(null); const [again, setAgain] = useState(false);
  const drawing = !value || again;
  useEffect(() => { if (drawing) ref.current?.getContext('2d').clearRect(0, 0, W, H); }, [drawing]);
  const at = (e) => { const b = ref.current.getBoundingClientRect(); return [(e.clientX - b.left) * (W / b.width), (e.clientY - b.top) * (H / b.height)]; };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); last.current = at(e); move(e); };
  const move = (e) => {
    if (!last.current) return; const x = ref.current.getContext('2d'); const p = at(e);
    x.lineWidth = 3.2; x.lineCap = 'round'; x.strokeStyle = '#0b1f4b'; x.beginPath(); x.moveTo(...last.current); x.lineTo(p[0] + 0.1, p[1]); x.stroke(); last.current = p;
  };
  const up = () => { last.current = null; };
  const keep = () => { const v = cut(ref.current); if (!v) return setProblem('Sign in the box first'); setProblem(null); setAgain(false); onChange(v); };
  const pick = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    try {
      const img = await createImageBitmap(file); const k = Math.min(1, 700 / img.width, 260 / img.height); const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let v = cut(c); if (!v) return setProblem('No signature can be seen in this picture');
      if (v.length > 290_000) v = c.toDataURL('image/jpeg', 0.8);
      setProblem(null); setAgain(false); onChange(v);
    } catch { setProblem('This picture cannot be opened. Choose a PNG or a JPG.'); }
  };
  return (
    <div className="space-y-2">
      {drawing ? <canvas ref={ref} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Sign here" className="w-full touch-none rounded-md border border-input bg-white" style={{ aspectRatio: `${W}/${H}` }} />
        : <div className="rounded-md border border-input bg-white p-3"><img src={value} alt="Signature" className="mx-auto max-h-24 max-w-full object-contain" /></div>}
      <div className="flex flex-wrap items-center gap-2">
        {drawing ? <><Button type="button" size="sm" onClick={keep}>Use this</Button><Button type="button" size="sm" variant="outline" onClick={() => ref.current.getContext('2d').clearRect(0, 0, W, H)}>Clear</Button></>
          : <Button type="button" size="sm" variant="outline" onClick={() => setAgain(true)}>Sign again</Button>}
        <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-sm text-foreground focus-within:ring-2 focus-within:ring-ring hover:bg-muted">Choose a picture<input type="file" accept="image/png,image/jpeg" onChange={pick} className="sr-only" /></label>
        {again && value && <Button type="button" size="sm" variant="ghost" onClick={() => setAgain(false)}>Keep the old one</Button>}
      </div>
      {problem && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{problem}</p>}
    </div>
  );
}
