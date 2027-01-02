/**
 * Navigation Configuration - JETON FOUNDER OS
 *
 * Single Source of Truth for all navigation
 *
 * Every route here exists in /src/app/app/
 */

import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardCheck,
  Crown,
  DollarSign,
  FileText,
  Home,
  MessageCircle,
  MessageSquareText,
  Monitor,
  Package,
  Palette,
  Settings,
  Shield,
  Target,
  Users,
  Wallet,
  Workflow,
  Zap, CheckCircle2 } from 'lucide-react';

/**
 * The menu. Each link stands in the group where somebody would look for it; the sections are only headings.
 * Two things hold for every link, whatever group it is in: `permission` (null: everybody who is signed in) and `minHierarchy`.
 * The guard of the pages reads the same list, so a link keeps its permission when it moves.
 */
export const menuItems = [
  { label: 'Dashboard', icon: Home, section: 'Daily', href: '/app/dashboard', description: 'How the company is doing', permission: 'dashboard.view' },
  { label: 'Command Center', icon: Zap, section: 'Daily', href: '/app/command-center', description: 'What needs a decision today', permission: 'command_center.view', minHierarchy: 3 },
  { label: 'Approvals', icon: CheckCircle2, section: 'Daily', href: '/app/approvals', description: 'Everything that waits for a decision', permission: null },
  { label: 'Messages', icon: MessageCircle, section: 'Daily', href: '/app/communication', description: 'Chats and calls with colleagues', permission: 'communication.view' },
  { label: 'SMS', icon: MessageSquareText, section: 'Daily', href: '/app/sms', description: 'Text messages to customers and staff', permission: 'sms.view' },
  { label: 'Notifications', icon: Bell, section: 'Daily', href: '/app/notifications', description: 'What happened that concerns you', permission: null },
  {
    label: 'My Pay and Shares', icon: Wallet, section: 'Daily',
    submenu: [
      { label: 'My Pay', href: '/app/my-pay', description: 'Your own payslips', permission: null },
      { label: 'My Shares', href: '/app/my-shares', description: 'Your own shares and dividends', permission: 'my_shares.view' },
    ],
  },
  {
    label: 'Customers', icon: Target, section: 'Business',
    submenu: [
      { label: 'Pipeline Board', href: '/app/pipeline', description: 'Every prospect by stage', permission: 'pipeline.view' },
      { label: 'Prospects', href: '/app/prospects', description: 'Track and qualify leads', permission: 'prospects.view' },
      { label: 'Follow-ups', href: '/app/followups', description: 'Who to contact, and when', permission: 'prospects.view' },
      { label: 'Prospect Insights', href: '/app/prospects/intelligence', description: 'Who was forgotten or went quiet', permission: 'prospects.view' },
      { label: 'Proposals', href: '/app/proposals', description: 'Offers sent to prospects', permission: 'prospects.view' },
      { label: 'Clients', href: '/app/clients', description: 'People and organisations that bought', permission: 'clients.view' },
    ],
  },
  {
    label: 'Sales', icon: Briefcase, section: 'Business',
    submenu: [
      { label: 'Deals', href: '/app/deals', description: 'Active and completed deals', permission: 'deals.view' },
      { label: 'New Deal', href: '/app/deals/new', description: 'Record a deal', permission: 'deals.create' },
      { label: 'Invoices', href: '/app/invoices', description: 'Invoices and their PDFs', permission: 'invoices.view' },
      { label: 'Customer Payments', href: '/app/payments', description: 'Money received from customers', permission: 'payments.view' },
      { label: 'Subscriptions', href: '/app/subscriptions', description: 'What clients are subscribed to', permission: 'subscriptions.view' },
      { label: 'Licenses', href: '/app/licenses', description: 'Licences given to clients', permission: 'licenses.view' },
      { label: 'Client Obligations', href: '/app/obligations', description: 'What was promised to clients', permission: 'obligations.view' },
    ],
  },
  {
    label: 'Products', icon: Package, section: 'Business',
    submenu: [
      { label: 'All Products', href: '/app/products', description: 'What the company sells', permission: 'products.view' },
      { label: 'Services', href: '/app/services', description: 'Services the company offers', permission: 'services.view' },
      { label: 'Offerings', href: '/app/offerings', description: 'Catalogue of services', permission: 'offerings.view' },
      { label: 'Pricing Plans', href: '/app/pricing', description: 'Prices of all systems', permission: 'pricing.view' },
    ],
  },
  {
    label: 'Finance', icon: DollarSign, section: 'Business',
    submenu: [
      { label: 'Overview', href: '/app/finance', description: 'Money in one view', permission: 'finance.view' },
      { label: 'Accounting', href: '/app/finance/books', description: 'Profit, balance sheet and journal', permission: 'finance.view' },
      { label: 'Income by Product', href: '/app/finance/products', description: 'What each product brings in, and DRAIS payments', permission: 'finance.view' },
      { label: 'Accounts', href: '/app/finance/accounts', description: 'Bank, cash and mobile money accounts', permission: 'accounts.view' },
      { label: 'Ledger', href: '/app/finance/ledger', description: 'Every money record', permission: 'finance.view' },
      { label: 'Expenses', href: '/app/finance/expenses', description: 'What was spent', permission: 'expenses.view' },
      { label: 'Transfers', href: '/app/finance/transfers', description: 'Money moved between accounts', permission: 'finance.view' },
      { label: 'Budgets', href: '/app/finance/budgets', description: 'Spending limits', permission: 'budgets.view' },
      { label: 'Money Allocations', href: '/app/allocations', description: 'What received money is set aside for', permission: 'allocations.view' },
      { label: 'Liabilities', href: '/app/liabilities', description: 'What the company owes', permission: 'finance.view' },
      { label: 'Payment Approvals', href: '/app/payment-approvals', description: 'Payments waiting for a second person', permission: null },
      { label: 'MarzPay', href: '/app/finance/marzpay', description: 'Mobile money accounts and collections', permission: 'finance.manage' },
      { label: 'Internal Banking', href: '/app/finance/banking', description: 'Accounts kept inside the company', permission: 'finance.manage' },
    ],
  },
  {
    label: 'Reports', icon: BarChart3, section: 'Business',
    submenu: [
      { label: 'Company Reports', href: '/app/reports', description: 'Sales, money and renewals', permission: 'reports.view' },
      { label: 'Business Overview', href: '/app/intelligence', description: 'Main figures for your role', permission: 'intelligence.view' },
      { label: 'Financial Overview', href: '/app/financial-intelligence', description: 'Revenue and where the money goes', permission: 'finance.view' },
    ],
  },
  {
    label: 'People', icon: Users, section: 'Company',
    submenu: [
      { label: 'Team', href: '/app/staff', description: 'Employees, their photos and papers', permission: 'staff.view' },
      { label: 'HR Overview', href: '/app/hrm', description: 'Employees and departments in figures', permission: 'hrm.view' },
      { label: 'Departments', href: '/app/admin/departments', description: 'Departments of the company', permission: 'departments.view', minHierarchy: 3 },
      { label: 'Organisation Chart', href: '/app/org-hierarchy', description: 'Who reports to whom', permission: 'staff.view' },
      { label: 'Contracts', href: '/app/contracts', description: 'Work contracts and NDAs', permission: 'contracts.view' },
      { label: 'Payroll', href: '/app/payroll', description: 'Salaries, payslips, PAYE and NSSF', permission: 'payroll.view' },
      { label: 'Salary Advances', href: '/app/finance/advances', description: 'Salary paid before pay day', permission: 'finance.manage' },
      { label: 'Employee Loans', href: '/app/finance/loans', description: 'Loans to employees', permission: 'finance.manage' },
    ],
  },
  { label: 'Shareholders', icon: Crown, section: 'Company', href: '/app/shareholders', description: 'Who owns the company, share changes and dividends', permission: 'shareholders.view' },
  {
    label: 'Documents', icon: FileText, section: 'Company',
    submenu: [
      { label: 'Document Center', href: '/app/documents', description: 'Write, share and approve documents', permission: 'documents.view' },
      { label: 'Official Documents', href: '/app/admin/documents', description: 'Overview of documents the company issues', permission: 'documents.view' },
      { label: 'Templates', href: '/app/admin/documents/templates', description: 'Starting texts for official documents', permission: 'documents.manage' },
      { label: 'Issued Documents', href: '/app/admin/documents/generated', description: 'Every official document that was made', permission: 'documents.view' },
      { label: 'Verify a Document', href: '/app/admin/documents/verify', description: 'Check that a document is real', permission: 'documents.view' },
      { label: 'Document Settings', href: '/app/admin/documents/settings', description: 'Branding, signatures and stamps', permission: 'documents.manage' },
    ],
  },
  {
    label: 'Designs and Media', icon: Palette, section: 'Company',
    submenu: [
      { label: 'My Designs', href: '/app/designs', description: 'Your designs', permission: 'designs.view' },
      { label: 'New Design', href: '/app/designs/editor/new', description: 'Start with an empty page', permission: 'designs.create' },
      { label: 'Design Templates', href: '/app/designs/templates', description: 'Designs to start from', permission: 'designs.view' },
      { label: 'Brand Kits', href: '/app/designs/brandkits', description: 'Colours, fonts and logos', permission: 'designs.view' },
      { label: 'Design Assets', href: '/app/designs/assets', description: 'Pictures used in designs', permission: 'designs.view' },
      { label: 'Photo Editor', href: '/app/photo-editor', description: 'Change a picture, simply or with every tool', permission: null },
      { label: 'Media Library', href: '/app/media', description: 'Files, images and videos', permission: 'media.view' },
    ],
  },
  {
    label: 'Company Records', icon: Building2, section: 'Company',
    submenu: [
      { label: 'Items and Assets', href: '/app/items', description: 'What the company owns and uses', permission: 'assets.view' },
      { label: 'Operations Log', href: '/app/operations', description: 'Daily work, written down', permission: 'operations.view' },
      { label: 'Decision Log', href: '/app/decision-log', description: 'Important decisions and why', permission: 'decision_logs.view' },
      { label: 'Knowledge Base', href: '/app/knowledge', description: 'How things are done here', permission: 'knowledge.view' },
      { label: 'Jeton Guide', href: '/app/docs', description: 'How to use Jeton', permission: 'knowledge.view' },
    ],
  },
  {
    label: 'Systems', icon: Monitor, section: 'Technology',
    submenu: [
      { label: 'All Systems', href: '/app/systems', description: 'Software built by the company', permission: 'systems.view' },
      { label: 'Development Costs', href: '/app/system-costs', description: 'What each system cost to build', permission: 'systems.view' },
      { label: 'Tech Stacks', href: '/app/tech-intelligence', description: 'Technology the systems are built with', permission: 'systems.view' },
      { label: 'System Issues', href: '/app/issues', description: 'Errors and faults', permission: 'bug_tracking.view' },
      { label: 'Causes and Fixes', href: '/app/issue-intelligence', description: 'Why faults happened and what solved them', permission: 'issue_intelligence.view' },
      { label: 'Integrations', href: '/app/dashboard/integrations', description: 'Connections to other systems', permission: 'integrations.view' },
    ],
  },
  {
    label: 'DRAIS', icon: Workflow, section: 'Technology',
    submenu: [
      { label: 'Overview', href: '/app/dashboard/drais/control', description: 'What DRAIS looks like now', permission: 'drais.view' },
      { label: 'Schools', href: '/app/dashboard/drais/control/schools', description: 'Every school and what it uses', permission: 'drais.view' },
      { label: 'Plans', href: '/app/dashboard/drais/control/plans', description: 'Plans, prices and subscriptions', permission: 'drais.view' },
      { label: 'Machines', href: '/app/dashboard/drais/control/machines', description: 'Attendance machines', permission: 'drais.view' },
      { label: 'Money', href: '/app/dashboard/drais/control/money', description: 'Payments, balance and withdrawals', permission: 'drais.view' },
      { label: 'Bills', href: '/app/dashboard/drais/control/bills', description: 'Electricity, water, TV, airtime and data', permission: 'drais.view' },
      { label: 'Pay', href: '/app/dashboard/drais/control/pay', description: 'Your pay, and paying staff', permission: 'drais.view' },
      { label: 'School SMS', href: '/app/dashboard/drais/control/messages', description: 'SMS given and used', permission: 'drais.view' },
      { label: 'Monitoring', href: '/app/dashboard/drais/control/monitoring', description: 'Problems and incidents', permission: 'drais.view' },
      { label: 'DRAIS Activity', href: '/app/dashboard/drais/control/activity', description: 'Who did what, locked accounts', permission: 'drais.view' },
      { label: 'Connection', href: '/app/dashboard/drais/connection', description: 'Connect DRAIS and link your account', permission: 'drais.view' },
      { label: 'Connection Health', href: '/app/admin/drais/health', description: 'How well DRAIS answers', permission: 'audit.view', minHierarchy: 3 },
    ],
  },
  {
    label: 'Users and Roles', icon: Shield, section: 'Administration',
    submenu: [
      { label: 'Users', href: '/app/admin/users', description: 'Logins and their roles', permission: 'users.view', minHierarchy: 3 },
      { label: 'Roles', href: '/app/admin/roles', description: 'Roles and what they may do', permission: 'roles.manage', minHierarchy: 3 },
      { label: 'Permission Manager', href: '/app/admin/role-permissions', description: 'Switch the rights of a role on and off', permission: 'roles.manage', minHierarchy: 3 },
      { label: 'Access Simulator', href: '/app/admin/access-simulator', description: 'See what a role can open', permission: 'roles.manage', minHierarchy: 3 },
      { label: 'Authority Inspector', href: '/app/admin/authority-inspector', description: 'Who stands above whom', permission: 'roles.manage', minHierarchy: 3 },
      { label: 'Login Checker', href: '/app/admin/debug', description: 'Logins that do not match a staff record', permission: 'users.view', minHierarchy: 1 },
    ],
  },
  {
    label: 'Control and Security', icon: ClipboardCheck, section: 'Administration',
    submenu: [
      { label: 'Control Check', href: '/app/admin/control-check', description: 'Who can do too much, and what is not protected', permission: 'audit.view', minHierarchy: 3 },
      { label: 'Audit Logs', href: '/app/admin/audit-logs', description: 'Who changed what, and when', permission: 'audit.view', minHierarchy: 3 },
      { label: 'Activity', href: '/app/activity', description: 'What people did in Jeton', permission: 'activity_logs.view' },
      { label: 'Control Tower', href: '/app/control-tower', description: 'Gaps in roles and departments', permission: 'staff.view' },
      { label: 'Approval Requests', href: '/app/admin/approvals', description: 'Requests waiting for a decision', permission: 'approvals.manage', minHierarchy: 3 },
      { label: 'Approval Pipeline', href: '/app/approval-pipeline', description: 'Every request by stage', permission: 'approvals.manage', minHierarchy: 3 },
      { label: 'Backups', href: '/app/admin/backups', description: 'Copies of the data', permission: 'backups.view', minHierarchy: 3 },
      { label: 'Database', href: '/app/admin/database', description: 'Run migrations and SQL', permission: 'database.superadmin', minHierarchy: 3 },
    ],
  },
  {
    label: 'Settings', icon: Settings, section: 'Administration',
    submenu: [
      { label: 'All Settings', href: '/app/settings', description: 'Everything you can set', permission: null },
      { label: 'Appearance', href: '/app/settings/appearance', description: 'Colours, styles and background', permission: null },
      { label: 'Typography', href: '/app/settings/typography', description: 'Font, size and weight', permission: null },
      { label: 'Login Page', href: '/app/settings/login', description: 'Login design and holiday greetings', permission: 'settings.manage' },
      { label: 'Invoice Themes', href: '/app/settings/invoice-themes', description: 'Colours and layout of invoices', permission: 'invoices.manage_themes' },
      { label: 'File Storage', href: '/app/settings/storage', description: 'Jeton’s own storage or Cloudinary', permission: 'database.superadmin' },
      { label: 'Active Sessions', href: '/app/settings/sessions', description: 'Devices that are signed in', permission: null },
    ],
  },
];

