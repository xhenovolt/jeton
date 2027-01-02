'use client';
/** What the sidebar and the phone menu share: the links this person may open, where they are now, and which groups are open. */
import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { activeHref, menuItems } from '@/lib/navigation-config';
import { filterMenuByPermissions } from '@/lib/nav-permissions';
import { usePermissions } from '@/components/providers/PermissionProvider';

/** A group in which somebody may open only one page is that page, without a click more. */
const alone = (i) => (i.submenu?.length === 1 ? { ...i.submenu[0], icon: i.icon, section: i.section, label: i.submenu[0].label === 'Overview' ? i.label : i.submenu[0].label } : i);

export function useNav() {
  const pathname = usePathname(); const { user, hasPermission, hasModuleAccess, hierarchyLevel, loading: permLoading } = usePermissions();
  // null while it is not known who is signed in: show a skeleton, never an empty menu.
  const items = useMemo(() => filterMenuByPermissions(menuItems, { user, permLoading, hierarchyLevel, hasPermission, hasModuleAccess })?.map(alone) ?? null, [user, permLoading, hierarchyLevel, hasPermission, hasModuleAccess]);
  const here = useMemo(() => activeHref(pathname, items ?? []), [pathname, items]);
  const group = items?.find((i) => i.submenu?.some((s) => s.href === here))?.label;
  const [open, setOpen] = useState({});
  // The group of this page opens by itself. What somebody opened stays open.
  useEffect(() => { if (group) setOpen((o) => ({ ...o, [group]: true })); }, [group]);
  return { items, here, group, open, show: (label) => setOpen((o) => ({ ...o, [label]: true })), toggle: (label) => setOpen((o) => ({ ...o, [label]: !o[label] })) };
}
/** True for the first link of a section. */
export const startsSection = (items, i) => !!items[i].section && items[i].section !== items[i - 1]?.section;
