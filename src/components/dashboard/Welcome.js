'use client';
/** The first page of somebody who may not see the company's figures: the pages that are theirs. */
import Link from 'next/link';
import { useNav } from '@/components/layout/use-nav';
import { usePermissions } from '@/components/providers/PermissionProvider';

export default function Welcome() {
  const { user } = usePermissions(); const { items } = useNav();
  const pages = (items ?? []).flatMap((i) => (i.submenu ?? [i]).map((p) => ({ ...p, icon: i.icon, label: p.label === 'Overview' ? `${i.label}, overview` : p.label }))).filter((p) => p.href !== '/app/dashboard');
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div><h1 className="text-2xl font-bold text-foreground">Welcome{user?.name ? `, ${user.name}` : ''}</h1><p className="mt-1 text-sm text-muted-foreground">These are your pages in Jeton. If something is missing, ask your administrator for the right to it.</p></div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{pages.map((p) => <li key={p.href}><Link href={p.href} className="flex h-full items-start gap-3 rounded-xl border border-border bg-card p-4 hover:bg-muted"><p.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" /><span><span className="block text-sm font-medium text-foreground">{p.label}</span>{p.description && <span className="mt-0.5 block text-xs text-muted-foreground">{p.description}</span>}</span></Link></li>)}</ul>
    </div>
  );
}