/** The first four of these that somebody may open stand at the bottom of a phone, beside Menu. */
export const quickAccessLinks = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, href: '/app/dashboard', permission: 'dashboard.view' },
  { id: 'deals', label: 'Deals', icon: Briefcase, href: '/app/deals', permission: 'deals.view' },
  { id: 'finance', label: 'Finance', icon: DollarSign, href: '/app/finance', permission: 'finance.view' },
  { id: 'systems', label: 'Systems', icon: Monitor, href: '/app/systems', permission: 'systems.view' },
  { id: 'team', label: 'Team', icon: Users, href: '/app/staff', permission: 'staff.view' },
  { id: 'messages', label: 'Messages', icon: MessageCircle, href: '/app/communication', permission: 'communication.view' },
  { id: 'my-pay', label: 'My Pay', icon: Wallet, href: '/app/my-pay', permission: null },
  { id: 'notifications', label: 'Alerts', icon: Bell, href: '/app/notifications', permission: null },
];

/**
 * Protected routes that require authentication
 */
export const protectedRoutes = ['/app/*'];

/**
 * Settings route
 */
export const settingsRoute = {
  href: '/app/settings',
  label: 'Settings',
};

/**
 * Public routes
 */
export const publicRoutes = ['/login', '/register'];

/**
 * Get all hrefs from menu items recursively
 */
