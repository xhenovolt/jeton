'use client';
/** The face beside a name, wherever Jeton shows a person. */
import { useEffect, useState, useSyncExternalStore } from 'react';

// Asked once for the whole page, however many faces stand on it, and again after a photo was changed.
let map = null; let asking = null; let at = 0; const hearers = new Set(); const tell = () => hearers.forEach((h) => h());
function ask() { if (asking || Date.now() - at < 60000) return; at = Date.now(); asking = fetch('/api/people/faces').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { map = j; tell(); } }).catch(() => {}).finally(() => { asking = null; }); }
export function facesChanged() { at = 0; ask(); }
const hear = (h) => { hearers.add(h); return () => hearers.delete(h); };
export function useFaces() { const m = useSyncExternalStore(hear, () => map, () => null); useEffect(ask, []); return m; }

/** user: the id of a login, staff: of a staff record, photo: of a photo that is already known. src: a picture to use when there is none. */
export function Face({ user, staff, photo, src, name, className = 'h-10 w-10 text-sm', title }) {
  const faces = useFaces(); const [bad, setBad] = useState(null); const url = (photo ? `/api/people/files/${photo}` : null) ?? faces?.staff?.[staff] ?? faces?.users?.[user] ?? src;
  // eslint-disable-next-line @next/next/no-img-element
  if (url && bad !== url) return <img src={url} alt="" title={title} loading="lazy" onError={() => setBad(url)} className={`${className} shrink-0 rounded-full object-cover`} />;
  return <span aria-hidden="true" title={title} className={`${className} flex shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300`}>{name?.trim().charAt(0).toUpperCase() || '?'}</span>;
}
