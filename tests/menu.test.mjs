import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { activeHref, getAllHrefs, getRoutePermission, menuItems, quickAccessLinks } from '../src/lib/navigation-config.js';
import { filterMenuByPermissions } from '../src/lib/nav-permissions.js';

const links = menuItems.flatMap((i) => i.submenu ?? [i]);
test('every link is there once, opens a real page and says what it is', () => {
  const hrefs = getAllHrefs(); assert.equal(new Set(hrefs).size, hrefs.length);
  for (const l of links) { assert.ok(l.label && l.description && l.permission !== undefined, l.href); const p = l.href.replace('/designs/editor/new', '/designs/editor/[templateId]'); assert.ok(existsSync(new URL(`../src/app${p}/page.js`, import.meta.url)), l.href); }
  const groups = menuItems.map((i) => i.label); assert.equal(new Set(groups).size, groups.length);
  for (const i of menuItems) { assert.ok(i.icon && i.section, i.label); if (i.submenu) assert.ok(i.submenu.length > 1, i.label); }
  const sections = menuItems.map((i) => i.section); assert.equal(sections.filter((s, i) => s !== sections[i - 1]).length, new Set(sections).size, 'a section is one piece');
});
test('a page lights up the nearest link', () => {
  for (const [p, h] of [['/app/deals/12', '/app/deals'], ['/app/deals/new', '/app/deals/new'], ['/app/finance/books', '/app/finance/books'], ['/app/dashboard/drais/control/schools/4', '/app/dashboard/drais/control/schools'], ['/app/settings/approvals', '/app/settings'], ['/app/dealsx', null], ['/app/profile', null]]) assert.equal(activeHref(p), h, p);
});
test('what somebody may not open is not shown, and moving a link keeps its right', () => {
  const see = (rights, hierarchyLevel = 5) => (filterMenuByPermissions(menuItems, { user: {}, hierarchyLevel, hasPermission: (p) => rights.includes(p), hasModuleAccess: () => false }) ?? []).flatMap((i) => i.submenu ?? [i]).map((l) => l.href);
  const open = ['/app/approvals', '/app/notifications', '/app/my-pay', '/app/payment-approvals', '/app/photo-editor', '/app/settings', '/app/settings/appearance', '/app/settings/typography', '/app/settings/sessions'];
  assert.deepEqual(see([]), open); assert.ok(!see(['roles.manage', 'audit.view', 'departments.view', 'command_center.view'], 5).some((h) => !open.includes(h))); assert.ok(see(['roles.manage'], 2).includes('/app/admin/roles'));
  assert.equal(filterMenuByPermissions(menuItems, {}), null);
  for (const [p, r] of [['/app/payroll/1', 'payroll.view'], ['/app/admin/departments', 'departments.view'], ['/app/licenses', 'licenses.view'], ['/app/finance/loans', 'finance.manage'], ['/app/shareholders/1', 'shareholders.view'], ['/app/admin/database', 'database.superadmin']]) assert.equal(getRoutePermission(p), r);
  for (const q of quickAccessLinks) assert.equal(links.find((l) => l.href === q.href)?.permission ?? null, q.permission, q.href);
});
