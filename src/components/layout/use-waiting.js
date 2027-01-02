'use client';
/** How many things wait for this person. Asked again on another page after a minute, and at once after a decision. */
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
let count = 0; let at = 0; let asking = false; const hearers = new Set();
export function askWaiting(now = false) { if (asking || (!now && Date.now() - at < 60000)) return; asking = true; at = Date.now(); fetch('/api/waiting?count=1').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.count !== count) { count = j.count; hearers.forEach((h) => h()); } }).catch(() => {}).finally(() => { asking = false; }); }
const hear = (h) => { hearers.add(h); return () => hearers.delete(h); };
export function useWaiting() { const path = usePathname(); useEffect(() => { askWaiting(); }, [path]); return useSyncExternalStore(hear, () => count, () => 0); }
export function WaitingCount({ href, small }) { const c = useWaiting(); if (href !== '/app/approvals' || !c) return null; return <span className={`${small ? 'absolute right-1 top-1 h-4 min-w-4 px-1 text-[10px]' : 'h-5 min-w-5 px-1.5 text-xs'} inline-flex items-center justify-center rounded-full bg-red-600 font-semibold tabular-nums text-white`}>{c > 99 ? '99+' : c}<span className="sr-only"> waiting</span></span>; }