export function getAllHrefs(items = menuItems) {
  const hrefs = [];
  items.forEach((item) => {
    if (item.href) hrefs.push(item.href);
    if (item.submenu) hrefs.push(...getAllHrefs(item.submenu));
  });
  return hrefs;
}

/**
 * Find a menu item by href
 */
export function findMenuItemByHref(href, items = menuItems) {
  for (const item of items) {
    if (item.href === href) return item;
    if (item.submenu) {
      const found = findMenuItemByHref(href, item.submenu);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Check if a route is active
 */
export function isRouteActive(currentPath, menuPath) {
  return currentPath === menuPath;
}

/** The link that belongs to a page: the page itself, or else the nearest one above it, so that one deal lights up Deals. */
export function activeHref(path, items = menuItems) {
  return getAllHrefs(items).filter((h) => path === h || path?.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * Get parent menu items (sections with submenus)
 */
export function getParentMenuItems(items = menuItems) {
  return items.filter((item) => item.submenu && item.submenu.length > 0);
}

/**
 * Get all valid routes (flattened)
 */
export function getAllValidRoutes() {
  const routes = [];
  function traverse(items) {
    items.forEach((item) => {
      if (item.href) routes.push({ path: item.href, label: item.label, protected: item.href.startsWith('/app') });
      if (item.submenu) traverse(item.submenu);
    });
  }
  traverse(menuItems);
  return routes;
}

// ============================================================================
// ROUTE → PERMISSION MAP
// Built from menuItems at module-load time.
// Keys are exact paths; values are permission strings like 'finance.view'.
// ============================================================================

const _routePermissionMap = {};

function _buildMap(items) {
  items.forEach((item) => {
    if (item.href) {
      if (item.permission) {
        _routePermissionMap[item.href] = item.permission;
      } else if (item.module) {
        _routePermissionMap[item.href] = `${item.module}.view`;
      }
    }
    if (item.submenu) _buildMap(item.submenu);
  });
}
_buildMap(menuItems);

/**
 * Return the required permission key for a given path, or null if open to all.
 * Tries exact match first, then walks up path segments.
 *
 * @param {string} path - e.g. '/app/finance/ledger'
 * @returns {string|null} e.g. 'finance.view'
 */
export function getRoutePermission(path) {
  if (_routePermissionMap[path]) return _routePermissionMap[path];

  // Walk up: /app/finance/ledger → /app/finance → /app (stop)
  const parts = path.split('/');
  while (parts.length > 2) {
    parts.pop();
    const parent = parts.join('/');
    if (_routePermissionMap[parent]) return _routePermissionMap[parent];
  }

  return null;
}
